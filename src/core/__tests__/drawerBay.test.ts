import { describe, expect, it } from 'vitest'
import {
  createDefaultCustomPieceSpec,
  generateCustomPiece,
  type CustomPanelSpec,
  type CustomPieceSpec
} from '@core/customPiece'
import { totalOf } from './compartmentFixtures'
import { drawer } from './drawerFixtures'

function upright(id: string, x: number, spec: CustomPieceSpec, over: Partial<CustomPanelSpec> = {}): CustomPanelSpec {
  return {
    id,
    role: 'divider',
    materialId: 'melamine-white-18',
    lengthMm: spec.heightMm,
    widthMm: spec.depthMm,
    thicknessMm: 18,
    edgeBanding: null,
    grain: 'length',
    hinge: null,
    hardware: [],
    orientation: 'yz',
    originMm: { x, y: 0, z: 0 },
    ...over
  }
}

function piece(depthMm: number): CustomPieceSpec {
  return { ...createDefaultCustomPieceSpec(''), widthMm: 2400, heightMm: 400, depthMm }
}

function withDrawer(
  base: CustomPieceSpec,
  x: number,
  widthMm: number,
  heightMm: number,
  uprights: readonly (readonly [number, Partial<CustomPanelSpec>?])[]
): CustomPieceSpec {
  return {
    ...base,
    panels: uprights.map(([at, over], index) => upright(`panel-${index + 1}`, at, base, over)),
    drawers: [drawer({ originMm: { x, y: 2 }, widthMm, heightMm })]
  }
}

function box(spec: CustomPieceSpec): { readonly from: number; readonly to: number; readonly width: number } {
  const sides = generateCustomPiece(spec).panels.filter((panel) => panel.role === 'drawer-box-side')
  const from = sides[0].box.center.x - 9
  const to = sides[1].box.center.x + 9
  return { from, to, width: to - from }
}

const without = (spec: CustomPieceSpec): CustomPieceSpec => ({ ...spec, panels: [] })
const drawerPrice = (spec: CustomPieceSpec): number => {
  const build = generateCustomPiece(spec)
  return totalOf({ ...build, panels: build.panels.filter((panel) => panel.role.startsWith('drawer')) })
}

describe('the box of a loose drawer follows the real space', () => {
  it.each([
    ['between two dividers', 804.5, 791, 396, 400, [794, 1588], 733, 750, 0.15],
    ['a side and a divider', 2, 799.5, 396, 400, [0, 794], 741.5, 750, 0.08],
    ['between two dividers, 600 deep', 604.5, 591, 200, 600, [594, 1188], 533, 550, 0.16],
    ['between two sides', 2, 596, 396, 400, [0, 582], 538, 538, 0]
  ])('%s', (_name, x, widthMm, heightMm, depthMm, at, today, after, dearer) => {
    const spec = withDrawer(piece(depthMm), x, widthMm, heightMm, at.map((edge) => [edge] as const))
    expect(box(without(spec)).width).toBeCloseTo(today, 9)
    expect(box(spec).width).toBeCloseTo(after, 9)
    expect(box(spec).from).toBeCloseTo(at[0] + 18 + 13, 9)
    expect(drawerPrice(spec) - drawerPrice(without(spec))).toBeCloseTo(dearer, 2)
  })

  it('gets narrower beside a thicker board', () => {
    const spec = withDrawer(piece(400), 2, 596, 396, [[0, { thicknessMm: 25 }], [582]])
    expect(box(spec)).toEqual({ from: 38, to: 569, width: 531 })
  })

  it('ignores an upright out of reach, above the box or behind it', () => {
    const today = { from: 31, to: 569, width: 538 }
    const at = (x: number, over: Partial<CustomPanelSpec> = {}): CustomPieceSpec =>
      withDrawer(piece(400), 2, 596, 200, [[x, over]])
    expect(box(at(9))).toEqual({ from: 40, to: 569, width: 529 })
    expect(box(at(10))).toEqual(today)
    expect(box(at(5, { lengthMm: 100, originMm: { x: 5, y: 300, z: 0 } }))).toEqual(today)
    expect(box(at(5, { widthMm: 40 }))).toEqual(today)
    expect(box(at(5, { orientation: 'xy', role: 'back', lengthMm: 300, widthMm: 18 }))).toEqual(today)
  })

  it('takes the innermost of two uprights on one side', () => {
    const spec = withDrawer(piece(400), 2, 596, 396, [[0], [5], [582]])
    expect(box(spec).from).toBe(36)
  })
})
