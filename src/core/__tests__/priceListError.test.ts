import { describe, expect, it } from 'vitest'
import { PriceListError, type PriceListProblem } from '@core/priceListError'
import { JsonMaterialRepository } from '@core/repository/MaterialRepository'

const lines = (price: string, name = 'Eik, 18,5 mm', thickness = '18'): string[] => [
  '{',
  '  "materials": [',
  '    {',
  '      "id": "oak",',
  `      "name": "${name}",`,
  '      "category": "board",',
  '      "priceUnit": "m2",',
  `      "pricePerUnitEur": ${price},`,
  `      "thicknessMm": ${thickness}`,
  '    }',
  '  ]',
  '}'
]

const load = (text: string): Promise<unknown> =>
  new JsonMaterialRepository(async () => text).loadPriceDatabase()

async function problemOf(text: string): Promise<PriceListProblem> {
  const error = await load(text).then(
    () => null,
    (reason: unknown) => reason
  )
  if (!(error instanceof PriceListError)) {
    throw new Error(`expected a PriceListError, got ${String(error)}`)
  }
  return error.problem
}

describe('a decimal comma in the price list', () => {
  it.each([
    ['14,50', '14.50'],
    ['14,5', '14.5'],
    ['1.250,00', '1250.00'],
    ['1,250.00', '1250.00'],
    ['1.250.000,75', '1250000.75'],
    [',50', '0.50'],
    ['"14,50"', '14.50'],
    ['"1.250,00"', '1250.00']
  ])('%s is refused with its line and the suggestion %s', async (found, suggestion) => {
    const expected = { kind: 'decimal-comma', line: 8, found, suggestion }
    expect(await problemOf(lines(found).join('\n'))).toEqual(expected)
    expect(await problemOf(lines(found).join('\r\n'))).toEqual(expected)
  })

  it('thicknessMm gets the same problem, also as the last value of its object', async () => {
    const expected = { kind: 'decimal-comma', line: 9, found: '18,5', suggestion: '18.5' }
    expect(await problemOf(lines('14.5', 'Eik', '18,5').join('\n'))).toEqual(expected)
    expect(await problemOf(lines('14.5', 'Eik', '"18,5"').join('\n'))).toEqual({
      ...expected,
      found: '"18,5"'
    })
  })

  it('several wrong lines: the first is named, whatever its form', async () => {
    expect(await problemOf(lines('"14,50"', 'Eik', '18,5').join('\n'))).toMatchObject({ line: 8 })
    expect(await problemOf(lines('14,50', 'Eik', '"18,5"').join('\n'))).toMatchObject({ line: 8 })
  })

  it('is found in a file on one line', async () => {
    expect(await problemOf(lines('14,50').join(''))).toMatchObject({ line: 1, found: '14,50' })
  })

  it('goes before another mistake in the same file', async () => {
    const text = lines('"14,50"').join('\n').replace('"board"', '"wood"')
    expect(await problemOf(text)).toMatchObject({ kind: 'decimal-comma', line: 8 })
  })
})

describe('a price list broken for another reason', () => {
  it.each([
    ['a missing comma between lines', lines('14.5').join('\n').replace('"board",', '"board"')],
    ['a missing closing quote', lines('14.5').join('\n').replace('mm",', 'mm,')],
    ['a missing opening quote', lines('14.5').join('\n').replace('"Eik', 'Eik')],
    ['a cut-off file', lines('14.5').slice(0, 9).join('\n')],
    ['a list of numbers', lines('14.5').join('\n').replace('"m2",', '"m2", "sizes": [18,22]').replace('18\n', '18,\n')],
    ['a price with a unit behind it', lines('14.5 euro').join('\n')],
    ['a name that quotes a price', lines('14.5', 'was \\"pricePerUnitEur\\": 14,50').join('\n').replace(']', '')],
    ['an empty file', '']
  ])('%s is invalid JSON, not a decimal comma', async (_what, text) => {
    expect(await problemOf(text)).toEqual({ kind: 'invalid-json' })
  })

  it('a validation error keeps its detail', async () => {
    await expect(load(lines('-1').join('\n'))).rejects.toThrow(
      'materials[0].pricePerUnitEur must be a non-negative number'
    )
    await expect(load(lines('"veel"', '14,50').join('\n'))).rejects.toThrow(
      'materials[0].pricePerUnitEur must be a non-negative number'
    )
  })

  it('commas in names and other texts load', async () => {
    await expect(load(lines('14.5').join('\n'))).resolves.toMatchObject({
      materials: [{ name: 'Eik, 18,5 mm', pricePerUnitEur: 14.5 }]
    })
  })
})
