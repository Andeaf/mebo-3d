import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import {
  applyChange,
  decodeSavedPieceChange,
  NewerSavedPiecesError,
  parseSavedPieces,
  serializeSavedPieces,
  type SavedPiece
} from '../core/savedPieces'
import type { SavedPiecesResult } from '../preload/api'
import { atomicWrite } from './atomicWrite'
import { codeOf, createFileQueue, messageOf, retryWhileLocked } from './fileQueue'
import { savedPiecesFileNames } from './savedPiecesFiles'

export interface SavedPiecesStore {
  readonly read: () => Promise<SavedPiecesResult>
  readonly change: (change: unknown) => Promise<SavedPiecesResult>
  readonly isIdle: () => boolean
  readonly whenIdle: () => Promise<void>
}

interface Loaded {
  readonly pieces: readonly SavedPiece[]
  readonly damagedPath: string | null
}

async function exists(path: string): Promise<boolean> {
  try {
    await fs.lstat(path)
    return true
  } catch (error) {
    if (codeOf(error) === 'ENOENT') {
      return false
    }
    throw error
  }
}

export function createSavedPiecesStore(userDataDir: string, packaged: boolean): SavedPiecesStore {
  const names = savedPiecesFileNames(packaged)
  const path = join(userDataDir, names.pieces)
  const { enqueue, isIdle, whenIdle } = createFileQueue()

  const setAside = async (): Promise<string> => {
    let number = 1
    while (await exists(join(userDataDir, names.damaged(number)))) {
      number += 1
    }
    const damagedPath = join(userDataDir, names.damaged(number))
    await retryWhileLocked(() => fs.rename(path, damagedPath))
    return damagedPath
  }

  const load = async (): Promise<Loaded> => {
    let text: string
    try {
      text = await retryWhileLocked(() => fs.readFile(path, 'utf-8'))
    } catch (error) {
      if (codeOf(error) === 'ENOENT') {
        return { pieces: [], damagedPath: null }
      }
      throw error
    }
    try {
      return { pieces: parseSavedPieces(text), damagedPath: null }
    } catch (error) {
      if (error instanceof NewerSavedPiecesError) {
        throw error
      }
      return { pieces: [], damagedPath: await setAside() }
    }
  }

  const run = (edit: (pieces: readonly SavedPiece[]) => readonly SavedPiece[]): Promise<SavedPiecesResult> =>
    enqueue(async (): Promise<SavedPiecesResult> => {
      let damagedPath: string | null = null
      try {
        const loaded = await load()
        damagedPath = loaded.damagedPath
        const pieces = edit(loaded.pieces)
        if (pieces !== loaded.pieces) {
          await retryWhileLocked(() => atomicWrite(path, serializeSavedPieces(pieces)))
        }
        return { status: 'ready', pieces, damagedPath }
      } catch (error) {
        return error instanceof NewerSavedPiecesError
          ? { status: 'newer' }
          : { status: 'failed', message: messageOf(error), damagedPath }
      }
    })

  return {
    read: () => run((pieces) => pieces),
    change: (change) =>
      run((pieces) => applyChange(pieces, decodeSavedPieceChange(change), new Date().toISOString())),
    isIdle,
    whenIdle
  }
}
