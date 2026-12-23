import { describe, expect, it } from 'vitest'
import type { CompanySettings } from '@core/companySettings'
import { addDays, dayFromText, isDay } from '@core/customerQuote/days'
import { clampProjectQuote, decodeProjectQuote, writeProjectQuote } from '@core/customerQuote/file'
import { quoteOutcome } from '@core/customerQuote/outcome'
import { createEmptyQuote, type CustomerAmounts, type ProjectQuote } from '@core/customerQuote/types'
import {
  compareWithVersion,
  latestNumber,
  newVersion,
  nextQuoteNumber,
  quoteFileName,
  withSavedVersion
} from '@core/customerQuote/versions'
import type { PriceDatabase } from '@core/materials'
import { parseProject, serializeProject } from '@core/project'
import type { SceneDesign } from '@core/scene'
import { atBack, designOf, FILLED_SETTINGS, kitchenQuote, kitchenScene, QUOTE_PRICES, TEST_NAMES } from './quoteFixtures'

function amounts(
  scene: SceneDesign,
  settings: CompanySettings = FILLED_SETTINGS,
  db: PriceDatabase = QUOTE_PRICES
): CustomerAmounts {
  const { customer } = quoteOutcome(scene, db, kitchenQuote(), settings, TEST_NAMES)
  if (customer === null) {
    throw new Error('blocked')
  }
  return customer
}

const STAMP = {
  number: '2026-014',
  date: '2026-12-23',
  validDays: 30,
  savedAt: '2026-12-23T10:00:00.000Z',
  concept: false
}
const METADATA = { projectName: 'Test', createdAt: STAMP.savedAt, modifiedAt: STAMP.savedAt, appVersion: '0.15.0' }

interface Tampered {
  [key: string]: unknown
  versions: { version: number; inclCents: number; lines: { cents: number }[] }[]
  extras: { id: string; cents: number }[]
}

function saved(): ProjectQuote {
  const scene = kitchenScene()
  return withSavedVersion(kitchenQuote(), newVersion(kitchenQuote(), amounts(scene), scene, STAMP))
}

describe('a saved version', () => {
  const version = saved().versions[0]

  it('is the same while nothing changes', () => {
    expect(version.validUntil).toBe('2027-01-22')
    expect(compareWithVersion(version, amounts(kitchenScene()), kitchenScene())).toBe('same')
  })

  it('tells a changed amount from a changed design', () => {
    const scene = kitchenScene()
    const wider = { ...scene, cabinets: [...scene.cabinets, atBack(6, designOf('tall-cabinet'), 1300)] }
    expect(compareWithVersion(version, amounts(wider), wider)).toBe('amount-changed')
    const moved = {
      ...scene,
      cabinets: scene.cabinets.map((placed) =>
        placed.id === 'cab-5' ? { ...placed, positionX: placed.positionX + 40 } : placed
      )
    }
    expect(compareWithVersion(version, amounts(moved), moved)).toBe('design-changed')
  })

  it('sees a changed price, markup and btw, and says so when it cannot compare', () => {
    const scene = kitchenScene()
    const dearer = {
      ...QUOTE_PRICES,
      materials: QUOTE_PRICES.materials.map((m) => ({ ...m, pricePerUnitEur: m.pricePerUnitEur * 2 }))
    }
    const { pricing } = FILLED_SETTINGS
    expect(compareWithVersion(version, amounts(scene, FILLED_SETTINGS, dearer), scene)).toBe('amount-changed')
    for (const change of [{ boardMarkup: 23725 }, { btwBasisPoints: 900 }]) {
      const settings = { ...FILLED_SETTINGS, pricing: { ...pricing, ...change } }
      expect(compareWithVersion(version, amounts(scene, settings), scene)).toBe('amount-changed')
    }
    expect(compareWithVersion(version, null, scene)).toBe('unknown')
  })

  it('holds no cost, markup, rate or fee', () => {
    expect(JSON.stringify(version)).not.toMatch(/cost|markup|rate|fee|hour/i)
  })
})

