import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStarterSpec } from '@core/compartment/starters'
import { createDefaultDesign } from '@core/catalog/registry'
import { compartmentPieceOf, designFootprintSize } from '@core/design'
import { createEmptyScene, type SceneDesign } from '@core/scene'
import { useAppStore } from '@state/store'

const state = () => useAppStore.getState()
const width = (index = 0): number => designFootprintSize(state().scene.cabinets[index].design).widthMm

function start(first: 'wardrobe' | 'base', widthMm: number): SceneDesign {
  useAppStore.setState(useAppStore.getInitialState(), true)
  const base = createDefaultDesign('base-cabinet')
  const design =
    first === 'wardrobe' ? compartmentPieceOf({ ...createStarterSpec('wardrobe'), widthMm }) : base
  const { widthMm: wide, depthMm } = designFootprintSize(design)
  const beside = designFootprintSize(base)
  const room = { ...createEmptyScene().room, widthMm: 4000, lengthMm: 4000 }
  const scene: SceneDesign = {
    ...createEmptyScene(),
    room,
    cabinets: [
      { id: 'cab-1', design, positionX: -1100 + wide / 2, positionZ: -2000 + depthMm / 2, rotationDeg: 0, frontMaterialId: null, pieceId: first === 'wardrobe' ? 'p' : null },
      { id: 'cab-2', design: base, positionX: -1100 + wide + beside.widthMm / 2, positionZ: -2000 + beside.depthMm / 2, rotationDeg: 0, frontMaterialId: null, pieceId: null }
    ]
  }
  useAppStore.setState({ scene, savedScene: scene, nextCabinetNumber: 3, selectedCabinetId: 'cab-1' })
  return scene
}

function hold(from: number, to: number): void {
  state().beginGesture()
  const direction = Math.sign(to - from) * 10
  for (let mm = from; mm !== to; ) {
    mm += direction
    vi.advanceTimersByTime(80)
    state().resizeSelectedWidth(mm, 'widthMm')
  }
  state().endGesture()
}

describe('holding an arrow of a number field', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('is one undo step, also when it lasts longer than a second', () => {
    const scene = start('base', 600)
    hold(600, 900)
    expect(width()).toBe(900)
    expect(state().history.past).toHaveLength(1)
    state().undo()
    expect(state().scene).toBe(scene)
  })

  it('makes two quick clicks two undo steps', () => {
    start('base', 600)
    hold(600, 610)
    hold(610, 620)
    expect(state().history.past).toHaveLength(2)
    state().undo()
    expect(width()).toBe(610)
  })

  it('restores the row when the second hold goes back, in two undo steps', () => {
    const scene = start('wardrobe', 1200)
    hold(1200, 2600)
    expect(state().scene.cabinets[0].positionX).not.toBe(scene.cabinets[0].positionX)
    hold(2600, 1200)
    expect(state().scene).toBe(scene)
    expect(state().history.past).toHaveLength(2)
  })

  it('keeps the steps before a refusal as one undo step and leaves the refusal on screen', () => {
    const scene = start('wardrobe', 2000)
    state().beginGesture()
    let steps = 0
    for (let mm = 2010; ; mm += 10) {
      const before = state().scene
      state().resizeSelectedWidth(mm, 'widthMm')
      if (state().scene === before) {
        break
      }
      steps += 1
    }
    state().endGesture()
    expect(steps).toBeGreaterThan(10)
    expect(state().gateNotice ?? state().wallOffer).not.toBeNull()
    expect(state().history.past).toEqual([scene])
  })

  it('records nothing for a hold that was refused at once, and ignores undo while it runs', () => {
    const scene = start('base', 600)
    state().beginGesture()
    state().endGesture()
    expect(state().history.past).toEqual([])
    state().beginGesture()
    state().resizeSelectedWidth(700, 'widthMm')
    state().undo()
    expect(width()).toBe(700)
    state().endGesture()
    state().undo()
    expect(state().scene).toBe(scene)
  })

  it('tells about doubled doors in the hold that doubles them, not again in the next one', () => {
    start('wardrobe', 1800)
    hold(1800, 1900)
    expect(state().gateNotice?.problem).toMatchObject({ code: 'doors-doubled' })
    hold(1900, 1910)
    expect(state().gateNotice).toBeNull()
  })
})
