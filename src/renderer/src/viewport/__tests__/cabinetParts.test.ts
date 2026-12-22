import { describe, expect, it, vi } from 'vitest'
import type { CabinetBuild } from '@core/catalog/parts'
import { CABINET_KINDS, createDefaultDesign } from '@core/catalog/registry'
import { generateCabinet } from '@core/design'
import type { FrontVisual } from '@core/geometry/fronts'
import { GeneratedGeometry } from '@core/geometry/GeometrySource'
import { applianceParts, cabinetParts, drawerPullMm, finishOf, type Part, type PartMotion } from '../cabinetParts'
import { panelGrainAxis } from '@core/panel'
import type { Box3 } from '@core/units'
import { lineGeometry, movedPoint, solidGeometry } from '../partGeometry'

vi.mock('@core/geometry/fronts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@core/geometry/fronts')>()),
  describeFronts: (build: CabinetBuild): readonly FrontVisual[] =>
    build.panels
      .filter((panel) => panel.role === 'door' || panel.role === 'drawer-front')
      .map((panel, index) => ({
        panelId: panel.id,
        motion: panel.role === 'drawer-front' ? 'slide' : index === 0 ? 'hinge-left' : 'hinge-right',
        handle: { center: { ...panel.box.center, z: panel.box.center.z + 20 }, size: { x: 12, y: 160, z: 22 } }
      }))
}))

const sameBox = (a: Box3, b: Box3): boolean => JSON.stringify(a) === JSON.stringify(b)

const ORIGIN = { x: 0, y: 0, z: 0 }

const part = (motion: PartMotion | null = null, outlined = true): Part => ({
  box: { center: { x: 200, y: 360, z: 569 }, size: { x: 400, y: 700, z: 18 } },
  finish: { color: '#ffffff', wood: true, metalness: 0, roughness: 0.7 },
  grain: 'y',
  outlined,
  motion
})

const baseCabinet = (): CabinetBuild => {
  const design = createDefaultDesign('base-cabinet')
  return generateCabinet({ ...design, params: { ...design.params, doorCount: 2 } } as typeof design, 'melamine-white-18')
}

describe('cabinetParts', () => {
  it('puts doors and handles in the fronts and everything else in the body', () => {
    const build = baseCabinet()
    const { body, fronts } = cabinetParts(new GeneratedGeometry(build).describe(), null, false, 38)
    expect(fronts).toHaveLength(4)
    expect(body).toHaveLength(build.panels.length - 2)
    expect(fronts.every((front) => front.motion === null)).toBe(true)
  })

  it('opens each door outwards around its own hinge side, the handle with it', () => {
    const { body, fronts } = cabinetParts(new GeneratedGeometry(baseCabinet()).describe(), null, true, 38)
    const [left, right, leftHandle, rightHandle] = fronts
    expect(body.every((panel) => panel.motion === null)).toBe(true)
    expect(leftHandle.motion).toEqual(left.motion)
    expect(rightHandle.motion).toEqual(right.motion)
    for (const [door, side] of [
      [left, -1],
      [right, 1]
    ] as const) {
      const { center, size } = door.box
      const free = movedPoint({ ...center, x: center.x - (side * size.x) / 2 }, door.motion)
      expect(free.z).toBeGreaterThan(center.z + size.x * 0.9)
    }
  })

  it('pulls every drawer out as a whole, the lower the further', () => {
    const build = generateCabinet(createDefaultDesign('drawer-cabinet'), 'melamine-white-18')
    const { fronts } = cabinetParts(new GeneratedGeometry(build).describe(), null, true, 38)
    const drawerPanels = build.panels.filter((panel) => panel.role.startsWith('drawer'))
    const handles = build.panels.filter((panel) => panel.role === 'drawer-front').length
    expect(fronts).toHaveLength(drawerPanels.length + handles)
    const pulls = [...fronts]
      .sort((a, b) => b.box.center.y - a.box.center.y)
      .map(({ motion }) => (motion?.kind === 'slide' ? motion.distanceMm : 0))
    expect(pulls[0]).toBe(140)
    expect(pulls).toEqual([...pulls].sort((a, b) => a - b))
  })

  it('draws the stand and the spout of a tap as the two boxes they are', () => {
    const { appliances = [] } = generateCabinet(createDefaultDesign('sink-cabinet'), 'melamine-white-18')
    expect(appliances.map(({ kind }) => kind)).toEqual(['sink', 'tap', 'tap'])
    const [, stand, spout] = appliances
    expect(applianceParts(stand).map(({ box }) => box)).toEqual([stand.box])
    expect(applianceParts(spout).map(({ box }) => box)).toEqual([spout.box])
  })

  it('lifts what stands on the worktop by the slab and leaves the rest', () => {
    const build: CabinetBuild = {
      ...baseCabinet(),
      panels: [],
      appliances: [
        { kind: 'hob', on: 'worktop', box: { center: { x: 300, y: 723, z: 300 }, size: { x: 560, y: 6, z: 500 } } },
        { kind: 'dishwasher', on: 'carcass', box: { center: { x: 300, y: 360, z: 280 }, size: { x: 600, y: 720, z: 560 } } }
      ]
    }
    const [hob, dishwasher] = cabinetParts(new GeneratedGeometry(build).describe(), null, false, 40).body
    expect(hob.box.center.y).toBe(763)
    expect(dishwasher.box.center.y - dishwasher.box.size.y / 2).toBe(0)
  })
})