describe('the quote in a project file', () => {
  it('comes back as it was written', () => {
    const quote = saved()
    expect(parseProject(serializeProject(kitchenScene(), quote, METADATA)).quote).toEqual(quote)
  })

  it('gives a schema 8 project an empty quote and refuses one that already has a quote', () => {
    const file = JSON.parse(serializeProject(kitchenScene(), createEmptyQuote(), METADATA)) as Record<string, unknown>
    const older = { ...file, schemaVersion: 8, quote: undefined }
    const read = parseProject(JSON.stringify(older))
    expect(read.quote).toEqual(createEmptyQuote())
    expect(read.scene).toEqual(kitchenScene())
    expect(() => parseProject(JSON.stringify({ ...file, schemaVersion: 8 }))).toThrow(/quote is not a known field/)
    expect(() => parseProject(JSON.stringify({ ...file, quote: undefined }))).toThrow(/quote/)
  })

  const tampered: readonly [string, (quote: Tampered) => void, RegExp][] = [
    ['a changed line', (q) => (q.versions[0].lines[0].cents += 100), /add up/],
    ['a changed total', (q) => (q.versions[0].inclCents += 1), /add up/],
    ['an unknown key', (q) => (q.margin = 1), /margin is not a known field/],
    ['a wrong version number', (q) => (q.versions[0].version = 2), /version must be 1/],
    ['a day that does not exist', (q) => (q.date = '2026-02-30'), /must be a date/],
    ['locked without a version', (q) => (q.versions = []), /editing/],
    ['the same extra twice', (q) => (q.extras[1].id = q.extras[0].id), /same id/],
    ['an extra with the id of a cabinet', (q) => (q.extras[0].id = 'cab-1'), /extra-<number>/],
    ['half a cent', (q) => (q.extras[0].cents = 0.5), /whole number/],
    ['too much', (q) => (q.extras[0].cents = 100_000_001), /whole number/],
    ['an unknown appliance', (q) => (q.suppliedAppliances = ['robot']), /suppliedAppliances/]
  ]

  it.each(tampered)('refuses %s', (_name, change, message) => {
    const raw = JSON.parse(JSON.stringify(writeProjectQuote(saved()))) as Tampered
    change(raw)
    expect(() => decodeProjectQuote(raw)).toThrow(message)
  })

  it('never keeps in the store what the reader would refuse', () => {
    const wild: ProjectQuote = {
      ...createEmptyQuote(),
      customer: { name: 'x'.repeat(900), address: '', email: '' },
      number: '   ',
      date: '2026-13-01',
      installation: { type: 'hours', hundredths: Number.NaN },
      extras: [{ id: 'extra-1', description: 'y'.repeat(900), cents: -5.4, withMarkup: true }],
      suppliedAppliances: ['tap', 'tap', 'sink']
    }
    const clean = clampProjectQuote(wild)
    expect(decodeProjectQuote(JSON.parse(JSON.stringify(writeProjectQuote(clean))))).toEqual(clean)
  })
})

describe('numbers, days and file names', () => {
  it.each([
    [null, 2026, '2026-001'],
    ['2026-014', 2026, '2026-015'],
    ['2026-999', 2026, '2026-1000'],
    ['2026-014', 2027, '2027-001'],
    ['2026-A-014', 2026, '2026-A-015'],
    ['2026-A-014', 2027, '2027-A-001'],
    ['OF 99', 2027, 'OF 100'],
    ['Keuken', 2026, 'Keuken-2'],
    ['2026', 2026, '2026-001'],
    ['2027-003', 2026, '2027-004']
  ])('after %s in %i comes %s', (last, year, next) => {
    expect(nextQuoteNumber(last, year)).toBe(next)
  })

  it('reads and adds days', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(dayFromText('23-12-2026')).toBe('2026-12-23')
    expect(dayFromText('3/1/27')).toBe('2027-01-03')
    expect(dayFromText('31-02-2026')).toBeNull()
    expect(isDay('2026-2-3')).toBe(false)
  })

  it('names the file after number, customer, version and concept', () => {
    const words = { quote: 'Offerte', version: 'versie', concept: 'CONCEPT' }
    const version = { ...saved().versions[0] }
    expect(quoteFileName(version, words)).toBe('Offerte 2026-014 - Testklant')
    expect(quoteFileName({ ...version, version: 2, concept: true }, words)).toBe(
      'Offerte 2026-014 - Testklant - versie 2 - CONCEPT'
    )
  })
})

