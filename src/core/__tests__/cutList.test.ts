import { describe, expect, it } from 'vitest'
import { createDefaultDrawerCabinetParams } from '@core/catalog/drawerCabinet'
import { CABINET_KINDS, createDefaultDesign } from '@core/catalog/registry'
import { convertToLoosePanels } from '@core/compartment/convert'
import type { CompartmentPieceSpec } from '@core/compartment/spec'
import { buildCutList, type CutList, type CutRow } from '@core/cutList/cutList'
import { cellText, cutListTables, type CutListView } from '@core/cutList/tables'
import { CUSTOM_PIECE_KIND } from '@core/customPiece'
import { compartmentPieceOf, generateCabinet, type CabinetDesign } from '@core/design'
import type { PriceDatabase } from '@core/materials'
import type { SceneDesign } from '@core/scene'
import { quoteForScene } from '@core/scenePricing'
import { tvBench, wardrobe } from './compartmentFixtures'
import { LABELS, sceneInARow, SHIPPED } from './cutListFixtures'
import { floatingTvUnit } from './drawerFixtures'

const catalogue: CabinetDesign[] = CABINET_KINDS.map((kind) => createDefaultDesign(kind))
const loosePiece: CabinetDesign = { kind: CUSTOM_PIECE_KIND, spec: floatingTvUnit() }

function converted(spec: CompartmentPieceSpec): CabinetDesign {
  const result = convertToLoosePanels(spec, 'front-oak-18')
  if (!result.ok) {
    throw new Error(`not converted: ${result.problem.code}`)
  }
  return { kind: CUSTOM_PIECE_KIND, spec: result.spec }
}

const pieces: CabinetDesign[] = [
  compartmentPieceOf(tvBench()),
  compartmentPieceOf(wardrobe()),
  compartmentPieceOf({ ...wardrobe(2000), onPlinth: true }),
  converted(wardrobe(2000)),
  converted(tvBench())
]

function everything(): SceneDesign {
  const scene = sceneInARow([
    ...catalogue,
    loosePiece,
    ...pieces,
    createDefaultDesign('drawer-cabinet'),
    createDefaultDesign('base-cabinet')
  ])
  return {
    ...scene,
    cabinets: scene.cabinets.map((placed, index) =>
      index === 0 ? { ...placed, frontMaterialId: 'front-blue-18' } : placed
    )
  }
}

const sumBy = <T>(rows: readonly T[], keyOf: (row: T) => string, amount: (row: T) => number) => {
  const totals: Record<string, number> = {}
  for (const row of rows) {
    totals[keyOf(row)] = (totals[keyOf(row)] ?? 0) + amount(row)
  }
  return totals
}

const area = (row: CutRow): number => (row.quantity * row.lengthMm * row.widthMm) / 1_000_000

const bandMetres = (row: CutRow): number =>
  row.band === null
    ? 0
    : (row.quantity * (row.band.alongLength * row.lengthMm + row.band.alongWidth * row.widthMm)) / 1000

function expectSameAmounts(actual: Record<string, number>, expected: Record<string, number>): void {
  expect(Object.keys(actual).sort()).toEqual(Object.keys(expected).sort())
  for (const [materialId, amount] of Object.entries(expected)) {
    expect(actual[materialId], materialId).toBeCloseTo(amount, 9)
  }
}

function expectSameAsPrice(scene: SceneDesign, db: PriceDatabase = SHIPPED): CutList {
  const quote = quoteForScene(scene, db)
  const list = buildCutList(scene, db)
  expect(quote.missingMaterialIds).toEqual([])
  const priced = (category: string) =>
    sumBy(
      quote.materialTotals.filter((line) => line.category === category),
      (line) => line.materialId,
      (line) => line.quantity
    )
  for (const rows of [list.perCabinet, list.combined]) {
    const panels = rows.filter((row) => row.part !== 'plinth')
    const plinths = rows.filter((row) => row.part === 'plinth')
    expectSameAmounts(sumBy(panels, (row) => row.materialId, area), priced('board'))
    expectSameAmounts(
      sumBy(plinths, (row) => row.materialId, area),
      sumBy(quote.plinths, (line) => line.materialId, (line) => line.quantity)
    )
    expectSameAmounts(
      sumBy(
        rows.filter((row) => row.band !== null),
        (row) => row.band?.materialId ?? '',
        bandMetres
      ),
      priced('edgeband')
    )
  }
  const isBand = new Set(Object.keys(priced('edgeband')))
  expectSameAmounts(
    sumBy(list.hardware.filter((row) => isBand.has(row.materialId)), (row) => row.materialId, (row) => row.quantity),
    priced('edgeband')
  )
  expectSameAmounts(
    sumBy(
      list.hardware.filter((row) => !isBand.has(row.materialId)),
      (row) => row.materialId,
      (row) => (row.cutLengthMm === null ? row.quantity : (row.quantity * row.cutLengthMm) / 1000)
    ),
    priced('hardware')
  )
  expect(list.worktops.map((slab) => [slab.materialId, slab.lengthMm, slab.depthMm])).toEqual(
    quote.worktops.map((line) => [line.materialId, line.lengthMm, line.depthMm])
  )
  return list
}

