import { describe, expect, it } from 'vitest'
import { createDefaultDrawerCabinetParams } from '@core/catalog/drawerCabinet'
import { createDefaultDesign } from '@core/catalog/registry'
import type { CabinetDesign } from '@core/design'
import type { Material, PriceDatabase, PriceUnit } from '@core/materials'
import { createDefaultRoom } from '@core/room'
import type { SceneDesign } from '@core/scene'
import { quoteForScene } from '@core/scenePricing'
import { createDefaultWorktopSettings } from '@core/worktop'

function material(
  id: string,
  category: Material['category'],
  priceUnit: PriceUnit,
  pricePerUnitEur: number
): Material {
  return { id, name: id, category, priceUnit, pricePerUnitEur }
}

const roundPrices = (plinthUnit: PriceUnit = 'm2'): PriceDatabase => ({
  materials: [
    material('melamine-white-18', 'board', 'm2', 10),
    material('front', 'board', 'm2', 20),
    material('hdf-back-3', 'board', 'm2', 5),
    material('abs-edge', 'edgeband', 'm', 1),
    material('hinge-standard', 'hardware', 'piece', 2),
    material('handle-standard', 'hardware', 'piece', 3),
    material('drawer-slide-pair', 'hardware', 'piece', 4),
    material('hanging-bracket', 'hardware', 'piece', 5),
    material('worktop-hpl-38', 'worktop', 'm2', 100),
    material('plinth', 'board', plinthUnit, 30)
  ]
})

const row: [CabinetDesign, number, number][] = [
  [createDefaultDesign('fridge-column'), -1700, -1220],
  [createDefaultDesign('sink-cabinet'), -1000, -1220],
  [createDefaultDesign('oven-hob-cabinet'), -300, -1220],
  [createDefaultDesign('dishwasher-space'), 300, -1220],
  [
    { kind: 'drawer-cabinet', params: { ...createDefaultDrawerCabinetParams(), drawerCount: 1 } },
    900,
    -1220
  ],
  [createDefaultDesign('base-cabinet'), 1500, -1220],
  [createDefaultDesign('wall-cabinet'), -1000, -1340]
]

const kitchen: SceneDesign = {
  room: createDefaultRoom(),
  worktop: createDefaultWorktopSettings(),
  frontMaterialId: 'front',
  plinth: { heightMm: 100, materialId: 'plinth' },
  cabinets: row.map(([design, positionX, positionZ], index) => ({
    id: `cab-${index + 1}`,
    design,
    positionX,
    positionZ,
    rotationDeg: 0,
    frontMaterialId: null, pieceId: null
  }))
}

describe('a full kitchen on a round-number price list', () => {
  const quote = quoteForScene(kitchen, roundPrices())

  it('prices every cabinet as worked out by hand', () => {
    const byHand = [
      32.97264 + 6.032 + 24.9128 + 13.648 + 7 * 2 + 3 * 3,
      13.80928 + 2.73 + 11.35576 + 7.418 + 4 * 2 + 2 * 3,
      15.44112 + 2.03 + 1.40656 + 4.56,
      8.53472 + 2.624 + 3,
      15.91248 + 3.25332 + 8.53472 + 7.196 + 4 + 3,
      15.30636 + 2.03 + 8.49176 + 7.18 + 4 * 2 + 2 * 3,
      11.52216 + 2.03 + 8.49176 + 7.742 + 4 * 2 + 2 * 3 + 2 * 5
    ]
    quote.cabinets.forEach((entry, index) => {
      expect(entry.quote.totalEur, entry.cabinetId).toBeCloseTo(byHand[index], 6)
    })
  })

  it('runs one worktop from the sink to the end: 3.2 × 0.59 m', () => {
    expect(quote.worktops.map((line) => line.lengthMm)).toEqual([3200])
    expect(quote.subtotalsEur.worktop).toBeCloseTo(188.8, 6)
  })

  it('has the plinth in its own lines: 3.8 m along the run, 0.492 m back at the open end', () => {
    expect(quote.plinths.map((line) => [line.stripId, line.lengthMm, line.heightMm])).toEqual([
      ['plinth-1', 3800, 100],
      ['plinth-2', 492, 100]
    ])
    expect(quote.plinthSubtotalEur).toBeCloseTo(12.876, 6)
    expect(quote.materialTotals.some((line) => line.materialId === 'plinth')).toBe(false)
  })

  it('totals to the sum of its blocks, 531.84144, with nothing missing', () => {
    const { board, edgeband, hardware, worktop } = quote.subtotalsEur
    expect(quote.totalEur).toBeCloseTo(531.84144, 6)
    expect(board + edgeband + hardware + worktop + quote.plinthSubtotalEur).toBeCloseTo(quote.totalEur, 9)
    expect(quote.missingMaterialIds).toEqual([])
  })

  it('bills the plinth per metre or per piece when the price list says so', () => {
    expect(quoteForScene(kitchen, roundPrices('m')).plinthSubtotalEur).toBeCloseTo(4.292 * 30, 6)
    expect(quoteForScene(kitchen, roundPrices('piece')).plinthSubtotalEur).toBe(60)
  })

  it('costs nothing at height 0', () => {
    const flat = quoteForScene(
      { ...kitchen, plinth: { heightMm: 0, materialId: 'plinth' } },
      roundPrices('piece')
    )
    expect(flat.plinths).toEqual([])
    expect(flat.totalEur).toBeCloseTo(531.84144 - 12.876, 6)
  })

  it('reports a missing plinth material once and leaves the rest of the price alone', () => {
    const without = quoteForScene(
      { ...kitchen, plinth: { heightMm: 100, materialId: 'gone' } },
      roundPrices()
    )
    expect(without.missingMaterialIds).toEqual(['gone'])
    expect(without.plinths).toEqual([])
    expect(without.totalEur).toBeCloseTo(531.84144 - 12.876, 6)
  })
})
