import { beforeEach, describe, expect, it } from 'vitest'
import { createStarterSpec } from '@core/compartment/starters'
import { setPartSize } from '@core/compartment/edit'
import { compartmentPieceOf, isCompartmentPieceDesign } from '@core/design'
import { applyChange, copyOfSavedPiece, type SavedPiece, type SavedPieceChange } from '@core/savedPieces'
import type { PlacedCabinet } from '@core/scene'
import { createSavedPiecesState, type SavedPiecesAnswer } from '@state/savedPieces'
import { useAppStore } from '@state/store'

const app = () => useAppStore.getState()

function disk() {
  let pieces: readonly SavedPiece[] = []
  let minute = 0
  let broken: SavedPiecesAnswer | null = null
  const changes: SavedPieceChange[] = []
  const answer = (): SavedPiecesAnswer => broken ?? { status: 'ready', pieces: structuredClone(pieces), damagedPath: null }
  return {
    changes,
    names: () => pieces.map(({ name }) => name),
    pieces: () => pieces,
    breakWith: (next: SavedPiecesAnswer | null) => {
      broken = next
    },
    port: {
      read: async () => answer(),
      change: async (change: SavedPieceChange) => {
        changes.push(change)
        minute += 1
        if (broken === null) {
          pieces = applyChange(pieces, change, new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString())
        }
        return answer()
      }
    }
  }
}

let file: ReturnType<typeof disk>
let list: ReturnType<typeof createSavedPiecesState>
const saved = () => list.getState()

function selected(): PlacedCabinet {
  return app().scene.cabinets.find(({ id }) => id === app().selectedCabinetId)!
}

async function done(): Promise<void> {
  const { pieceId, design, frontMaterialId } = selected()
  if (!isCompartmentPieceDesign(design)) {
    throw new Error('not a compartment piece')
  }
  app().exitPieceEditor()
  await saved().finish({ id: pieceId!, design, frontMaterialId, kindName: 'Maatwerkstuk', starterNames: ['Boekenkast'] })
}

function resize(widthMm: number): void {
  app().enterPieceEditor()
  app().resizeSelectedPiece({ widthMm })
}

function place(entry: SavedPiece): void {
  app().addPieceCopy(copyOfSavedPiece(entry))
  saved().copyPlaced(selected())
}

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true)
  file = disk()
  list = createSavedPiecesState(file.port)
  app().addCompartmentPiece('bookcase', 'Boekenkast')
})

describe('placing a copy from the list', () => {
  it('is one undo step, keeps name, front and design, and does not open the editor', async () => {
    resize(1000)
    app().setSelectedFront('front-oak-18')
    await done()
    const [entry] = saved().pieces
    app().resetProject()
    place(entry)
    const copy = selected()
    expect(copy.design).toEqual(entry.design)
    expect(copy.frontMaterialId).toBe('front-oak-18')
    expect(copy.pieceId).not.toBe(entry.id)
    expect(app().editor.editingPieceId).toBeNull()
    expect(app().history.past).toHaveLength(1)
    app().undo()
    expect(app().scene.cabinets).toEqual([])
    expect(app().scene).toBe(app().savedScene)
    expect(file.names()).toEqual(['Boekenkast'])
  })

  it('does nothing while a piece is being edited', async () => {
    resize(1000)
    await done()
    app().enterPieceEditor()
    const { scene } = app()
    app().addPieceCopy(copyOfSavedPiece(saved().pieces[0]))
    expect(app().scene).toBe(scene)
  })

  it('keeps an unchanged copy out of the list even after its original changed or left', async () => {
    resize(1000)
    await done()
    const original = app().selectedCabinetId
    place(saved().pieces[0])
    const copy = app().selectedCabinetId
    app().selectCabinet(original)
    resize(1100)
    await done()
    app().selectCabinet(copy)
    await done()
    expect(file.names()).toEqual(['Boekenkast'])
    resize(1200)
    await done()
    expect(file.names()).toEqual(['Boekenkast (2)', 'Boekenkast'])
    expect(file.pieces().map(({ design }) => design.spec.widthMm)).toEqual([1200, 1100])
  })
})

