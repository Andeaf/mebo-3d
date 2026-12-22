import { describe, expect, it } from 'vitest'
import { cutToTenth, type CabinetBuild } from '@core/catalog/parts'
import { drawerNumberOfPart } from '@core/catalog/drawer'
import { divide, setContent, setDoors, setHinge } from '@core/compartment/edit'
import { generateCompartmentPiece } from '@core/compartment/generate'
import { compartmentAt } from '@core/compartment/layout'
import { leavesOf, type CompartmentPieceSpec } from '@core/compartment/spec'
import { createStarterSpec } from '@core/compartment/starters'
import { buildCuttingList } from '@core/cuttingList'
import { describeFronts } from '@core/geometry/fronts'
import { panelGrainAxis } from '@core/panel'
import {
  countRows,
  fill,
  rangeOf,
  toCents,
  totalOf,
  tvBench,
  wardrobe,
  FRONT,
  type Range
} from './compartmentFixtures'

const built = (spec: CompartmentPieceSpec): CabinetBuild => generateCompartmentPiece(spec, FRONT)

type Place = readonly [x: Range | null, y: Range | null, z: Range | null]

function expectPlaces(build: CabinetBuild, role: string, places: readonly Place[]): void {
  const panels = build.panels.filter((panel) => panel.role === role)
  expect(panels, role).toHaveLength(places.length)
  panels.forEach((panel, index) => {
    ;(['x', 'y', 'z'] as const).forEach((axis, at) => {
      const range = places[index][at]
      if (range !== null) {
        const [from, to] = rangeOf(panel, axis)
        expect(from, `${panel.id} ${axis} from`).toBeCloseTo(range[0], 6)
        expect(to, `${panel.id} ${axis} to`).toBeCloseTo(range[1], 6)
      }
    })
  })
}

function usage(build: CabinetBuild): Readonly<Record<string, number>> {
  const list = buildCuttingList(build)
  return Object.fromEntries([
    ...list.boards.map((board) => [board.materialId, board.areaM2] as const),
    ...list.edgeBands.map((band) => [band.materialId, band.lengthM] as const),
    ...list.hardware.map((item) => [item.materialId, item.quantity] as const)
  ])
}

describe('rounding down to a tenth', () => {
  it.each([
    [599.5, 599.5],
    [576, 576],
    [616.6666666666667, 616.6],
    [640.6666666666666, 640.6],
    [0.1 + 0.2, 0.3],
    [1.1 * 3, 3.3],
    [575.9999999999999, 576],
    [458.39999999999998, 458.4],
    [599.59, 599.5]
  ])('%d becomes %d', (exact, cut) => expect(cutToTenth(exact)).toBe(cut))

  it('keeps every tenth a tenth', () => {
    for (let tenths = 1; tenths <= 40000; tenths += 1) {
      expect(cutToTenth(tenths / 10)).toBe(tenths / 10)
    }
  })
})