describe('the cutting list and the price', () => {
  it('have the same areas, metres and numbers for every kind, every sort of piece and plinths', () => {
    const list = expectSameAsPrice(everything())
    expect(new Set(list.perCabinet.map((row) => row.materialId))).toEqual(
      new Set(['melamine-white-18', 'hdf-back-3', 'front-oak-18', 'front-blue-18', 'plinth-dark-18'])
    )
    expect(list.worktops.length).toBeGreaterThan(0)
    expect(list.perCabinet.filter((row) => row.part === 'plinth').length).toBeGreaterThan(1)
  })

  it('keep carcass and plinth apart when both use the same board', () => {
    expectSameAsPrice({
      ...everything(),
      plinth: { heightMm: 80, materialId: 'melamine-white-18' },
      frontMaterialId: 'melamine-white-18'
    })
  })

  it('count every panel once', () => {
    const scene = everything()
    const panels = scene.cabinets.flatMap((placed) => generateCabinet(placed.design, 'mdf-18').panels)
    const list = buildCutList(scene, SHIPPED)
    for (const rows of [list.perCabinet, list.combined]) {
      const count = rows.filter((row) => row.part !== 'plinth').reduce((sum, row) => sum + row.quantity, 0)
      expect(count).toBe(panels.length)
    }
  })

  it('show sizes that stay within a tenth of a millimetre', () => {
    const list = buildCutList(everything(), SHIPPED)
    const [parts] = cutListTables(list, 'per-cabinet', LABELS)
    parts.rows.forEach((cells, index) => {
      expect(Math.abs(Number(cells[3]) - list.perCabinet[index].lengthMm)).toBeLessThanOrEqual(0.05)
      expect(Math.abs(Number(cells[4]) - list.perCabinet[index].widthMm)).toBeLessThanOrEqual(0.05)
    })
  })
})

