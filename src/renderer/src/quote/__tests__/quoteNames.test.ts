import { describe, expect, it } from 'vitest'
import { createStarterSpec, PIECE_STARTERS } from '@core/compartment/starters'
import { quoteNameOf } from '@core/customerQuote/buildUp'
import { compartmentPieceOf } from '@core/design'
import { designOf, TEST_NAMES } from '../../../../core/__tests__/quoteFixtures'
import { CABINET_KINDS } from '@core/catalog/registry'
import { dictionaries } from '../../i18n'
import { quoteNames } from '../quoteNames'

const APPLIANCE = /spoel|kraan|\boven|kookplaat|koel|vaatwasser/i

describe('the names on the quote', () => {
  it('are the ones of the plan', () => {
    expect(quoteNames.kinds).toEqual(TEST_NAMES.kinds)
  })

  it.each(CABINET_KINDS)('%s never suggests that an appliance is included', (kind) => {
    const name = quoteNameOf({ design: designOf(kind) }, quoteNames)
    expect(!APPLIANCE.test(name) || /^(Kast|Front) voor /.test(name)).toBe(true)
  })

  it('turns a standard name made in English or Romanian into the Dutch one', () => {
    for (const starter of PIECE_STARTERS) {
      const dutch = dictionaries.nl[`starter.${starter}`]
      for (const language of ['nl', 'en', 'ro'] as const) {
        const design = compartmentPieceOf(createStarterSpec(starter, dictionaries[language][`starter.${starter}`]))
        expect(quoteNameOf({ design }, quoteNames)).toBe(dutch)
      }
    }
  })

  it('keeps a name that someone typed', () => {
    const design = compartmentPieceOf(createStarterSpec('wardrobe', 'Kast van oma'))
    expect(quoteNameOf({ design }, quoteNames)).toBe('Kast van oma')
  })
})
