import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStarterSpec } from '@core/compartment/starters'
import { createDefaultCustomPieceSpec, CUSTOM_PIECE_KIND } from '@core/customPiece'
import { createDefaultDesign } from '@core/catalog/registry'
import { compartmentPieceOf, designFootprintSize, isPieceDesign } from '@core/design'
import { placedCabinetRect } from '@core/footprint'
import { createEmptyScene, type PlacedCabinet, type SceneDesign } from '@core/scene'
import { useAppStore } from '@state/store'

const state = () => useAppStore.getState()

const spans = (): number[][] =>
  state().scene.cabinets.map((cabinet) => {
    const rect = placedCabinetRect(cabinet)
    return [rect.minX + 2000, rect.maxX + 2000]
  })

function setWidth(widthMm: number): void {
  state().resizeSelectedWidth(widthMm, 'widthMm')
}

function against(id: string, design: PlacedCabinet['design'], fromMm: number, widthMm: number, depthMm: number): PlacedCabinet {
  return {
    id,
    design,
    positionX: fromMm + widthMm / 2 - 2000,
    positionZ: -1500 + depthMm / 2,
    rotationDeg: 0,
    frontMaterialId: null,
    pieceId: isPieceDesign(design) ? id : null
  }
}

function start(): SceneDesign {
  useAppStore.setState(useAppStore.getInitialState(), true)
  const wardrobe = { ...createStarterSpec('wardrobe'), widthMm: 1200 }
  const piece = { ...createDefaultCustomPieceSpec('Stuk'), widthMm: 1200 }
  const scene: SceneDesign = {
    ...createEmptyScene(),
    cabinets: [
      against('cab-1', compartmentPieceOf(wardrobe), 900, 1200, wardrobe.depthMm),
      against('cab-2', { kind: CUSTOM_PIECE_KIND, spec: piece }, 2100, 1200, piece.depthMm)
    ]
  }
  useAppStore.setState({ scene, savedScene: scene, nextCabinetNumber: 3, selectedCabinetId: 'cab-2' })
  return scene
}

describe('the hand test of 0.13.0: a wardrobe with a piece beside it in 4000 mm', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  it('puts the wardrobe back when the piece goes from 1200 to 2560 and back to 1200', () => {
    start()
    expect(spans()).toEqual([[900, 2100], [2100, 3300]])
    setWidth(2560)
    expect(spans()).toEqual([[240, 1440], [1440, 4000]])
    setWidth(1200)
    expect(spans()).toEqual([[900, 2100], [2100, 3300]])
    setWidth(600)
    expect(spans()).toEqual([[900, 2100], [2100, 2700]])
  })

  it.each([
    ['typed, with seconds between', [2560, 1200], 5000],
    ['with the slider', [1300, 1700, 2100, 2560, 2300, 1900, 1500, 1200], 20],
    ['with the arrows', [...Array.from({ length: 136 }, (_, i) => 1210 + 10 * i), ...Array.from({ length: 136 }, (_, i) => 2550 - 10 * i)], 80]
  ])('ends exactly where it began: %s', (_name, widths, pauseMs) => {
    const scene = start()
    for (const widthMm of widths) {
      vi.advanceTimersByTime(pauseMs)
      setWidth(widthMm)
    }
    expect(state().scene).toBe(scene)
    expect(spans()).toEqual([[900, 2100], [2100, 3300]])
    if (pauseMs < 1000) {
      expect(state().history.past).toEqual([])
    } else {
      state().undo()
      expect(spans()).toEqual([[240, 1440], [1440, 4000]])
      state().undo()
      expect(state().scene).toBe(scene)
    }
  })

  it('undoes a burst in one step and counts the next width from what undo brought back', () => {
    const scene = start()
    setWidth(1900)
    setWidth(2560)
    state().undo()
    expect(state().scene).toBe(scene)
    state().redo()
    setWidth(1200)
    expect(spans()).toEqual([[240, 1440], [1440, 2640]])
  })

  it.each([
    ['another selection', () => {
      state().selectCabinet('cab-1')
      state().selectCabinet('cab-2')
    }],
    ['another change', () => state().updateRoom({ ...state().scene.room, wallHeightMm: 2700 })]
  ])('starts from the new situation after %s', (_name, between) => {
    start()
    setWidth(2560)
    between()
    setWidth(1200)
    expect(spans()).toEqual([[240, 1440], [1440, 2640]])
  })

  it('leaves the piece as it is when a width does not fit, and still knows the way back', () => {
    start()
    setWidth(2560)
    const wide = state().scene
    setWidth(2900)
    expect(state().scene).toBe(wide)
    setWidth(1200)
    expect(spans()).toEqual([[900, 2100], [2100, 3300]])
  })
})

describe('a kitchen row', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  function row(fromMm: number, widths: readonly number[], selected: number): SceneDesign {
    useAppStore.setState(useAppStore.getInitialState(), true)
    let left = fromMm
    const cabinets = widths.map((widthMm, index) => {
      const design = createDefaultDesign('base-cabinet')
      if (design.kind !== 'base-cabinet') {
        throw new Error('expected a base cabinet')
      }
      const placed = against(
        `cab-${index + 1}`,
        { kind: design.kind, params: { ...design.params, widthMm, doorCount: 1 } },
        left,
        widthMm,
        designFootprintSize(design).depthMm
      )
      left += widthMm
      return placed
    })
    const scene: SceneDesign = { ...createEmptyScene(), cabinets }
    useAppStore.setState({ scene, savedScene: scene, nextCabinetNumber: 9, selectedCabinetId: `cab-${selected}` })
    return scene
  }

  it('goes back to the same places and the same single door', () => {
    const scene = row(400, [600, 600, 600, 600], 2)
    for (const widthMm of [700, 900, 1200]) {
      setWidth(widthMm)
    }
    expect(spans()).toEqual([[400, 1000], [1000, 2200], [2200, 2800], [2800, 3400]])
    expect(state().scene.cabinets[1].design).toMatchObject({ params: { doorCount: 2 } })
    setWidth(600)
    expect(state().scene).toBe(scene)
  })

  it('keeps the left edge when narrowing, also when the row ends against the right wall', () => {
    row(1600, [600, 600, 600, 600], 2)
    setWidth(400)
    expect(spans()).toEqual([[1600, 2200], [2200, 2600], [2600, 3200], [3200, 3800]])
  })
})

describe('a burst that comes back to where it began', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  it.each<[string, (sizeMm: number) => void, number[]]>([
    ['a width that is not the first one', setWidth, [1400, 1450, 1500, 1450, 1400]],
    [
      'a height',
      (heightMm) => {
        const { design } = state().scene.cabinets[1]
        if (design.kind === CUSTOM_PIECE_KIND) {
          state().updateSelectedDesign({ ...design, spec: { ...design.spec, heightMm } }, 'heightMm')
        }
      },
      [700, 750, 800, 750, 700]
    ]
  ])('leaves %s without an undo step and without a change to save', (_, setSize, [first, ...burst]) => {
    start()
    setSize(first)
    const saved = state().scene
    useAppStore.setState({ savedScene: saved })
    const steps = state().history.past.length
    vi.advanceTimersByTime(2000)
    burst.forEach(setSize)
    expect(state().scene).toBe(saved)
    expect(state().history.past).toHaveLength(steps)
  })
})