describe('the list beside the project', () => {
  it('is not touched by undo or by deleting the piece from the project', async () => {
    resize(1000)
    await done()
    const before = file.pieces()
    app().undo()
    app().redo()
    app().deleteSelected()
    app().undo()
    expect(file.pieces()).toBe(before)
    expect(file.changes).toHaveLength(1)
  })

  it('does not save a deleted entry again until the piece changes', async () => {
    resize(1000)
    await done()
    await saved().remove(saved().pieces[0].id)
    await done()
    expect(file.names()).toEqual([])
    resize(1100)
    await done()
    expect(file.names()).toEqual(['Boekenkast'])
    await saved().undoRemove()
    expect(file.names()).toEqual(['Boekenkast', 'Boekenkast (2)'])
    expect(saved().removed).toBeNull()
  })

  it('brings back every deleted entry, the last one first', async () => {
    resize(1000)
    await done()
    app().addCompartmentPiece('tv-bench', '')
    const spec = createStarterSpec('tv-bench', 'Bank')
    app().updateSelectedDesign(compartmentPieceOf(setPartSize(spec, 'c-2', 400)))
    await done()
    const [bench, bookcase] = saved().pieces
    await saved().remove(bookcase.id)
    await saved().remove(bench.id)
    expect(file.names()).toEqual([])
    await saved().undoRemove()
    expect(saved().removed?.id).toBe(bookcase.id)
    await saved().undoRemove()
    expect(saved().removed).toBeNull()
    expect(saved().pieces.map(({ id }) => id).sort()).toEqual([bench.id, bookcase.id].sort())
  })

  it('goes back to an earlier design after a delete was undone', async () => {
    resize(1000)
    await done()
    await saved().remove(saved().pieces[0].id)
    await saved().undoRemove()
    resize(1100)
    await done()
    resize(1000)
    await done()
    expect(file.pieces().map(({ design }) => design.spec.widthMm)).toEqual([1000])
  })

  it('opening an older project neither fills the list nor puts an old design back', async () => {
    resize(1000)
    await done()
    const older = app().scene.cabinets
    resize(1100)
    await done()
    app().undo()
    saved().projectOpened(older)
    expect(file.changes).toHaveLength(2)
    await done()
    expect(file.pieces().map(({ design }) => design.spec.widthMm)).toEqual([1100])
    resize(1200)
    await done()
    app().undo()
    await done()
    expect(file.pieces().map(({ design }) => design.spec.widthMm)).toEqual([1000])
  })

  it('keeps rows that did not change the same object', async () => {
    resize(1000)
    await done()
    const [first] = saved().pieces
    app().addCompartmentPiece('tv-bench', '')
    const spec = createStarterSpec('tv-bench', 'Bank')
    app().updateSelectedDesign(compartmentPieceOf(setPartSize(spec, 'c-2', 400)))
    await done()
    expect(saved().pieces).toHaveLength(2)
    expect(saved().pieces[1]).toBe(first)
  })
})

describe('when the file does not work', () => {
  const failed: SavedPiecesAnswer = { status: 'failed', message: 'EPERM', damagedPath: null }

  it('tells that a piece was not saved, and saves it at the next Done', async () => {
    resize(1000)
    file.breakWith(failed)
    await done()
    expect(saved().problem).toEqual({ kind: 'failed', saving: true, message: 'EPERM' })
    await saved().read()
    expect(saved().status).toBe('failed')
    file.breakWith(null)
    await done()
    expect(saved()).toMatchObject({ problem: null, status: 'ready' })
    expect(file.names()).toEqual(['Boekenkast'])
  })

  it('keeps the entry when deleting it fails, and the notice when bringing it back fails', async () => {
    resize(1000)
    await done()
    const { id } = saved().pieces[0]
    file.breakWith(failed)
    await saved().remove(id)
    expect(saved().removed).toBeNull()
    expect(saved().pieces).toHaveLength(1)
    file.breakWith(null)
    await saved().remove(id)
    file.breakWith(failed)
    await saved().undoRemove()
    expect(saved().removed?.id).toBe(id)
  })

  it('tells about a newer list once, and where a damaged one is until that is closed', async () => {
    resize(1000)
    file.breakWith({ status: 'newer' })
    await done()
    expect(saved()).toMatchObject({ status: 'newer', problem: { kind: 'newer' } })
    saved().dismissProblem()
    await done()
    expect(saved().problem).toBeNull()
    file.breakWith({ status: 'ready', pieces: [], damagedPath: 'C:/x-damaged.json' })
    await saved().read()
    file.breakWith(null)
    await saved().read()
    expect(saved().damagedPath).toBe('C:/x-damaged.json')
  })

  it('treats a request that throws as a failure', async () => {
    const throwing = createSavedPiecesState({
      read: () => Promise.reject(new Error('gone')),
      change: () => Promise.reject(new Error('gone'))
    })
    await throwing.getState().read()
    expect(throwing.getState().status).toBe('failed')
    await throwing.getState().rename('a', 'b')
    expect(throwing.getState().problem).toEqual({ kind: 'failed', saving: false, message: 'gone' })
  })
})
