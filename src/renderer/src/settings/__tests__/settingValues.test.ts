import { describe, expect, it } from 'vitest'
import { createEmptySettings, decodeCompanySettings, PRICING_LIMITS, serializeCompanySettings } from '@core/companySettings'
import {
  errorCode,
  missingCountKey,
  shownSetting,
  typedSetting,
  withPricing,
  type PricingField
} from '../settingValues'

const FIELDS = Object.keys(PRICING_LIMITS) as readonly PricingField[]
const OPTIONAL: readonly PricingField[] = [
  'boardMarkup',
  'worktopMarkup',
  'hardwareMarkup',
  'hourlyRateCents',
  'preparationFeeCents'
]

describe('a typed percentage or amount', () => {
  it.each([
    ['237,25', 23725],
    ['237.25', 23725],
    ['100', 10000],
    ['1.000', 100000],
    ['1000,01', 100000],
    ['5000', 100000],
    ['0', 0],
    ['-5', 0],
    ['1,0050', 101],
    ['0,004', 0],
    [' 12,5 ', 1250],
    ['', null],
    ['  ', null],
    ['abc', 4000],
    ['12%', 4000]
  ])('reads the markup %j as %j', (text, expected) => {
    expect(typedSetting('boardMarkup', text, 4000)).toBe(expected)
  })

  it.each<[PricingField, string, number, number]>([
    ['hourlyRateCents', '1,25', 0, 125],
    ['preparationFeeCents', '1.250,50', 0, 125050],
    ['roundingCents', '', 1000, 1000],
    ['roundingCents', '0', 1000, 1],
    ['btwBasisPoints', '', 2100, 2100],
    ['btwBasisPoints', '9', 2100, 900],
    ['btwBasisPoints', '101', 2100, 10000],
    ['validDays', '', 30, 30],
    ['validDays', 'abc', 30, 30],
    ['validDays', '14', 30, 14],
    ['validDays', '1000', 30, 365]
  ])('reads %s %j', (field, text, current, expected) => {
    expect(typedSetting(field, text, current)).toBe(expected)
  })

  it('empties only the five fields that may be empty', () => {
    expect(FIELDS.filter((field) => typedSetting(field, '', 100) === null)).toEqual(OPTIONAL)
  })

  it.each([',', '.'])('shows every value so that it reads back the same with "%s"', (mark) => {
    for (const field of FIELDS) {
      const { min, max } = PRICING_LIMITS[field]
      for (const value of [min, 1, 5, 99, 100, 101, 110, 23725, 99999, 100000, 9999999, max]) {
        if (value >= min && value <= max) {
          expect(typedSetting(field, shownSetting(field, value, mark), null)).toBe(value)
        }
      }
    }
  })

  it.each([
    [null, ''],
    [0, '0'],
    [5, '0,05'],
    [1250, '12,50'],
    [23725, '237,25'],
    [100000, '1000']
  ])('shows %j as %j', (value, expected) => {
    expect(shownSetting('boardMarkup', value, ',')).toBe(expected)
  })

  it('leaves the settings as they are when nothing changed', () => {
    const { pricing } = createEmptySettings()
    expect(withPricing(pricing, 'boardMarkup', '')).toBe(pricing)
    expect(withPricing(pricing, 'validDays', '30')).toBe(pricing)
    expect(withPricing(pricing, 'boardMarkup', '0')).toEqual({ ...pricing, boardMarkup: 0 })
  })

  it('always gives settings that can be saved', () => {
    for (const field of FIELDS) {
      for (const text of ['-1', '0', '0,001', '33,333', '999999999999', '1.234.567,89']) {
        const settings = createEmptySettings()
        const edited = { ...settings, pricing: withPricing(settings.pricing, field, text) }
        expect(decodeCompanySettings(JSON.parse(serializeCompanySettings(edited)))).toEqual(edited)
      }
    }
  })
})

describe('the notices', () => {
  it('counts naturally', () => {
    expect([0, 1, 2, 10].map(missingCountKey)).toEqual([
      'settings.missingNone',
      'settings.missingOne',
      'settings.missingMany',
      'settings.missingMany'
    ])
  })

  it('takes only the code out of an error, never an amount', () => {
    expect(errorCode("EPERM: operation not permitted, open 'C:/x'")).toBe('EPERM')
    expect(errorCode("Error invoking remote method: Error: ENOSPC: no space left on device")).toBe('ENOSPC')
    expect(errorCode('pricing.boardMarkup must be a whole number from 0 to 100000 (got 100001)')).toBeNull()
  })
})