describe('the rows', () => {
  const shown = (scene: SceneDesign, view: CutListView = 'per-cabinet', table = 0): string[] =>
    cutListTables(buildCutList(scene, SHIPPED), view, LABELS)[table].rows.map((row) => row.map(cellText).join(' | '))

  const base = createDefaultDesign('base-cabinet')

  it('list a base cabinet by hand', () => {
    expect(shown(sceneInARow([base]))).toMatchInlineSnapshot(`
      [
        "#1 base-cabinet | side | 2 | 720 | 560 | 18 | Melamine wit 18 mm | 1×L",
        "#1 base-cabinet | bottom | 1 | 564 | 560 | 18 | Melamine wit 18 mm | 1×L",
        "#1 base-cabinet | stretcher | 1 | 564 | 96 | 18 | Melamine wit 18 mm | 1×L",
        "#1 base-cabinet | stretcher | 1 | 564 | 96 | 18 | Melamine wit 18 mm | ",
        "#1 base-cabinet | back | 1 | 700 | 580 | 3 | HDF achterwand 3 mm | ",
        "#1 base-cabinet | shelf | 1 | 562 | 534 | 18 | Melamine wit 18 mm | 1×L",
        "#1 base-cabinet | door | 2 | 716 | 296,5 | 18 | Front eiken 18 mm | 2×L + 2×B",
        "#1 base-cabinet | plinth | 1 | 600 | 100 | 18 | Plint donker 18 mm | ",
        "#1 base-cabinet | plinth | 2 | 492 | 100 | 18 | Plint donker 18 mm | ",
      ]
    `)
  })

  it('group equal parts of all cabinets with every number', () => {
    const combined = shown(sceneInARow([base, createDefaultDesign('wall-cabinet'), base]), 'combined')
    expect(combined.filter((row) => row.includes('| side |'))).toEqual([
      '#1, #3 | side | 4 | 720 | 560 | 18 | Melamine wit 18 mm | 1×L',
      '#2 | side | 2 | 720 | 320 | 18 | Melamine wit 18 mm | 1×L'
    ])
    expect(combined.filter((row) => row.includes('| back |'))).toEqual([
      '#1, #2, #3 | back | 3 | 700 | 580 | 3 | HDF achterwand 3 mm | '
    ])
  })

  it('keep parts apart that differ in material or bands', () => {
    const list = buildCutList(sceneInARow([base]), SHIPPED)
    const stretchers = list.perCabinet.filter((row) => row.part === 'stretcher')
    expect(stretchers.map((row) => [row.quantity, row.band?.alongLength ?? 0])).toEqual([
      [1, 1],
      [1, 0]
    ])
  })

  it('show a third of a millimetre with one decimal and a comma', () => {
    const scene = sceneInARow([
      { kind: 'drawer-cabinet', params: { ...createDefaultDrawerCabinetParams(), heightMm: 720, drawerCount: 3 } }
    ])
    expect(shown(scene).find((row) => row.includes('drawer-front'))).toContain(' | 3 | 236,7 | 596 | 18 | ')
  })

  it('name a piece by its own name and a catalogue cabinet by its kind', () => {
    const rows = shown(sceneInARow([base, loosePiece]))
    expect(rows.some((row) => row.startsWith('#1 base-cabinet | '))).toBe(true)
    expect(rows.some((row) => row.startsWith('#2 Zwevend TV-meubel | '))).toBe(true)
  })

  it('name the band only when the project uses more than one', () => {
    const black = { ...SHIPPED.materials.find((material) => material.id === 'abs-edge')!, id: 'abs-black', name: 'ABS zwart' }
    const db = { materials: [...SHIPPED.materials, black] }
    const spec = floatingTvUnit()
    const [side] = spec.panels
    const scene = sceneInARow([
      {
        kind: CUSTOM_PIECE_KIND,
        spec: {
          ...spec,
          panels: spec.panels.map((panel) =>
            panel === side ? { ...panel, edgeBanding: { materialId: 'abs-black', edges: ['length-1', 'width-2'] } } : panel
          )
        }
      }
    ])
    const list = expectSameAsPrice(scene, db)
    const [parts] = cutListTables(list, 'per-cabinet', LABELS)
    const bands = parts.rows.map((row) => row[7])
    expect(bands).toContain('1×L + 1×B (ABS zwart)')
    expect(bands).toContain('1×L (ABS kantenband)')
    expect(shown(sceneInARow([loosePiece])).some((row) => row.endsWith('| 1×L'))).toBe(true)
  })

  it('leave out the remark about the example price', () => {
    const list = buildCutList(sceneInARow([base]), SHIPPED)
    expect(list.perCabinet.find((row) => row.part === 'door')?.materialName).toBe('Front eiken 18 mm')
  })

  it('show the id of a material that is no longer in the price list', () => {
    const scene = sceneInARow([base], { frontMaterialId: 'gone' })
    expect(buildCutList(scene, SHIPPED).perCabinet.find((row) => row.part === 'door')?.materialName).toBe('gone')
  })

  it('list the plinth of a run under all its cabinets', () => {
    const rows = shown(sceneInARow([base, base]))
    expect(rows.filter((row) => row.includes('| plinth |'))).toEqual([
      '#1, #2 | plinth | 1 | 1200 | 100 | 18 | Plint donker 18 mm | ',
      '#1 base-cabinet | plinth | 1 | 492 | 100 | 18 | Plint donker 18 mm | ',
      '#2 base-cabinet | plinth | 1 | 492 | 100 | 18 | Plint donker 18 mm | '
    ])
  })

  it('list worktops, hardware and metres of band apart', () => {
    const scene = sceneInARow([base, base])
    expect(shown(scene, 'per-cabinet', 1)).toEqual(['#1, #2 | 1200 | 590 | 38 | HPL werkblad 38 mm'])
    expect(shown(scene, 'per-cabinet', 2)).toMatchInlineSnapshot(`
      [
        "Scharnier 110° | 8 | st | ",
        "Greep RVS 128 mm | 4 | st | ",
        "ABS kantenband | 14,36 | m | ",
      ]
    `)
  })

  it('are empty for an empty room', () => {
    const list = buildCutList(sceneInARow([]), SHIPPED)
    expect(cutListTables(list, 'combined', LABELS)).toEqual([])
  })
})

