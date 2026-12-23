import { createStore, type StoreApi } from 'zustand/vanilla'
import { isPieceDesign } from '@core/design'
import {
  pieceContent,
  type FinishedPiece,
  type SavedPiece,
  type SavedPieceChange,
  type UnchangedSince
} from '@core/savedPieces'
import type { PlacedCabinet } from '@core/scene'

export type SavedPiecesAnswer =
  | {
      readonly status: 'ready'
      readonly pieces: readonly SavedPiece[]
      readonly damagedPath: string | null
    }
  | { readonly status: 'newer' }
  | { readonly status: 'failed'; readonly message: string; readonly damagedPath: string | null }

export interface SavedPiecesPort {
  readonly read: () => Promise<SavedPiecesAnswer>
  readonly change: (change: SavedPieceChange) => Promise<SavedPiecesAnswer>
}

export type SavedPiecesProblem =
  | { readonly kind: 'newer' }
  | { readonly kind: 'failed'; readonly saving: boolean; readonly message: string }

export type FinishedInProject = Omit<FinishedPiece, 'unchangedSince'>

export interface SavedPiecesState {
  readonly status: 'unread' | 'ready' | 'newer' | 'failed'
  readonly pieces: readonly SavedPiece[]
  readonly problem: SavedPiecesProblem | null
  readonly damagedPath: string | null
  readonly removed: SavedPiece | null
  readonly removedBefore: readonly SavedPiece[]
  read: () => Promise<void>
  finish: (piece: FinishedInProject) => Promise<void>
  rename: (id: string, name: string) => Promise<void>
  remove: (id: string) => Promise<void>
  undoRemove: () => Promise<void>
  copyPlaced: (placed: PlacedCabinet) => void
  projectOpened: (cabinets: readonly PlacedCabinet[]) => void
  dismissProblem: () => void
  dismissDamaged: () => void
  dismissRemoved: () => void
}

function contentOfPlaced({ design, frontMaterialId }: PlacedCabinet): string | null {
  return isPieceDesign(design) ? pieceContent({ design, frontMaterialId }) : null
}

function withKnownEntries(
  known: readonly SavedPiece[],
  pieces: readonly SavedPiece[]
): readonly SavedPiece[] {
  const byId = new Map(known.map((entry) => [entry.id, entry]))
  return pieces.map((entry) => {
    const old = byId.get(entry.id)
    return old !== undefined && old.savedAt === entry.savedAt && old.name === entry.name ? old : entry
  })
}

async function answered(request: () => Promise<SavedPiecesAnswer>): Promise<SavedPiecesAnswer> {
  try {
    return await request()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { status: 'failed', message, damagedPath: null }
  }
}

function withoutLastRemoved({
  removedBefore
}: SavedPiecesState): Pick<SavedPiecesState, 'removed' | 'removedBefore'> {
  return { removed: removedBefore.at(-1) ?? null, removedBefore: removedBefore.slice(0, -1) }
}

export function createSavedPiecesState(port: SavedPiecesPort): StoreApi<SavedPiecesState> {
  const listed = new Map<string, string>()
  let opened: ReadonlyMap<string, string> = new Map()
  let toldNewer = false

  return createStore<SavedPiecesState>((set, get) => {
    const send = async (change: SavedPieceChange): Promise<boolean> => {
      const answer = await answered(() => port.change(change))
      if (answer.status === 'newer') {
        set({ status: 'newer', pieces: [], ...(toldNewer ? {} : { problem: { kind: 'newer' } }) })
        toldNewer = true
        return false
      }
      const damaged = answer.damagedPath === null ? {} : { damagedPath: answer.damagedPath }
      if (answer.status === 'failed') {
        const { message } = answer
        set({ ...damaged, problem: { kind: 'failed', saving: change.type === 'put', message } })
        return false
      }
      set({ ...damaged, status: 'ready', pieces: withKnownEntries(get().pieces, answer.pieces), problem: null })
      return true
    }

    const unchangedSince = (id: string, content: string): UnchangedSince | null => {
      if (listed.get(id) === content) {
        return 'listed'
      }
      return opened.get(id) === content ? 'opened' : null
    }

    return {
      status: 'unread',
      pieces: [],
      problem: null,
      damagedPath: null,
      removed: null,
      removedBefore: [],

      read: async () => {
        const answer = await answered(port.read)
        if (answer.status !== 'newer' && answer.damagedPath !== null) {
          set({ damagedPath: answer.damagedPath })
        }
        set({ status: answer.status, pieces: answer.status === 'ready' ? withKnownEntries(get().pieces, answer.pieces) : [] })
      },

      finish: async (piece) => {
        const since = unchangedSince(piece.id, pieceContent(piece))
        if (since === 'listed') {
          return
        }
        if (since === null) {
          listed.delete(piece.id)
          opened = new Map([...opened].filter(([id]) => id !== piece.id))
        }
        await send({ type: 'put', piece: { ...piece, unchangedSince: since } })
      },

      rename: async (id, name) => {
        await send({ type: 'rename', id, name })
      },

      remove: async (id) => {
        const entry = get().pieces.find((candidate) => candidate.id === id)
        if (entry !== undefined && (await send({ type: 'remove', id }))) {
          listed.set(id, pieceContent(entry))
          const { removed, removedBefore } = get()
          set({ removed: entry, removedBefore: removed === null ? [] : [...removedBefore, removed] })
        }
      },

      undoRemove: async () => {
        const entry = get().removed
        if (entry === null) {
          return
        }
        set(withoutLastRemoved)
        if (await send({ type: 'restore', entry })) {
          listed.delete(entry.id)
        } else {
          const { removed, removedBefore } = get()
          set({ removed: entry, removedBefore: removed === null ? [] : [...removedBefore, removed] })
        }
      },

      copyPlaced: (placed) => {
        const content = contentOfPlaced(placed)
        if (placed.pieceId !== null && content !== null) {
          listed.set(placed.pieceId, content)
        }
      },

      projectOpened: (cabinets) => {
        opened = new Map(
          cabinets.flatMap((placed) => {
            const content = contentOfPlaced(placed)
            return placed.pieceId === null || content === null ? [] : [[placed.pieceId, content] as const]
          })
        )
      },

      dismissProblem: () => set({ problem: null }),
      dismissDamaged: () => set({ damagedPath: null }),
      dismissRemoved: () => set(withoutLastRemoved)
    }
  })
}
