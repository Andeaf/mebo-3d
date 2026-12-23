import { beforeEach, describe, expect, it } from 'vitest'
import { divide, resizePiece, setDoors } from '@core/compartment/edit'
import { compartmentsOf, isSplit, type CompartmentPieceSpec } from '@core/compartment/spec'
import { compartmentPieceOf, generateCabinet, isCompartmentPieceDesign } from '@core/design'
import { placedVerticalInterval } from '@core/footprint'
import { describeFronts } from '@core/geometry/fronts'
import { computePlinths } from '@core/plinthLayout'
import { effectiveFrontMaterialId } from '@core/scene'
import { quoteForScene } from '@core/scenePricing'
import { SHIPPED } from '../../core/__tests__/cutListFixtures'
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
    const problem = { code: 'door-wide', ownerId: 'part-1', leaves: 1, maxMm: 600, hasMm: 1196 } as const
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

describe('what the open piece tells and offers', () => {
  const leaves = (): number[] =>
    compartmentsOf(pieceSpec().root).flatMap((node) => node.doors.map((group) => group.leaves))

  it('says how many doors there are when widening doubles them, and not for a chosen door count', () => {
    state().addCompartmentPiece('wardrobe', '')
    state().updateSelectedDesign(compartmentPieceOf(resizePiece(pieceSpec(), { widthMm: 1801 })))
    expect(state().gateNotice).toBeNull()
    state().updateSelectedDesign(compartmentPieceOf(resizePiece(pieceSpec(), { widthMm: 2000 })))
    expect(state().gateNotice?.problem).toEqual({ code: 'doors-doubled', maxMm: 600, count: 6 })
    state().undo()
    const [first] = compartmentsOf(pieceSpec().root).filter((node) => node.doors.length > 0)
    state().editPiece({ spec: setDoors(pieceSpec(), [first.id], 2, false), selectedIds: [first.id] })
    expect(state().gateNotice).toBeNull()
  })

  it('takes the doubled doors away again when the piece goes back to its first width', () => {
    state().addCompartmentPiece('wardrobe', '')
    state().resizeSelectedPiece({ widthMm: 2000 })
    expect(leaves()).toEqual([2, 2, 2])
    state().resizeSelectedPiece({ widthMm: 1800 })
    expect(leaves()).toEqual([1, 1, 1])
    state().resizeSelectedPiece({ widthMm: 2000 })
    state().resizeSelectedPiece({ heightMm: 2300 })
    state().resizeSelectedPiece({ widthMm: 1800 })
    expect(leaves()).toEqual([2, 2, 2])
  })

  it('counts the doors from the start of a drag: past the limit and back changes nothing', () => {
    state().addCompartmentPiece('wardrobe', '')
    const { scene, history } = state()
    state().beginGesture()
    for (const widthMm of [1805, 2000, 2100, 1900]) {
      state().resizeSelectedPiece({ widthMm })
    }
    expect(leaves()).toEqual([2, 2, 2])
    expect(state().gateNotice?.problem).toMatchObject({ code: 'doors-doubled', count: 6 })
    state().resizeSelectedPiece({ widthMm: 1801 })
    expect(pieceSpec().widthMm).toBe(1801)
    expect(leaves()).toEqual([1, 1, 1])
    expect(state().gateNotice).toBeNull()
    state().resizeSelectedPiece({ widthMm: 2000 })
    state().resizeSelectedPiece({ widthMm: 1800 })
    expect(state().gateNotice).toBeNull()
    state().endGesture()
    expect(state().scene).toBe(scene)
    expect(state().history.past).toHaveLength(history.past.length)
  })

  it('ends a drag past the limit with six doors, as one undo step', () => {
    state().addCompartmentPiece('wardrobe', '')
    const { scene } = state()
    state().beginGesture()
    state().resizeSelectedPiece({ widthMm: 1900 })
    state().resizeSelectedPiece({ widthMm: 2000 })
    state().endGesture()
    expect(leaves()).toEqual([2, 2, 2])
    state().undo()
    expect(state().scene).toBe(scene)
  })

  it('makes the open piece narrower when its offer is accepted, and keeps it open', () => {
    const { widthMm } = state().scene.room
    const units = Math.floor((widthMm - 300) / 600)
    for (let unit = 0; unit < units; unit += 1) {
      state().addCabinet('base-cabinet')
    }
    state().addCompartmentPiece('bookcase', '')
    const offer = state().gateNotice?.offer
    expect(offer?.cabinetId).toBe(state().editor.editingPieceId)
    const open = state().editor.editingPieceId
    state().acceptRowOffer()
    expect(state().gateNotice).toBeNull()
    expect(pieceSpec().widthMm).toBe(offer?.row.widthMm)
    expect(state().editor.editingPieceId).toBe(open)
  })
})

describe('converting the open piece', () => {
  const look = () => {
    const { scene } = state()
    const [placed] = scene.cabinets
    return {
      totalEur: Number(quoteForScene(scene, SHIPPED).totalEur.toFixed(6)),
      plinths: computePlinths(scene),
      interval: placedVerticalInterval(placed, scene.plinth.heightMm),
      doors: describeFronts(generateCabinet(placed.design, effectiveFrontMaterialId(scene, placed)))
        .filter((front) => front.motion !== 'slide')
        .map((front) => front.motion)
    }
  }

  it.each([
    ['tv-bench', 2400, false],
    ['wardrobe', 1800, false],
    ['wardrobe', 2000, false],
    ['wardrobe', 2000, true]
  ] as const)('%s of %d, on the plinth %s: the same furniture, one undo back', (starter, widthMm, onPlinth) => {
    state().addCompartmentPiece(starter, 'Stuk')
    state().editPiece({ spec: { ...resizePiece(pieceSpec(), { widthMm }), onPlinth }, selectedIds: [] })
    expect(pieceSpec()).toMatchObject({ widthMm, onPlinth })
    const scene = state().scene
    const steps = state().history.past.length
    const before = look()
    expect(before.plinths.length > 0).toBe(onPlinth)

    state().convertPiece()
    expect(state().scene.cabinets[0].design.kind).toBe('custom-piece')
    expect(state().editor.editingPieceId).toBe('cab-1')
    expect(look()).toEqual(before)
    expect(state().history.past).toHaveLength(steps + 1)

    state().undo()
    expect(state().scene).toBe(scene)
    expect(look()).toEqual(before)
  })
})
