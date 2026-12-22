import { describe, expect, it } from 'vitest'
import { createDefaultDesign } from '@core/catalog/registry'
import { dragInRow } from '@core/placement'
import { createEmptyScene, findPlacedCabinet, type PlacedCabinet, type SceneDesign } from '@core/scene'
import { tryPlaceWithoutOverlap } from '@core/snap'
import { frontDragStep } from '../frontDrag'

const base = (id: string, positionX: number, positionZ: number, rotationDeg: 0 | 270 = 0): PlacedCabinet => {
  const design = createDefaultDesign('base-cabinet')
  return {
    id,
    design: { ...design, params: { ...design.params, widthMm: 600, heightMm: 720, depthMm: 560 } } as typeof design,
    positionX,
    positionZ,
    rotationDeg,
    frontMaterialId: null
  }
}

const sceneOf = (...cabinets: PlacedCabinet[]): SceneDesign => ({
  ...createEmptyScene(),
  room: { ...createEmptyScene().room, widthMm: 4000, lengthMm: 3000 },
  plinth: { heightMm: 0, materialId: 'melamine-white-18' },
  cabinets
})

const landed = (scene: SceneDesign, positionX: number, positionZ: number, dropped = false): PlacedCabinet => {
  const attempt = { base: scene, current: scene, cabinetId: 'cab-1', positionX, positionZ, dropped }
  const step = frontDragStep(attempt)
  const after =
    step === 'hold'
      ? scene
      : step === 'drag'
        ? dragInRow(scene, 'cab-1', positionX, positionZ)
        : tryPlaceWithoutOverlap(scene, { ...scene.cabinets[0], positionX, positionZ })
  return findPlacedCabinet(after!, 'cab-1')!
}

describe('frontDragStep', () => {
  it('drags freely along the wall', () => {
    const scene = sceneOf(base('cab-1', 0, -1220))
    expect(landed(scene, 700, -1220)).toMatchObject({ positionX: 700, positionZ: -1220, rotationDeg: 0 })
  })

  it.each([1690, 1700, 1720, 2400])('dragged to %d it stands in the right corner, still on the back wall', (x) => {
    const scene = sceneOf(base('cab-1', 0, -1220))
    expect(landed(scene, x, -1220)).toMatchObject({ positionX: 1700, positionZ: -1220, rotationDeg: 0 })
  })

  it.each([-1190, -1220, -2000])('dragged to %d on the right wall it stays on the right wall', (z) => {
    const scene = sceneOf(base('cab-1', 1720, 0, 270))
    expect(landed(scene, 1720, z)).toMatchObject({ positionX: 1720, positionZ: -1200, rotationDeg: 270 })
  })

  it('stays put when the row has no room, moving or dropped', () => {
    const scene = sceneOf(
      base('cab-1', -1700, -1220),
      ...[-1100, -500, 100, 700, 1300].map((x, index) => base(`cab-${index + 2}`, x, -1220))
    )
    expect(landed(scene, -500, -1220)).toEqual(scene.cabinets[0])
    expect(landed(scene, -500, -1220, true)).toMatchObject({ positionZ: -1220, rotationDeg: 0 })
  })
})
