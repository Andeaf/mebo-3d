import type { ApplianceKind } from '../catalog/parts'

export interface QuoteCustomer {
  readonly name: string
  readonly address: string
  readonly email: string
}

export type Installation =
  | { readonly type: 'none' }
  | { readonly type: 'hours'; readonly hundredths: number }
  | { readonly type: 'amount'; readonly cents: number }

export interface ExtraLine {
  readonly id: string
  readonly description: string
  readonly cents: number
  readonly withMarkup: boolean
}

export type Presentation = 'per-line' | 'one-price'
export const PRESENTATIONS: readonly Presentation[] = ['per-line', 'one-price']

export type NotIncluded = ApplianceKind | 'installation'

export interface CustomerLine {
  readonly key: string
  readonly name: string
  readonly size: string
  readonly material: string
  readonly cents: number | null
}

export interface CustomerAmounts {
  readonly presentation: Presentation
  readonly lines: readonly CustomerLine[]
  readonly notIncluded: readonly NotIncluded[]
  readonly exclCents: number
  readonly btwBasisPoints: number
  readonly btwCents: number
  readonly inclCents: number
}

export interface QuoteVersion extends CustomerAmounts {
  readonly version: number
  readonly savedAt: string
  readonly concept: boolean
  readonly number: string
  readonly date: string
  readonly validUntil: string
  readonly customer: QuoteCustomer
  readonly title: string
  readonly note: string
  readonly designPrint: string
}

export interface ProjectQuote {
  readonly customer: QuoteCustomer
  readonly number: string | null
  readonly date: string | null
  readonly title: string
  readonly note: string
  readonly installation: Installation
  readonly extras: readonly ExtraLine[]
  readonly suppliedAppliances: readonly ApplianceKind[]
  readonly presentation: Presentation
  readonly editing: boolean
  readonly versions: readonly QuoteVersion[]
}

export const QUOTE_LIMITS = {
  extras: 30,
  versions: 50,
  description: 200,
  name: 200,
  address: 500,
  email: 200,
  number: 60,
  title: 200,
  note: 2000,
  cents: 100_000_000,
  hundredths: 100_000
} as const

export function createEmptyQuote(): ProjectQuote {
  return {
    customer: { name: '', address: '', email: '' },
    number: null,
    date: null,
    title: '',
    note: '',
    installation: { type: 'none' },
    extras: [],
    suppliedAppliances: [],
    presentation: 'per-line',
    editing: true,
    versions: []
  }
}
