import type { CompanyDetails, StandardTexts } from './companyDetails'
import {
  fail,
  rejectUnknownKeys,
  requireDate,
  requireRecord,
  requireString,
  show
} from './projectRead'

export const COMPANY_SETTINGS_VERSION = 1

export interface PricingSettings {
  readonly boardMarkup: number | null
  readonly worktopMarkup: number | null
  readonly hardwareMarkup: number | null
  readonly hourlyRateCents: number | null
  readonly preparationFeeCents: number | null
  readonly roundingCents: number
  readonly btwBasisPoints: number
  readonly validDays: number
}

export type FilledPricing = { readonly [K in keyof PricingSettings]: number }

export interface CompanySettings {
  readonly company: CompanyDetails
  readonly pricing: PricingSettings
  readonly texts: StandardTexts
  readonly pricesCheckedAt: string | null
  readonly lastQuoteNumber: string | null
}

export type MissingSetting =
  | 'name'
  | 'address'
  | 'contact'
  | 'kvk'
  | 'btwNumber'
  | 'boardMarkup'
  | 'worktopMarkup'
  | 'hardwareMarkup'
  | 'hourlyRateCents'
  | 'preparationFeeCents'

interface Range {
  readonly min: number
  readonly max: number
}

export const PRICING_LIMITS: Readonly<Record<keyof PricingSettings, Range>> = {
  boardMarkup: { min: 0, max: 100_000 },
  worktopMarkup: { min: 0, max: 100_000 },
  hardwareMarkup: { min: 0, max: 100_000 },
  hourlyRateCents: { min: 0, max: 100_000 },
  preparationFeeCents: { min: 0, max: 10_000_000 },
  roundingCents: { min: 1, max: 100_000 },
  btwBasisPoints: { min: 0, max: 10_000 },
  validDays: { min: 1, max: 365 }
}

export const COMPANY_TEXT_LIMITS = { line: 200, address: 500, text: 4000, number: 60 } as const
export const LOGO_MAX_LENGTH = 4_000_000
const LOGO = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/

export class NewerCompanySettingsError extends Error {
  constructor() {
    super('made with a newer version of Mebo 3D')
    this.name = 'NewerCompanySettingsError'
  }
}

export function createEmptySettings(): CompanySettings {
  return {
    company: { name: '', address: '', email: '', phone: '', kvk: '', btwNumber: '', iban: '', logo: null },
    pricing: {
      boardMarkup: null,
      worktopMarkup: null,
      hardwareMarkup: null,
      hourlyRateCents: null,
      preparationFeeCents: null,
      roundingCents: 1000,
      btwBasisPoints: 2100,
      validDays: 30
    },
    texts: { payment: '', delivery: '', notIncluded: '' },
    pricesCheckedAt: null,
    lastQuoteNumber: null
  }
}

const MARKUP_FIELDS = [
  'boardMarkup',
  'worktopMarkup',
  'hardwareMarkup',
  'hourlyRateCents',
  'preparationFeeCents'
] as const

export function missingSettings({ company, pricing }: CompanySettings): readonly MissingSetting[] {
  const empty = (value: string): boolean => value.trim() === ''
  const missing: MissingSetting[] = []
  for (const field of ['name', 'address'] as const) {
    if (empty(company[field])) {
      missing.push(field)
    }
  }
  if (empty(company.email) && empty(company.phone)) {
    missing.push('contact')
  }
  for (const field of ['kvk', 'btwNumber'] as const) {
    if (empty(company[field])) {
      missing.push(field)
    }
  }
  return [...missing, ...MARKUP_FIELDS.filter((field) => pricing[field] === null)]
}

export function filledPricing(pricing: PricingSettings): FilledPricing | null {
  const { boardMarkup, worktopMarkup, hardwareMarkup, hourlyRateCents, preparationFeeCents } = pricing
  return boardMarkup === null ||
    worktopMarkup === null ||
    hardwareMarkup === null ||
    hourlyRateCents === null ||
    preparationFeeCents === null
    ? null
    : { ...pricing, boardMarkup, worktopMarkup, hardwareMarkup, hourlyRateCents, preparationFeeCents }
}

const FILE_KEYS = ['settingsVersion', 'company', 'pricing', 'texts', 'pricesCheckedAt', 'lastQuoteNumber'] as const
const COMPANY_KEYS = ['name', 'address', 'email', 'phone', 'kvk', 'btwNumber', 'iban', 'logo'] as const
const PRICING_KEYS = Object.keys(PRICING_LIMITS)
const TEXT_KEYS = ['payment', 'delivery', 'notIncluded'] as const