describe('the TV bench of 2400, panel by panel', () => {
  const build = built(tvBench())

  it('cuts exactly the panels of table 3.1', () => {
    expect(build.panels).toHaveLength(25)
    expect(countRows(build.panels)).toEqual({
      'side-left 400 x 400 x 18 1 L': 1,
      'side-right 400 x 400 x 18 1 L': 1,
      'bottom 2364 x 400 x 18 1 L': 1,
      'top 2364 x 400 x 18 1 L': 1,
      'back 380 x 2380 x 3 -': 1,
      'divider 364 x 396 x 18 1 L': 2,
      'drawer-front 799.5 x 396 x 18 all': 2,
      'drawer-front 791 x 396 x 18 all': 1,
      'drawer-box-side 350 x 180 x 18 1 L': 6,
      'drawer-box-front 714 x 180 x 18 1 L': 3,
      'drawer-box-back 714 x 180 x 18 1 L': 3,
      'drawer-box-bottom 726 x 326 x 3 -': 3
    })
  })

  it('puts them where the table says', () => {
    expectPlaces(build, 'side-left', [[[0, 18], [0, 400], [0, 400]]])
    expectPlaces(build, 'side-right', [[[2382, 2400], [0, 400], [0, 400]]])
    expectPlaces(build, 'bottom', [[[18, 2382], [0, 18], [0, 400]]])
    expectPlaces(build, 'top', [[[18, 2382], [382, 400], [0, 400]]])
    expectPlaces(build, 'back', [[[10, 2390], [10, 390], [1, 4]]])
    expectPlaces(build, 'divider', [
      [[794, 812], [18, 382], [4, 400]],
      [[1588, 1606], [18, 382], [4, 400]]
    ])
    expectPlaces(build, 'drawer-front', [
      [[2, 801.5], [2, 398], [400, 418]],
      [[804.5, 1595.5], [2, 398], [400, 418]],
      [[1598.5, 2398], [2, 398], [400, 418]]
    ])
    expectPlaces(build, 'drawer-box-side', [
      [[31, 49], [22, 202], [50, 400]],
      [[763, 781], [22, 202], [50, 400]],
      [[825, 843], [22, 202], [50, 400]],
      [[1557, 1575], [22, 202], [50, 400]],
      [[1619, 1637], [22, 202], [50, 400]],
      [[2351, 2369], [22, 202], [50, 400]]
    ])
    expectPlaces(build, 'drawer-box-front', [31, 825, 1619].map((x) => [[x + 18, x + 732], [22, 202], [382, 400]]))
    expectPlaces(build, 'drawer-box-back', [31, 825, 1619].map((x) => [[x + 18, x + 732], [22, 202], [50, 68]]))
    expectPlaces(build, 'drawer-box-bottom', [31, 825, 1619].map((x) => [[x + 12, x + 738], [22, 25], [62, 388]]))
    expect(build.boundingSizeMm).toEqual({ x: 2400, y: 400, z: 418 })
  })

  it('adds up to the quantities and € 143.14', () => {
    const used = usage(build)
    expect(used['melamine-white-18']).toBeCloseTo(4.595, 3)
    expect(used['hdf-back-3']).toBeCloseTo(1.6144, 4)
    expect(used['abs-edge']).toBeCloseTo(19.796, 6)
    expect(build.hardware).toEqual([
      { materialId: 'drawer-slide-pair', quantity: 3 },
      { materialId: 'handle-standard', quantity: 3 },
      { materialId: 'hanging-bracket', quantity: 4 }
    ])
    expect(toCents(totalOf(build))).toBe(143.14)
  })

  it('reads its fronts 396 long with upright grain, everything else equal', () => {
    const upright = built(tvBench('vertical'))
    expect(countRows(upright.panels)).toMatchObject({
      'drawer-front 396 x 799.5 x 18 all': 2,
      'drawer-front 396 x 791 x 18 all': 1
    })
    expect(upright.panels.map((panel) => panel.box)).toEqual(build.panels.map((panel) => panel.box))
    expect(upright.hardware).toEqual(build.hardware)
    expect(toCents(totalOf(upright))).toBe(143.14)
  })
})

