import { describe, expect, it } from 'vitest'
import { CABINET_KINDS } from '@core/catalog/registry'
import { filledPricing, type FilledPricing } from '@core/companySettings'
import { buildUpQuote, customerQuoteOf, quoteNameOf, type BuildUpQuote } from '@core/customerQuote/buildUp'
import { centsOf, divide, divideInProportion, roundToStep, withMarkup } from '@core/customerQuote/cents'
import { quoteOutcome } from '@core/customerQuote/outcome'
import { createEmptyQuote, type ProjectQuote } from '@core/customerQuote/types'
import { designFootprintSize, designMountingHeightMm, type CabinetDesign } from '@core/design'
import type { PlacedCabinet, SceneDesign } from '@core/scene'
import { quoteForScene } from '@core/scenePricing'
import {
  atBack,
  designOf,
  EXAMPLE_PRICING,
  FILLED_SETTINGS,
  kitchenQuote,
  kitchenScene,
  QUOTE_PRICES,
  TEST_NAMES,
  wardrobeScene
} from './quoteFixtures'

function built(scene: SceneDesign, quote: ProjectQuote, pricing: FilledPricing = EXAMPLE_PRICING): BuildUpQuote {
  const result = buildUpQuote(scene, QUOTE_PRICES, quote, pricing, TEST_NAMES)
  if (result.status !== 'ready') {
    throw new Error(result.status)
  }
  return result.buildUp
}

describe('the kitchen of the plan', () => {
  const buildUp = built(kitchenScene(), kitchenQuote())

  it('has every number of table 3.1', () => {
    expect(
      buildUp.lines.map((line) => [
        line.name,
        line.cost?.board ?? 0,
        line.cost?.hardware ?? 0,
        line.cost?.worktop ?? 0,
        line.markedUpCents,
        line.feeCents,
        line.exactCents,
        line.customerCents
      ])
    ).toEqual([
      ['Ladekast', 6828, 4320, 0, 14959, 6800, 21759, 22000],
      ['Kast voor spoelbak', 5132, 2540, 0, 10360, 4710, 15070, 15000],
      ['Front voor vaatwasser', 1844, 590, 0, 3320, 1509, 4829, 5000],
      ['Onderkast', 4697, 2540, 0, 9751, 4433, 14184, 14000],
      ['Bovenkast', 4196, 2860, 0, 9449, 4295, 13744, 14000],
      ['Werkblad', 0, 0, 13039, 16951, 7706, 24657, 25000],
      ['Plint', 860, 0, 0, 1204, 547, 1751, 2000],
      ['Montage', 0, 0, 0, 30000, 0, 30000, 30000],
      ['Vaatwasser', 0, 0, 0, 60000, 0, 60000, 60000],
      ['Ledverlichting', 0, 0, 0, 12500, 0, 12500, 12500]
    ])
    expect(buildUp).toMatchObject({
      costCents: 49446,
      markupCents: 16548,
      extrasMarkupCents: 12000,
      feeCents: 30000,
      roundingCents: 1006,
      exclCents: 199500,
      btwCents: 41895,
      inclCents: 241395
    })
  })

  it('names what is not included, and nothing that is supplied', () => {
    expect(buildUp.notIncluded).toEqual(['sink', 'tap'])
    expect(built(kitchenScene(), createEmptyQuote()).notIncluded).toEqual([
      'sink',
      'tap',
      'dishwasher',
      'installation'
    ])
  })

  it('gives sizes and front material without the example mark', () => {
    expect(buildUp.lines[0]).toMatchObject({ size: '600 × 720 × 560' })
    expect(buildUp.lines[5].size).toBe('2600 × 590')
    expect(buildUp.lines[6].size).toMatch(/ × 100$/)
    expect(buildUp.lines.every(({ material }) => !/voorbeeld/i.test(material))).toBe(true)
  })
})

describe('the wardrobe of the plan', () => {
  it('has every number of table 3.2 and the Dutch name', () => {
    const buildUp = built(wardrobeScene(), {
      ...createEmptyQuote(),
      installation: { type: 'hours', hundredths: 400 }
    })
    expect(buildUp.lines.map(({ name, customerCents }) => [name, customerCents])).toEqual([
      ['Kledingkast', 84000],
      ['Montage', 20000]
    ])
    expect(buildUp.lines[0]).toMatchObject({
      cost: { board: 28890, hardware: 10863, worktop: 0 },
      markedUpCents: 54025,
      feeCents: 30000,
      exactCents: 84025
    })
    expect(buildUp).toMatchObject({ exclCents: 104000, btwCents: 21840, inclCents: 125840 })
  })
})