describe('drawerPullMm', () => {
  it.each([
    [0, 500, 140],
    [2, 500, 360],
    [5, 500, 440],
    [0, 150, 90],
    [0, 40, 0]
  ])('rank %d of a %d deep box comes out %d', (rank, depth, expected) => {
    expect(drawerPullMm(rank, depth)).toBe(expected)
  })
})

describe('finish and grain', () => {
  it('draws the oak worktop as wood by its id, an unknown board in the fallback colour', () => {
    expect(finishOf(null, 'worktop-oak-40', '#123456')).toMatchObject({ color: '#123456', wood: true })
    expect(finishOf(null, 'melamine-white-18', '#123456')).toMatchObject({ wood: false })
  })

  it.each(CABINET_KINDS)('draws every panel of a %s along the grain the core gives it', (kind) => {
    const build = generateCabinet(createDefaultDesign(kind), 'melamine-oak-18')
    const { body, fronts } = cabinetParts(new GeneratedGeometry(build).describe(), null, false, 38)
    for (const panel of build.panels) {
      const drawn = [...body, ...fronts].find((candidate) => sameBox(candidate.box, panel.box))
      expect(drawn?.grain, panel.id).toBe(panelGrainAxis(panel))
    }
  })
})

describe('partGeometry', () => {
  it('turns a point around the hinge by 100 degrees', () => {
    const angleRad = (100 * Math.PI) / 180
    const left = movedPoint(
      { x: 400, y: 10, z: 560 },
      { kind: 'turn', pivotX: 0, pivotZ: 560, angleRad: -angleRad }
    )
    expect(left.x).toBeCloseTo(-69.46, 2)
    expect(left.y).toBe(10)
    expect(left.z).toBeCloseTo(953.92, 2)
    const right = movedPoint(
      { x: 0, y: 10, z: 560 },
      { kind: 'turn', pivotX: 400, pivotZ: 560, angleRad }
    )
    expect(right.x).toBeCloseTo(469.46, 2)
    expect(right.z).toBeCloseTo(953.92, 2)
  })

  it('makes one box of 24 corners and 12 triangles per part, in metres from the origin', () => {
    const geometry = solidGeometry([part(), part({ kind: 'slide', distanceMm: 100 })], ORIGIN)
    expect(geometry.getAttribute('position').count).toBe(48)
    expect(geometry.getIndex()?.count).toBe(72)
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox!
    expect(min.toArray().map((value) => Math.round(value * 1000))).toEqual([0, 10, 560])
    expect(max.toArray().map((value) => Math.round(value * 1000))).toEqual([400, 710, 678])
  })

  it('winds every triangle towards its normal', () => {
    const geometry = solidGeometry([part()], ORIGIN)
    const positions = geometry.getAttribute('position').array
    const normals = geometry.getAttribute('normal').array
    const index = geometry.getIndex()!.array
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => Array.from(positions.slice(index[i + k] * 3, index[i + k] * 3 + 3)))
      const u = b.map((value, k) => value - a[k])
      const v = c.map((value, k) => value - a[k])
      const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      const dot = cross.reduce((sum, value, k) => sum + value * normals[index[i] * 3 + k], 0)
      expect(dot).toBeGreaterThan(0)
    }
  })

  it('draws the twelve edges of outlined parts only', () => {
    expect(lineGeometry([part(), part(null, false)], ORIGIN).getAttribute('position').count).toBe(24)
  })
})