describe('the two example pieces', () => {
  const rowsOf = (spec: CompartmentPieceSpec, table = 0): string[] => {
    const scene = sceneInARow([compartmentPieceOf(spec)], { frontMaterialId: 'melamine-white-18' })
    return cutListTables(buildCutList(scene, SHIPPED), 'per-cabinet', LABELS)[table].rows.map((row) =>
      row.slice(table === 0 ? 1 : 0).map(cellText).join(' | ')
    )
  }
  const white = (part: string, sizes: string, band = '1×L'): string => `${part} | ${sizes} | 18 | Melamine wit 18 mm | ${band}`
  const hdf = (part: string, sizes: string): string => `${part} | ${sizes} | 3 | HDF achterwand 3 mm | `
  const all = '2×L + 2×B'

  it('list the TV bench as in table 3.1', () => {
    expect(rowsOf(tvBench())).toEqual([
      white('side', '2 | 400 | 400'),
      white('bottom', '1 | 2364 | 400'),
      white('top', '1 | 2364 | 400'),
      hdf('back', '1 | 380 | 2380'),
      white('divider', '2 | 364 | 396'),
      white('drawer-front', '2 | 799,5 | 396', all),
      white('drawer-front', '1 | 791 | 396', all),
      white('drawer-box-side', '6 | 350 | 180'),
      white('drawer-box-front', '3 | 714 | 180'),
      white('drawer-box-back', '3 | 714 | 180'),
      hdf('drawer-box-bottom', '3 | 726 | 326')
    ])
    expect(rowsOf(tvBench(), 1)).toEqual([
      'Greep RVS 128 mm | 3 | st | ',
      'Ophangbeugel | 4 | st | ',
      'Ladegeleiders (paar) | 3 | st | ',
      'ABS kantenband | 19,8 | m | '
    ])
  })

  it('turn the fronts of the TV bench with the grain', () => {
    expect(rowsOf(tvBench('vertical')).filter((row) => row.startsWith('drawer-front'))).toEqual([
      white('drawer-front', '2 | 396 | 799,5', all),
      white('drawer-front', '1 | 396 | 791', all)
    ])
  })

  it('list the wardrobe as in table 3.2', () => {
    expect(rowsOf(wardrobe())).toEqual([
      white('side', '2 | 2400 | 600'),
      white('bottom', '1 | 1764 | 600'),
      white('top', '1 | 1764 | 600'),
      hdf('back', '1 | 2380 | 1780'),
      white('divider', '2 | 2364 | 596'),
      white('shelf', '4 | 574 | 574'),
      white('door', '2 | 2396 | 599,5', all),
      white('door', '1 | 2396 | 591', all),
      white('drawer-front', '4 | 180 | 570', all),
      white('drawer-box-side', '8 | 500 | 130'),
      white('drawer-box-front', '4 | 514 | 130'),
      white('drawer-box-back', '4 | 514 | 130'),
      hdf('drawer-box-bottom', '4 | 526 | 476')
    ])
    expect(rowsOf(wardrobe(), 1)).toEqual([
      'Scharnier 110° | 15 | st | ',
      'Greep RVS 128 mm | 3 | st | ',
      'Ladegeleiders (paar) | 4 | st | ',
      'Kledingroede | 1 | st | 572',
      'Roededragers, paar | 1 | st | ',
      'ABS kantenband | 47,42 | m | '
    ])
  })

  it.each([
    ['TV bench', tvBench()],
    ['wardrobe', wardrobe()],
    ['wardrobe of 2000', wardrobe(2000)]
  ])('list the %s the same after turning it into loose panels', (_name, spec) => {
    const listOf = (design: CabinetDesign): CutList => buildCutList(sceneInARow([design]), SHIPPED)
    const plain = (rows: readonly CutRow[]) => rows.map(({ cabinets: _cabinets, ...row }) => row)
    const before = listOf(compartmentPieceOf(spec))
    const after = listOf(converted(spec))
    expect(plain(after.perCabinet)).toEqual(plain(before.perCabinet))
    const hardwareOf = (list: CutList) => cutListTables(list, 'combined', LABELS).at(-1)?.rows
    expect(hardwareOf(after)).toEqual(hardwareOf(before))
  })

  it('keep rails of different lengths on rows of their own and add up equal ones', () => {
    const railsOf = (...specs: CompartmentPieceSpec[]) =>
      buildCutList(sceneInARow(specs.map(compartmentPieceOf)), SHIPPED)
        .hardware.filter((row) => row.materialId === 'wardrobe-rail')
        .map((row) => [row.quantity, row.cutLengthMm])
    expect(railsOf(wardrobe(), wardrobe())).toEqual([[2, 572]])
    const [longer] = railsOf(wardrobe(2100))
    expect(longer[1]).toBeGreaterThan(572)
    expect(railsOf(wardrobe(), wardrobe(2100))).toEqual([longer, [1, 572]])
    const loose = sceneInARow([converted(wardrobe()), converted(wardrobe(2100))])
    expect(buildCutList(loose, SHIPPED).hardware.filter((row) => row.cutLengthMm !== null)).toHaveLength(2)
  })
})