describe('the wardrobe of 1800, panel by panel', () => {
  const build = built(wardrobe())

  it('cuts exactly the panels of table 3.2', () => {
    expect(build.panels).toHaveLength(38)
    expect(countRows(build.panels)).toEqual({
      'side-left 2400 x 600 x 18 1 L': 1,
      'side-right 2400 x 600 x 18 1 L': 1,
      'bottom 1764 x 600 x 18 1 L': 1,
      'top 1764 x 600 x 18 1 L': 1,
      'back 2380 x 1780 x 3 -': 1,
      'divider 2364 x 596 x 18 1 L': 2,
      'shelf 574 x 574 x 18 1 L': 4,
      'door 2396 x 599.5 x 18 all': 2,
      'door 2396 x 591 x 18 all': 1,
      'drawer-front 180 x 570 x 18 all': 4,
      'drawer-box-side 500 x 130 x 18 1 L': 8,
      'drawer-box-front 514 x 130 x 18 1 L': 4,
      'drawer-box-back 514 x 130 x 18 1 L': 4,
      'drawer-box-bottom 526 x 476 x 3 -': 4
    })
  })

  it('puts them where the table says', () => {
    expectPlaces(build, 'side-right', [[[1782, 1800], [0, 2400], [0, 600]]])
    expectPlaces(build, 'top', [[[18, 1782], [2382, 2400], [0, 600]]])
    expectPlaces(build, 'back', [[[10, 1790], [10, 2390], [1, 4]]])
    expectPlaces(build, 'divider', [
      [[594, 612], [18, 2382], [4, 600]],
      [[1188, 1206], [18, 2382], [4, 600]]
    ])
    expectPlaces(
      build,
      'shelf',
      [476.4, 952.8, 1429.2, 1905.6].map((y) => [[19, 593], [y, y + 18], [6, 580]])
    )
    expectPlaces(build, 'door', [
      [[2, 601.5], [2, 2398], [600, 618]],
      [[604.5, 1195.5], [2, 2398], [600, 618]],
      [[1198.5, 1798], [2, 2398], [600, 618]]
    ])
    const bottoms = [21, 204, 387, 570]
    expectPlaces(build, 'drawer-front', bottoms.map((y) => [[1209, 1779], [y, y + 180], [562, 580]]))
    expectPlaces(
      build,
      'drawer-box-side',
      bottoms.flatMap((y): Place[] => [
        [[1219, 1237], [y + 20, y + 150], [62, 562]],
        [[1751, 1769], [y + 20, y + 150], [62, 562]]
      ])
    )
    expectPlaces(build, 'drawer-box-front', bottoms.map((y) => [[1237, 1751], [y + 20, y + 150], [544, 562]]))
    expectPlaces(build, 'drawer-box-back', bottoms.map((y) => [[1237, 1751], [y + 20, y + 150], [62, 80]]))
    expectPlaces(build, 'drawer-box-bottom', bottoms.map((y) => [[1231, 1757], [y + 20, y + 23], [74, 550]]))
  })

  it('adds up to the quantities and € 397.53', () => {
    const used = usage(build)
    expect(used['melamine-white-18']).toBeCloseTo(14.8864, 4)
    expect(used['hdf-back-3']).toBeCloseTo(5.2379, 4)
    expect(used['abs-edge']).toBeCloseTo(47.42, 6)
    expect(used['wardrobe-rail']).toBeCloseTo(0.572, 9)
    expect(build.hardware).toEqual([
      { materialId: 'hinge-standard', quantity: 15 },
      { materialId: 'handle-standard', quantity: 3 },
      { materialId: 'wardrobe-rail', quantity: 1, lengthMm: 572 },
      { materialId: 'rail-support-pair', quantity: 1 },
      { materialId: 'drawer-slide-pair', quantity: 4 }
    ])
    expect(toCents(totalOf(build))).toBe(397.53)
  })

  it('hinges the last door on the right and leaves the inner drawers without a handle', () => {
    const fronts = describeFronts(build)
    expect(fronts.filter((front) => front.motion !== 'slide').map((front) => front.motion)).toEqual([
      'hinge-left',
      'hinge-left',
      'hinge-right'
    ])
    expect(fronts.filter((front) => front.motion === 'slide').map((front) => front.handle)).toEqual([
      null,
      null,
      null,
      null
    ])
    const turned = built(setHinge(wardrobe(), ['c-3'], 'right'))
    expect(turned.panels.find((panel) => panel.id === 'c-3-door-1-1')?.hinge).toBe('right')
  })

  it('hangs the rail 60 below the top, halfway the depth', () => {
    expect(build.rails).toEqual([
      { center: { x: 900, y: 2322, z: 300 }, size: { x: 572, y: 25, z: 25 } }
    ])
  })
})

