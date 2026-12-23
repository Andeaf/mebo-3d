import { describe, expect, it } from 'vitest'
import { createEmptyQuote, QUOTE_LIMITS, type ExtraLine } from '@core/customerQuote/types'
import { applianceTicks, notIncludedKeys, withSupplied } from '../appliances'
import { addExtra, putExtraBack, removeExtra } from '../extras'
import { hundredthsAsText, hundredthsFromText } from '../hundredths'
import { numberAndDate } from '../stamp'
import { withValues } from '../words'

const line = (number: number): ExtraLine => ({ id: `extra-${number}`, description: `r${number}`, cents: 100, withMarkup: true })
const ids = (extras: readonly ExtraLine[]): readonly string[] => extras.map(({ id }) => id)

describe('extra lines', () => {
  it('get the highest number plus one', () => {
    expect(ids(addExtra([], null))).toEqual(['extra-1'])
    expect(ids(addExtra([line(7), line(2)], null))).toEqual(['extra-7', 'extra-2', 'extra-8'])
  })

  it('never give the number of a removed line away while it can be put back', () => {
    const { extras, removed } = removeExtra([line(1), line(2)], 'extra-2')
    expect(ids(extras)).toEqual(['extra-1'])
    expect(ids(addExtra(extras, removed))).toEqual(['extra-1', 'extra-3'])
  })

  it('come back in their own place', () => {
    const all = [line(1), line(2), line(3)]
    const { extras, removed } = removeExtra(all, 'extra-2')
    expect(removed === null ? [] : putExtraBack(extras, removed)).toEqual(all)
  })

  it('stop at the limit', () => {
    const full = Array.from({ length: QUOTE_LIMITS.extras }, (_, index) => line(index + 1))
    expect(addExtra(full, null)).toBe(full)
    expect(putExtraBack(full, { line: line(99), index: 0 })).toBe(full)
  })
})

describe('typed amounts', () => {
  it.each([['480', 48000], ['480,5', 48050], ['1.250,05', 125005], ['4,35', 435], ['0', 0]])('%s', (text, cents) => {
    expect(hundredthsFromText(text)).toBe(cents)
  })

  it('refuses what is no amount', () => {
    expect(hundredthsFromText('veel')).toBeNull()
    expect(hundredthsFromText('-5')).toBeNull()
  })

  it('shows cents always and hours when needed', () => {
    expect(hundredthsAsText(48000, 'always')).toBe('480,00')
    expect([600, 650, 605, 1000, 0].map((hours) => hundredthsAsText(hours, 'when-needed'))).toEqual(['6', '6,5', '6,05', '10', '0'])
  })
})

describe('appliances', () => {
  it('has one tick for sink and tap', () => {
    const ticks = applianceTicks(['sink', 'tap', 'dishwasher'])
    expect(ticks.map(({ labelKey }) => labelKey)).toEqual(['quote.appliance.sink-tap', 'quote.appliance.dishwasher'])
    const on = withSupplied(['dishwasher'], ticks[0], true)
    expect(on).toEqual(['dishwasher', 'sink', 'tap'])
    expect(withSupplied(on, ticks[0], false)).toEqual(['dishwasher'])
  })

  it('names what is not included', () => {
    expect(notIncludedKeys(['sink', 'tap', 'installation'])).toEqual(['quote.appliance.sink-tap', 'quote.installation'])
    expect(notIncludedKeys([])).toEqual([])
  })
})

describe('number and date', () => {
  const now = new Date(2027, 0, 4)

  it('are suggested, and stay as typed', () => {
    const quote = createEmptyQuote()
    expect(numberAndDate(quote, { lastQuoteNumber: '2026-014' }, now)).toEqual({ number: '2027-001', date: '2027-01-04' })
    expect(numberAndDate({ ...quote, date: '2026-12-30' }, { lastQuoteNumber: '2026-014' }, now)).toEqual({ number: '2026-015', date: '2026-12-30' })
    expect(numberAndDate({ ...quote, number: 'A-7' }, null, now).number).toBe('A-7')
  })
})

it('fills in names with special characters as they are', () => {
  expect(withValues('{file} is $1 {what}', { file: "$& {what} $'" })).toBe("$& {what} $' is $1 {what}")
})
