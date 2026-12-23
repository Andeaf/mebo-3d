import { describe, expect, it } from 'vitest'
import { createDefaultDesign, type CabinetKind } from '@core/catalog/registry'
import { wallOf } from '@core/placement'
import { createEmptyScene, type PlacedCabinet, type RotationDegrees, type SceneDesign } from '@core/scene'
import { rowTotals, spreadLabels, visibleOnWall, widthLabels } from '../labels'

const cabinet = (
  id: string,
  kind: CabinetKind,
  params: Readonly<Record<string, number>>,
  positionX: number,
  positionZ: number,
  rotationDeg: RotationDegrees = 0
): PlacedCabinet => {
  const design = createDefaultDesign(kind)
  return {
    id,
    design: { ...design, params: { ...design.params, ...params } } as typeof design,
    positionX,
    positionZ,
    rotationDeg,
    frontMaterialId: null, pieceId: null
  }
}

const BASE = { heightMm: 720, depthMm: 560 }
const NARROW = cabinet('cab-1', 'base-cabinet', { ...BASE, widthMm: 600 }, -700, -1220)
const WIDE = cabinet('cab-2', 'base-cabinet', { ...BASE, widthMm: 800 }, 0, -1220)
const HANGING = cabinet(
  'cab-3',
  'wall-cabinet',
  { widthMm: 600, heightMm: 720, depthMm: 320, mountingHeightMm: 1400 },
  -700,
  -1340
)
const SIDE = cabinet('cab-4', 'base-cabinet', { ...BASE, widthMm: 600 }, 1720, 0, 270)

const SCENE: SceneDesign = {
  ...createEmptyScene(),
  room: { ...createEmptyScene().room, widthMm: 4000, lengthMm: 3000 },
  plinth: { heightMm: 100, materialId: 'melamine-white-18' },
  cabinets: [NARROW, WIDE, HANGING, SIDE]
}

describe('widthLabels', () => {
  it('labels only the selected cabinet in 3D', () => {
    expect(widthLabels(SCENE, SCENE.cabinets, '3d', null)).toEqual([])
    const labels = widthLabels(SCENE, SCENE.cabinets, '3d', 'cab-2')
    expect(labels.map(({ cabinetId, widthMm }) => [cabinetId, widthMm])).toEqual([['cab-2', 800]])
  })

  it('puts floor cabinets under the floor line and hanging ones above their top in front view', () => {
    const [narrow, , hanging] = widthLabels(SCENE, SCENE.cabinets, 'front', null)
    expect(narrow).toMatchObject({ widthMm: 600, anchorMm: { x: -700, y: 0, z: -940 }, push: { x: 0, y: 1 } })
    expect(hanging).toMatchObject({ widthMm: 600, anchorMm: { x: -700, y: 2120, z: -1180 }, push: { x: 0, y: -1 } })
  })

  it('labels every cabinet from above, on the side its front faces', () => {
    const labels = widthLabels(SCENE, SCENE.cabinets, 'top', null)
    expect(labels).toHaveLength(4)
    expect(labels[3].anchorMm.x).toBe(1440)
    expect(labels[3].push.x).toBe(-1)
  })
})

describe('rowTotals', () => {
  it('adds up a row and says nothing about a single cabinet', () => {
    const totals = rowTotals(SCENE, SCENE.cabinets)
    expect(totals).toHaveLength(1)
    expect(totals[0]).toMatchObject({
      totalMm: 1400,
      above: false,
      fromMm: { x: -1000, y: 0 },
      toMm: { x: 400, y: 0 }
    })
  })
})

describe('visibleOnWall', () => {
  it('keeps the cabinets of one wall', () => {
    expect(visibleOnWall(SCENE, 'back', wallOf).map(({ id }) => id)).toEqual(['cab-1', 'cab-2', 'cab-3'])
    expect(visibleOnWall(SCENE, 'right', wallOf).map(({ id }) => id)).toEqual(['cab-4'])
    expect(visibleOnWall(SCENE, 'left', wallOf)).toEqual([])
  })
})

describe('spreadLabels', () => {
  const box = (x: number, y: number) => ({ x, y, width: 40, height: 24 })
  const push = { x: 0, y: 1 }

  it('leaves labels that fit where they are', () => {
    const labels = [box(0, 0), box(43, 0)].map((item) => ({ box: item, push }))
    expect(spreadLabels(labels)).toEqual([box(0, 0), box(43, 0)])
  })

  it('moves a colliding label one step away from its cabinet', () => {
    const labels = [box(0, 0), box(30, 0), box(60, 0)].map((item) => ({ box: item, push }))
    expect(spreadLabels(labels)).toEqual([box(0, 0), box(30, 27), box(60, 0)])
  })
})
