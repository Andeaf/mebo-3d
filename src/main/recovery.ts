import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { ProjectWriteResult, RecoveryReadResult, RecoverySetAsideResult } from '../preload/api'
import { atomicWrite } from './atomicWrite'
import { codeOf, createFileQueue, messageOf, retryWhileLocked } from './fileQueue'
import { recoveryFileNames } from './recoveryFiles'

export interface RecoveryStore {
  readonly read: () => Promise<RecoveryReadResult>
  readonly write: (text: string) => Promise<ProjectWriteResult>
  readonly remove: () => Promise<ProjectWriteResult>
  readonly setAside: () => Promise<RecoverySetAsideResult>
  readonly isIdle: () => boolean
  readonly whenIdle: () => Promise<void>
}

export function createRecoveryStore(userDataDir: string, packaged: boolean): RecoveryStore {
  const names = recoveryFileNames(packaged)
  const path = join(userDataDir, names.recovery)
  const damagedPath = join(userDataDir, names.damaged)

  const { enqueue, isIdle, whenIdle } = createFileQueue()
  let mustSetAside = false

  const moveAside = async (): Promise<void> => {
    mustSetAside = true
    try {
      await retryWhileLocked(() => fs.rename(path, damagedPath))
    } catch (error) {
      if (codeOf(error) !== 'ENOENT') {
        throw error
      }
    }
    mustSetAside = false
  }

  const change = (action: () => Promise<void>): Promise<ProjectWriteResult> =>
    enqueue(async () => {
      try {
        if (mustSetAside) {
          await moveAside()
        }
        await retryWhileLocked(action)
        return { ok: true }
      } catch (error) {
        return { ok: false, message: messageOf(error) }
      }
    })

  return {
    read: () =>
      enqueue(async (): Promise<RecoveryReadResult> => {
        try {
          return { status: 'found', text: await retryWhileLocked(() => fs.readFile(path, 'utf-8')) }
        } catch (error) {
          return codeOf(error) === 'ENOENT'
            ? { status: 'none' }
            : { status: 'unreadable', message: messageOf(error) }
        }
      }),
    write: (text) => change(() => atomicWrite(path, text)),
    remove: () =>
      change(async () => {
        await fs.rm(path, { force: true })
        await fs.rm(`${path}.tmp`, { force: true })
      }),
    setAside: () =>
      enqueue(async (): Promise<RecoverySetAsideResult> => {
        try {
          await moveAside()
          return { ok: true, path: damagedPath }
        } catch (error) {
          return { ok: false, path, message: messageOf(error) }
        }
      }),
    isIdle,
    whenIdle
  }
}