describe('what the customer gets', () => {
  const CUSTOMER_KEYS = ['btwBasisPoints', 'btwCents', 'exclCents', 'inclCents', 'lines', 'notIncluded', 'presentation']

  it('holds only the fields the customer may see', () => {
    const customer = customerQuoteOf(built(kitchenScene(), kitchenQuote()), 'per-line')
    expect(Object.keys(customer).sort()).toEqual(CUSTOMER_KEYS)
    for (const line of customer.lines) {
      expect(Object.keys(line).sort()).toEqual(['cents', 'key', 'material', 'name', 'size'])
    }
  })

  it('has the same total with one price, without an amount on any line', () => {
    const buildUp = built(kitchenScene(), kitchenQuote())
    const one = customerQuoteOf(buildUp, 'one-price')
    expect(one.lines.every(({ cents }) => cents === null)).toBe(true)
    expect(one.inclCents).toBe(customerQuoteOf(buildUp, 'per-line').inclCents)
  })
})

describe('the names on the quote', () => {
  it.each(CABINET_KINDS)('%s never suggests that an appliance is included', (kind) => {
    const name = quoteNameOf({ design: designOf(kind) }, TEST_NAMES)
    if (/spoel|kraan|\boven|kookplaat|koel|vaatwasser/i.test(name)) {
      expect(name).toMatch(/^(Kast|Front) voor /)
    }
  })
})

describe('what blocks a quote or makes it a concept', () => {
  const outcome = (over: Partial<Parameters<typeof run>[0]> = {}): ReturnType<typeof quoteOutcome> => run({ ...over })
  function run({
    scene = kitchenScene(),
    settings = FILLED_SETTINGS,
    db = QUOTE_PRICES
  }: {
    scene?: SceneDesign
    settings?: typeof FILLED_SETTINGS | null
    db?: typeof QUOTE_PRICES | null
  }): ReturnType<typeof quoteOutcome> {
    return quoteOutcome(scene, db, kitchenQuote(), settings, TEST_NAMES)
  }

  it('is ready when everything is filled in and checked', () => {
    expect(outcome()).toMatchObject({ block: null, concept: null })
  })

  it('names each missing setting', () => {
    const settings = { ...FILLED_SETTINGS, pricing: { ...FILLED_SETTINGS.pricing, boardMarkup: null } }
    expect(outcome({ settings })).toMatchObject({ customer: null, block: { kind: 'settings', missing: ['boardMarkup'] } })
    expect(filledPricing(settings.pricing)).toBeNull()
  })

  it('stops without settings, prices or cabinets', () => {
    expect(outcome({ settings: null }).block).toEqual({ kind: 'settings-unavailable' })
    expect(outcome({ db: null }).block).toEqual({ kind: 'prices' })
    expect(outcome({ scene: { ...kitchenScene(), cabinets: [] } }).block).toEqual({ kind: 'no-cabinets' })
  })

  it('names the cabinets that use an unknown material', () => {
    const db = { ...QUOTE_PRICES, materials: QUOTE_PRICES.materials.filter(({ id }) => id !== 'hanging-bracket') }
    expect(outcome({ db }).block).toEqual({
      kind: 'unknown-materials',
      materials: [{ materialId: 'hanging-bracket', cabinetNames: ['Bovenkast'] }]
    })
  })

  it('is a concept while prices are unchecked or a used price is an example', () => {
    expect(outcome({ settings: { ...FILLED_SETTINGS, pricesCheckedAt: null } }).concept).toEqual({
      pricesUnchecked: true,
      exampleMaterials: []
    })
    const db = {
      ...QUOTE_PRICES,
      materials: QUOTE_PRICES.materials.map((m) => (m.id === 'plinth-dark-18' ? { ...m, example: true } : m))
    }
    expect(outcome({ db }).concept?.exampleMaterials).toHaveLength(1)
  })
})

describe('whole cents', () => {
  it('divides without losing a cent', () => {
    expect(divideInProportion(100, [1, 1, 1])).toEqual([34, 33, 33])
    expect(divideInProportion(10, [0, 0])).toEqual([5, 5])
    expect(divide(3, [0.6, 0.6, 1.8])).toEqual([1, 0, 2])
  })

  it('rounds half up, with one step as the least', () => {
    expect([0, 499, 500, 1499, 1500].map((cents) => roundToStep(cents, 1000))).toEqual([1000, 1000, 1000, 1000, 2000])
    expect(withMarkup(10863, 2500)).toBe(13579)
    expect(withMarkup(10000, 23725)).toBe(33725)
  })
})

function randomFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

function row(designs: readonly CabinetDesign[]): readonly PlacedCabinet[] {
  const next = { floor: -6000, wall: -6000 }
  return designs.map((design, index) => {
    const place = (designMountingHeightMm(design) ?? 0) > 0 ? 'wall' : 'floor'
    const placed = atBack(index + 1, design, next[place])
    next[place] += designFootprintSize(design).widthMm
    return placed
  })
}

describe('any project', () => {
  it('keeps every rule of the calculation in 5,000 random projects', () => {
    const random = randomFrom(20261223)
    const whole = (min: number, max: number): number => min + Math.floor(random() * (max - min + 1))
    const chance = (): boolean => random() < 0.5
    let sharedWorktops = 0
    let plinths = 0
    const designs = CABINET_KINDS.flatMap((kind) => [designOf(kind)]).concat(
      wardrobeScene().cabinets.map(({ design }) => design),
      [300, 450, 750, 1000].flatMap((widthMm) => [
        designOf('base-cabinet', { widthMm }),
        designOf('drawer-cabinet', { widthMm })
      ])
    )
    for (let round = 0; round < 5000; round += 1) {
      const scene: SceneDesign = {
        ...kitchenScene(),
        room: { widthMm: 14_000, lengthMm: 3000, wallHeightMm: 2600 },
        cabinets: row(Array.from({ length: whole(1, 7) }, () => designs[whole(0, designs.length - 1)]))
      }
      const step = [1, 100, 500, 1000, 2500][whole(0, 4)]
      const pricing: FilledPricing = {
        boardMarkup: whole(0, 100_000),
        worktopMarkup: whole(0, 100_000),
        hardwareMarkup: whole(0, 30_000),
        hourlyRateCents: whole(0, 15_000),
        preparationFeeCents: whole(0, 100_000),
        roundingCents: step,
        btwBasisPoints: [0, 900, 2100][whole(0, 2)],
        validDays: 30
      }
      const quote: ProjectQuote = {
        ...createEmptyQuote(),
        installation: chance() ? { type: 'hours', hundredths: whole(0, 5000) } : { type: 'amount', cents: whole(0, 99_999) },
        extras: [{ id: 'extra-1', description: 'Extra', cents: whole(0, 99_999), withMarkup: chance() }]
      }
      const buildUp = built(scene, quote, pricing)
      sharedWorktops += quoteForScene(scene, QUOTE_PRICES).worktops.some(({ lengthMm }) => lengthMm > 1000) ? 1 : 0
      plinths += buildUp.lines.some(({ kind }) => kind === 'plinth') ? 1 : 0
      const furniture = buildUp.lines.filter(({ cost }) => cost !== null)
      const sum = (read: (line: (typeof furniture)[number]) => number): number =>
        furniture.reduce((total, line) => total + read(line), 0)
      expect(sum(({ costCents }) => costCents)).toBe(centsOf(quoteForScene(scene, QUOTE_PRICES).totalEur))
      expect(sum(({ feeCents }) => feeCents)).toBe(pricing.preparationFeeCents)
      for (const { customerCents, exactCents } of furniture) {
        expect(customerCents % step).toBe(0)
        expect(customerCents === step || Math.abs(customerCents - exactCents) <= step / 2).toBe(true)
      }
      expect(buildUp.costCents + buildUp.markupCents + buildUp.extrasMarkupCents + buildUp.feeCents + buildUp.roundingCents).toBe(
        buildUp.exclCents - buildUp.lines.filter(({ cost }) => cost === null).reduce((a, line) => a + line.costCents, 0)
      )
      if (round % 10 === 0) {
        const turned = built({ ...scene, cabinets: [...scene.cabinets].reverse() }, quote, pricing)
        const prices = ({ lines }: BuildUpQuote): readonly (readonly [string, number])[] =>
          lines.map(({ key, customerCents }) => [key, customerCents] as const)
        expect(prices(turned)).toEqual(prices(buildUp))
      }
    }
    expect(sharedWorktops).toBeGreaterThan(1000)
    expect(plinths).toBeGreaterThan(1000)
  }, 60_000)
})