function text(value: unknown, path: string, longest: number): string {
  const read = requireString(value, path)
  if (read.length > longest) {
    fail(`${path} must have at most ${longest} characters`)
  }
  return read
}

function decodeLogo(value: unknown): string | null {
  if (value === null) {
    return null
  }
  const logo = text(value, 'company.logo', LOGO_MAX_LENGTH)
  if (!LOGO.test(logo)) {
    fail('company.logo must be a PNG or JPEG picture')
  }
  return logo
}

function decodeCompany(raw: unknown): CompanyDetails {
  const record = requireRecord(raw, 'company')
  rejectUnknownKeys(record, 'company', COMPANY_KEYS)
  const line = (key: Exclude<(typeof COMPANY_KEYS)[number], 'logo' | 'address'>): string =>
    text(record[key], `company.${key}`, COMPANY_TEXT_LIMITS.line)
  return {
    name: line('name'),
    address: text(record.address, 'company.address', COMPANY_TEXT_LIMITS.address),
    email: line('email'),
    phone: line('phone'),
    kvk: line('kvk'),
    btwNumber: line('btwNumber'),
    iban: line('iban'),
    logo: decodeLogo(record.logo)
  }
}

function decodePricing(raw: unknown): PricingSettings {
  const record = requireRecord(raw, 'pricing')
  rejectUnknownKeys(record, 'pricing', PRICING_KEYS)
  const whole = (key: keyof PricingSettings): number => {
    const { min, max } = PRICING_LIMITS[key]
    const value = record[key]
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
      fail(`pricing.${key} must be a whole number from ${min} to ${max} (got ${show(value)})`)
    }
    return value
  }
  const optional = (key: (typeof MARKUP_FIELDS)[number]): number | null => (record[key] === null ? null : whole(key))
  return {
    boardMarkup: optional('boardMarkup'),
    worktopMarkup: optional('worktopMarkup'),
    hardwareMarkup: optional('hardwareMarkup'),
    hourlyRateCents: optional('hourlyRateCents'),
    preparationFeeCents: optional('preparationFeeCents'),
    roundingCents: whole('roundingCents'),
    btwBasisPoints: whole('btwBasisPoints'),
    validDays: whole('validDays')
  }
}

function decodeTexts(raw: unknown): StandardTexts {
  const record = requireRecord(raw, 'texts')
  rejectUnknownKeys(record, 'texts', TEXT_KEYS)
  return {
    payment: text(record.payment, 'texts.payment', COMPANY_TEXT_LIMITS.text),
    delivery: text(record.delivery, 'texts.delivery', COMPANY_TEXT_LIMITS.text),
    notIncluded: text(record.notIncluded, 'texts.notIncluded', COMPANY_TEXT_LIMITS.text)
  }
}

export function decodeCompanySettings(raw: unknown): CompanySettings {
  const record = requireRecord(raw, 'company settings')
  const { settingsVersion, pricesCheckedAt, lastQuoteNumber } = record
  if (typeof settingsVersion !== 'number' || !Number.isInteger(settingsVersion) || settingsVersion < 1) {
    fail(`settingsVersion must be a whole number from 1 (got ${show(settingsVersion)})`)
  }
  if (settingsVersion > COMPANY_SETTINGS_VERSION) {
    throw new NewerCompanySettingsError()
  }
  rejectUnknownKeys(record, '', FILE_KEYS)
  return {
    company: decodeCompany(record.company),
    pricing: decodePricing(record.pricing),
    texts: decodeTexts(record.texts),
    pricesCheckedAt: pricesCheckedAt === null ? null : requireDate(pricesCheckedAt, 'pricesCheckedAt'),
    lastQuoteNumber:
      lastQuoteNumber === null ? null : text(lastQuoteNumber, 'lastQuoteNumber', COMPANY_TEXT_LIMITS.number)
  }
}

export function parseCompanySettings(content: string): CompanySettings {
  let raw: unknown
  try {
    raw = JSON.parse(content)
  } catch (error) {
    fail(`not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  return decodeCompanySettings(raw)
}

export function serializeCompanySettings(settings: CompanySettings): string {
  const { company, pricing, texts, pricesCheckedAt, lastQuoteNumber } = settings
  return JSON.stringify(
    { settingsVersion: COMPANY_SETTINGS_VERSION, company, pricing, texts, pricesCheckedAt, lastQuoteNumber },
    null,
    2
  )
}
