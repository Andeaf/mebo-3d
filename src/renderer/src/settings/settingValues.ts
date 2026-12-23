import { parseNumberText } from '@core/numberText'
import { PRICING_LIMITS, type PricingSettings } from '@core/companySettings'
import type { TranslationKey } from '../i18n'

export type PricingField = keyof PricingSettings

const UNITS_PER_ONE: Readonly<Record<PricingField, 1 | 100>> = {
  boardMarkup: 100,
  worktopMarkup: 100,
  hardwareMarkup: 100,
  hourlyRateCents: 100,
  preparationFeeCents: 100,
  roundingCents: 100,
  btwBasisPoints: 100,
  validDays: 1
}

const MAY_BE_EMPTY: ReadonlySet<PricingField> = new Set<PricingField>([
  'boardMarkup',
  'worktopMarkup',
  'hardwareMarkup',
  'hourlyRateCents',
  'preparationFeeCents'
])

export function shownSetting(field: PricingField, value: number | null, decimalMark: string): string {
  if (value === null) {
    return ''
  }
  const perOne = UNITS_PER_ONE[field]
  const rest = value % perOne
  const whole = String((value - rest) / perOne)
  return rest === 0 ? whole : `${whole}${decimalMark}${String(rest).padStart(2, '0')}`
}

export function typedSetting(field: PricingField, text: string, current: number | null): number | null {
  if (text.trim() === '') {
    return MAY_BE_EMPTY.has(field) ? null : current
  }
  const typed = parseNumberText(text)
  if (typed === null) {
    return current
  }
  const { min, max } = PRICING_LIMITS[field]
  const units = Math.round(Number((typed * UNITS_PER_ONE[field]).toPrecision(12)))
  return units < min || units > max ? current : units
}

export function withPricing(pricing: PricingSettings, field: PricingField, text: string): PricingSettings {
  const value = typedSetting(field, text, pricing[field])
  return value === pricing[field] ? pricing : { ...pricing, [field]: value }
}

export function missingCountKey(count: number): TranslationKey {
  return count === 0 ? 'settings.missingNone' : count === 1 ? 'settings.missingOne' : 'settings.missingMany'
}

export function errorCode(message: string): string | null {
  return /\bE[A-Z]{3,}\b(?=:)/.exec(message)?.[0] ?? null
}
