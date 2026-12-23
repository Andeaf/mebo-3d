import {
  filledPricing,
  missingSettings,
  type CompanySettings,
  type MissingSetting
} from '../companySettings'
import type { PriceDatabase } from '../materials'
import type { SceneDesign } from '../scene'
import { buildUpQuote, customerQuoteOf, type BuildUpQuote, type QuoteNames, type UnknownMaterial } from './buildUp'
import { QUOTE_LIMITS, type CustomerAmounts, type ProjectQuote } from './types'

export type QuoteBlock =
  | { readonly kind: 'settings'; readonly missing: readonly MissingSetting[] }
  | { readonly kind: 'settings-unavailable' }
  | { readonly kind: 'prices' }
  | { readonly kind: 'no-cabinets' }
  | { readonly kind: 'unknown-materials'; readonly materials: readonly UnknownMaterial[] }
  | { readonly kind: 'too-many-versions' }
  | { readonly kind: 'nameless-extra' }

export interface ConceptReasons {
  readonly pricesUnchecked: boolean
  readonly exampleMaterials: readonly string[]
}

export interface QuoteOutcome {
  readonly buildUp: BuildUpQuote | null
  readonly customer: CustomerAmounts | null
  readonly block: QuoteBlock | null
  readonly concept: ConceptReasons | null
}

function blockOf({ versions, extras }: ProjectQuote): QuoteBlock | null {
  if (versions.length >= QUOTE_LIMITS.versions) {
    return { kind: 'too-many-versions' }
  }
  return extras.some(({ description }) => description.trim() === '') ? { kind: 'nameless-extra' } : null
}

const blocked = (block: QuoteBlock): QuoteOutcome => ({ buildUp: null, customer: null, block, concept: null })

export function quoteOutcome(
  scene: SceneDesign,
  db: PriceDatabase | null,
  quote: ProjectQuote,
  settings: CompanySettings | null,
  names: QuoteNames
): QuoteOutcome {
  if (settings === null) {
    return blocked({ kind: 'settings-unavailable' })
  }
  const pricing = filledPricing(settings.pricing)
  const missing = missingSettings(settings)
  if (pricing === null || missing.length > 0) {
    return blocked({ kind: 'settings', missing })
  }
  if (db === null) {
    return blocked({ kind: 'prices' })
  }
  const result = buildUpQuote(scene, db, quote, pricing, names)
  if (result.status === 'no-cabinets') {
    return blocked({ kind: 'no-cabinets' })
  }
  if (result.status === 'unknown-materials') {
    return blocked({ kind: 'unknown-materials', materials: result.materials })
  }
  const pricesUnchecked = settings.pricesCheckedAt === null
  const { buildUp, exampleMaterials } = result
  return {
    buildUp,
    customer: customerQuoteOf(buildUp, quote.presentation),
    block: blockOf(quote),
    concept: pricesUnchecked || exampleMaterials.length > 0 ? { pricesUnchecked, exampleMaterials } : null
  }
}