describe('quote numbers and file names at their limits', () => {
  it.each(['X'.repeat(60), '9'.repeat(60)])('never suggest a number that the project file refuses', (last) => {
    expect(nextQuoteNumber(last, 2026)).toBe('2026-001')
  })

  it.each([
    ['2026-020', '2026-003', '2026-020'],
    ['2026-020', '2026-021', '2026-021'],
    ['2026-020', '2025-099', '2026-020'],
    ['2026-020', '2027-001', '2027-001'],
    ['2026-020', 'A-1', 'A-1'],
    [null, '2026-003', '2026-003']
  ])('remember after %s and %s the number %s', (last, used, kept) => {
    expect(latestNumber(last, used)).toBe(kept)
  })

  it('shorten the customer name, never the version or CONCEPT', () => {
    const name = quoteFileName(
      { number: '2026-014', version: 2, concept: true, customer: { name: 'N'.repeat(200), address: '', email: '' } },
      { quote: 'Offerte', version: 'versie', concept: 'CONCEPT' }
    )
    expect(name).toMatch(/^Offerte 2026-014 - N+ - versie 2 - CONCEPT$/)
    expect(name.length).toBeLessThanOrEqual(120)
  })
})

describe('what a quote may not promise', () => {
  const outcome = (change: Partial<ProjectQuote>): ReturnType<typeof quoteOutcome> =>
    quoteOutcome(kitchenScene(), QUOTE_PRICES, { ...kitchenQuote(), ...change }, FILLED_SETTINGS, TEST_NAMES)

  it('lists the installation as not included while the hours are still zero', () => {
    const { customer } = outcome({ installation: { type: 'hours', hundredths: 0 } })
    expect(customer?.notIncluded).toContain('installation')
    expect(customer?.lines.map(({ key }) => key)).not.toContain('installation')
  })

  it('cannot be made with an extra line without a description', () => {
    const extras = [{ id: 'extra-1', description: ' ', cents: 500, withMarkup: false }]
    expect(outcome({ extras }).block).toEqual({ kind: 'nameless-extra' })
  })

  it('gives a front without a cabinet no depth', () => {
    const sizes = new Map(outcome({}).customer?.lines.map(({ name, size }) => [name, size]))
    expect([...sizes.values()].filter((size) => size.split(' × ').length === 2)).toHaveLength(3)
  })
})

describe('a whole quote with markups above 100%', () => {
  const pricing = { ...FILLED_SETTINGS.pricing, boardMarkup: 23725, worktopMarkup: 15050, hardwareMarkup: 100000 }
  const { buildUp } = quoteOutcome(kitchenScene(), QUOTE_PRICES, kitchenQuote(), { ...FILLED_SETTINGS, pricing }, TEST_NAMES)

  it('marks every part up by its own percentage and still adds up to the cent', () => {
    if (buildUp === null) {
      throw new Error('blocked')
    }
    for (const { kind, cost, markedUpCents } of buildUp.lines) {
      if (cost !== null) {
        const wanted = cost.board * 3.3725 + cost.worktop * 2.505 + cost.hardware * 11
        expect(Math.abs(markedUpCents - wanted), kind).toBeLessThan(2)
      }
    }
    expect(buildUp.lines.reduce((sum, { customerCents }) => sum + customerCents, 0)).toBe(buildUp.exclCents)
    expect(buildUp.feeCents).toBe(FILLED_SETTINGS.pricing.preparationFeeCents)
    expect(buildUp.inclCents).toBe(buildUp.exclCents + buildUp.btwCents)
  })
})