describe('sizes that do not come out even', () => {
  const build = built(wardrobe(2000))

  it('are cut 0.1 mm down, once', () => {
    expect(countRows(build.panels)).toMatchObject({
      'shelf 640.6 x 574 x 18 1 L': 4,
      'drawer-box-front 580.6 x 130 x 18 1 L': 4,
      'drawer-box-bottom 592.6 x 476 x 3 -': 4,
      'drawer-front 180 x 636.6 x 18 all': 4,
      'door 2396 x 331.5 x 18 all': 4,
      'door 2396 x 327.3 x 18 all': 2
    })
    expect(build.hardware).toContainEqual({ materialId: 'wardrobe-rail', quantity: 1, lengthMm: 638.6 })
  })

  it('draws every panel at the size it is cut', () => {
    for (const panel of build.panels) {
      expect(panel.box.size[panelGrainAxis(panel)], panel.id).toBe(panel.lengthMm)
      const sizes = Object.values(panel.box.size).sort((a, b) => a - b)
      expect(sizes, panel.id).toEqual([panel.lengthMm, panel.widthMm, panel.thicknessMm].sort((a, b) => a - b))
    }
  })
})

describe('panel ids', () => {
  it('are unique, and an edit elsewhere does not change them', () => {
    const before = built(wardrobe()).panels.map((panel) => panel.id)
    expect(new Set(before).size).toBe(before.length)
    const spec = wardrobe()
    const other = built(setContent(spec, ['c-2'], () => ({ type: 'empty' }))).panels.map((panel) => panel.id)
    expect(other).toEqual(before.filter((id) => !id.startsWith('c-2-shelf')))
  })

  it('number the drawers of every compartment apart', () => {
    const numbers = built(tvBench()).panels.flatMap((panel) =>
      panel.role === 'drawer-front' ? [drawerNumberOfPart(panel.id)] : []
    )
    expect(numbers).toEqual([21, 31, 41])
  })
})

describe('rows, fixed shelves and drawers without a door', () => {
  const rows = divide(createStarterSpec('empty'), ['c-1'], 2, 'rows').spec

  it('puts a fixed shelf between two rows and never lets it pass the back', () => {
    const build = built(rows)
    expect(countRows(build.panels)).toMatchObject({ 'fixed-shelf 1164 x 596 x 18 1 L': 1 })
    expectPlaces(build, 'fixed-shelf', [[[18, 1182], [1041, 1059], [4, 600]]])
  })

  it('gives drawers a handle and an overlay front as soon as the door is gone', () => {
    const behind = fill(setDoors(createStarterSpec('empty'), ['c-1'], 2), 'c-1', 'drawers')
    expect(built(behind).hardware).toContainEqual({ materialId: 'handle-standard', quantity: 2 })
    const open = built(setDoors(behind, ['c-1'], 0))
    expect(open.panels.filter((panel) => panel.noHandle === true)).toEqual([])
    expect(open.hardware).toEqual([
      { materialId: 'drawer-slide-pair', quantity: 4 },
      { materialId: 'handle-standard', quantity: 4 }
    ])
  })
})

describe('compartmentAt', () => {
  const spec = wardrobe()

  it('gives the compartment under a point', () => {
    expect(leavesOf(spec.root).map((leaf) => leaf.id)).toEqual(['c-2', 'c-3', 'c-4'])
    expect(compartmentAt(spec, { x: 300, y: 1200 })).toBe('c-2')
    expect(compartmentAt(spec, { x: 900, y: 1200 })).toBe('c-3')
    expect(compartmentAt(spec, { x: 1500, y: 1200 })).toBe('c-4')
  })

  it('gives the nearest one on a divider, on the carcass and just outside', () => {
    expect(compartmentAt(spec, { x: 600, y: 1200 })).toBe('c-2')
    expect(compartmentAt(spec, { x: 610, y: 1200 })).toBe('c-3')
    expect(compartmentAt(spec, { x: 0, y: 0 })).toBe('c-2')
    expect(compartmentAt(spec, { x: 1801, y: 2401 })).toBe('c-4')
  })
})
