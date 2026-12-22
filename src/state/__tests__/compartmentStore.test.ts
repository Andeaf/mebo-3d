import { beforeEach, describe, expect, it } from 'vitest'
import { divide } from '@core/compartment/edit'
import { isSplit, type CompartmentPieceSpec } from '@core/compartment/spec'
import { compartmentPieceOf, isCompartmentPieceDesign } from '@core/design'
import { isProjectDirty, useAppStore } from '@state/store'

const state = () => useAppStore.getState()

function pieceSpec(): CompartmentPieceSpec {
  const design = state().scene.cabinets.find((cabinet) => cabinet.id === state().selectedCabinetId)?.design
  if (design === undefined || !isCompartmentPieceDesign(design)) {
    throw new Error('no compartment piece selected')
  }
  return design.spec
}

beforeEach(() => useAppStore.setState(useAppStore.getInitialState(), true))

describe('a compartment piece in the store', () => {
  it('goes through the starters into the editor, in the Front view', () => {
    state().openStarters()
    expect(state().startersOpen).toBe(true)
    state().addCompartmentPiece('wardrobe', 'Kledingkast')
    expect(state()).toMatchObject({ startersOpen: false, pieceView: 'front', selectedCabinetId: 'cab-1' })
    expect(state().editor).toMatchObject({ editingPieceId: 'cab-1', selectedCompartmentIds: [] })
    expect(state().history.past).toHaveLength(1)
  })

  it('selects the one compartment of an empty piece at once', () => {
    state().addCompartmentPiece('empty', '')
    expect(state().editor.selectedCompartmentIds).toEqual(['c-1'])
  })

  it('leaves the starters with another step, without a trace', () => {
    state().openStarters()
    state().setStep('room')
    expect(state().startersOpen).toBe(false)
    expect(isProjectDirty(state())).toBe(false)
  })

  it('takes an edit with its selection as one entry, and undo keeps the editor open', () => {
    state().addCompartmentPiece('empty', '')
    state().editPiece(divide(pieceSpec(), ['c-1'], 3, 'columns'))
    const root = pieceSpec().root
    expect(isSplit(root) && root.parts).toHaveLength(3)
    expect(state().editor.selectedCompartmentIds).toHaveLength(3)
    expect(state().history.past).toHaveLength(2)
    state().undo()
    expect(state().editor).toMatchObject({ editingPieceId: 'cab-1', selectedCompartmentIds: ['c-1'] })
  })

  it('refuses a size its compartments do not fit in, with the numbers', () => {
    state().addCompartmentPiece('wardrobe', '')
    const before = state().scene
    state().updateSelectedDesign(compartmentPieceOf({ ...pieceSpec(), widthMm: 300 }))
    expect(state().scene).toBe(before)
    expect(state().gateNotice).toMatchObject({ reason: 'piece', problem: { code: 'too-small', axis: 'width' } })
  })

  it('gives the piece its own front, or the one of the project', () => {
    state().addCompartmentPiece('tv-bench', '')
    state().setSelectedFront('front-oak-18')
    expect(state().scene.cabinets[0].frontMaterialId).toBe('front-oak-18')
  })

  it('shows a refused choice as a notice while the editor is open, and changes nothing else', () => {
    const problem = { code: 'door-wide', ownerId: 'part-1', maxMm: 600, hasMm: 1196 } as const
    state().refusePiece(problem)
    expect(state().gateNotice).toBeNull()
    state().addCompartmentPiece('empty', '')
    const { scene, history } = state()
    state().refusePiece(problem)
    expect(state().gateNotice).toMatchObject({ reason: 'piece', problem })
    expect(state().scene).toBe(scene)
    expect(state().history).toBe(history)
  })
})
