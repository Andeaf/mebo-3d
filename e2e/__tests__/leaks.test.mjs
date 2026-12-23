import { describe, expect, it } from 'vitest'
import { leaksIn, writtenAs } from '../leaks.mjs'

const RULES = { forbidden: [1234.56, 61.37, 37.25], allowed: [220, 2413.95] }

describe('the search for leaks', () => {
  it('accepts what the customer may see', () => {
    expect(leaksIn('Onderkast 600 × 720 × 560 € 220,00 Totaal €\u00a02.413,95 btw 21%', RULES)).toEqual([])
  })

  it.each([
    ['a cost with a point and a comma', '1.234,56'],
    ['a cost with only a comma', '1234,56'],
    ['a cost with only a point', 'data 1234.56 x'],
    ['the hourly rate', 'uren × 61,37'],
    ['a percentage', '37,25%'],
    ['an amount nobody thought of', '€ 9,99'],
    ['an amount with the sign behind it', '9,99 €'],
    ['a Dutch word', 'incl. opslag'],
    ['an example price', 'Front eiken (voorbeeldprijs)'],
    ['an English word', 'Hourly rate'],
    ['a Romanian word', 'Adaos plăci']
  ])('finds %s', (_name, text) => {
    expect(leaksIn(text, RULES)).not.toEqual([])
  })

  it('does not find a number inside a longer one', () => {
    expect(leaksIn('161,37 61,375 1.261,37', RULES)).toEqual([])
    expect(writtenAs(1234.5)).toEqual(['1.234,50', '1234,50', '1234.50'])
  })
})
