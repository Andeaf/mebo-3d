import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultDesign } from '@core/catalog/registry'
import { createDefaultCustomPieceSpec, CUSTOM_PIECE_KIND } from '@core/customPiece'
import { designFootprintSize, designWithWidthMm, isPieceDesign, type CabinetDesign } from '@core/design'
import { sceneHasOverlap } from '@core/footprint'
import { wallOf } from '@core/placement'
import { createEmptyScene, findPlacedCabinet, type SceneDesign } from '@core/scene'
import { useAppStore } from '@state/store'

const state = () => useAppStore.getState()
const base = (widthMm: number): CabinetDesign => designWithWidthMm(createDefaultDesign('base-cabinet'), widthMm)
const piece = (widthMm: number, mountingHeightMm = 0): CabinetDesign => ({
  kind: CUSTOM_PIECE_KIND,
  spec: { ...createDefaultCustomPieceSpec('Stuk'), widthMm, mountingHeightMm }
})
const wallOfId = (id: string) => wallOf(state().scene, findPlacedCabinet(state().scene, id)!)
const widthOf = (id: string) => designFootprintSize(findPlacedCabinet(state().scene, id)!.design).widthMm

function start(designs: readonly CabinetDesign[], selected: number, room = { widthMm: 3000, lengthMm: 5000, wallHeightMm: 2600 }): SceneDesign {
  useAppStore.setState(useAppStore.getInitialState(), true)
  let left = -room.widthMm / 2
  const cabinets = designs.map((design, index) => {
    const { widthMm, depthMm } = designFootprintSize(design)
    left += widthMm
    return {
      id: `cab-${index + 1}`,
      design,
      positionX: left - widthMm / 2,
      positionZ: -room.lengthMm / 2 + depthMm / 2,
      rotationDeg: 0 as const,
      frontMaterialId: null,
      pieceId: isPieceDesign(design) ? `piece-${index}` : null
    }
  })
  const scene = { ...createEmptyScene(), room, cabinets }
  useAppStore.setState({ scene, savedScene: scene, nextCabinetNumber: 9, selectedCabinetId: `cab-${selected}` })
  return scene
}

describe('a width that does not fit where the piece stands', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  it('offers another wall that has room, and puts the piece there in one step', () => {
    const scene = start([base(1200), piece(1200)], 2)
    state().resizeSelectedWidth(2200, 'widthMm')
    expect(state().scene).toBe(scene)
    expect(state().gateNotice).toBeNull()
    expect(state().wallOffer).toMatchObject({ cabinetId: 'cab-2', widthMm: 2200, wallId: 'right', refusal: { missingMm: 400 } })
    state().acceptWallOffer()
    expect([wallOfId('cab-2'), widthOf('cab-2'), wallOfId('cab-1')]).toEqual(['right', 2200, 'back'])
    expect(findPlacedCabinet(state().scene, 'cab-1')).toBe(scene.cabinets[0])
    expect(sceneHasOverlap(state().scene)).toBe(false)
    expect(state().wallOffer).toBeNull()
    expect(state().history.past).toHaveLength(1)
    state().undo()
    expect(state().scene).toBe(scene)
  })

  it('works for a hanging piece and while the piece is open', () => {
    start([base(1200), piece(1200), piece(1200, 1400)], 3, { widthMm: 3600, lengthMm: 5000, wallHeightMm: 2600 })
    state().enterPieceEditor()
    state().resizeSelectedWidth(3800, 'widthMm')
    expect(state().wallOffer).toMatchObject({ cabinetId: 'cab-3', widthMm: 3800 })
    state().acceptWallOffer()
    expect(widthOf('cab-3')).toBe(3800)
    expect(wallOfId('cab-3')).not.toBe('back')
    expect(state().editor.editingPieceId).toBe('cab-3')
  })

  it('shows the wall of the piece in the front view, also after undo and redo', () => {
    start([base(1200), piece(1200)], 2)
    state().setView('front')
    state().resizeSelectedWidth(2200)
    state().acceptWallOffer()
    expect(state().frontWall).toBe('right')
    state().undo()
    expect(state().frontWall).toBe('back')
    expect(state().selectedCabinetId).toBe('cab-2')
    state().redo()
    expect(state().frontWall).toBe('right')
  })

  it('shows the plain refusal when no wall has room', () => {
    const scene = start([base(1200), piece(1200)], 2, { widthMm: 3000, lengthMm: 2000, wallHeightMm: 2600 })
    state().resizeSelectedWidth(3400, 'widthMm')
    expect(state().scene).toBe(scene)
    expect(state().wallOffer).toBeNull()
    expect(state().gateNotice).toMatchObject({ missingMm: 1600 })
  })

  it('stays through a selection and time, and goes when closed', () => {
    start([base(1200), piece(1200)], 2)
    state().resizeSelectedWidth(2200, 'widthMm')
    const offer = state().wallOffer
    vi.advanceTimersByTime(60_000)
    state().selectCabinet('cab-1')
    state().setStep('finishes')
    expect(state().wallOffer).toBe(offer)
    state().dismissWallOffer()
    expect(state().wallOffer).toBeNull()
  })

  it.each([
    ['the width is changed to one that fits', () => state().resizeSelectedWidth(1400, 'widthMm')],
    ['the piece is deleted', () => state().deleteSelected()],
    ['its neighbour is gone, so the width fits here', () => {
      state().selectCabinet('cab-1')
      state().deleteSelected()
    }],
    ['the project is closed', () => state().resetProject()]
  ])('goes when it is no longer true: %s', (_name, change) => {
    start([base(1200), piece(1200)], 2)
    state().resizeSelectedWidth(2200, 'widthMm')
    expect(state().wallOffer).not.toBeNull()
    change()
    expect(state().wallOffer).toBeNull()
  })

  it('names the wall that still has room after another cabinet took the first one', () => {
    start([base(1200), piece(1200)], 2, { widthMm: 3000, lengthMm: 4000, wallHeightMm: 2600 })
    state().resizeSelectedWidth(2200, 'widthMm')
    const first = state().wallOffer!.wallId
    state().acceptWallOffer()
    expect(wallOfId('cab-2')).toBe(first)
  })
})
