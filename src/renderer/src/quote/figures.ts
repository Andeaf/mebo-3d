import type { CustomerAmounts, ProjectQuote, QuoteVersion } from '@core/customerQuote/types'
import type { QuoteOutcome } from '@core/customerQuote/outcome'
import { compareWithVersion, lastVersion, type VersionState } from '@core/customerQuote/versions'
import type { SceneDesign } from '@core/scene'

export interface CustomerFigures {
  readonly now: CustomerAmounts | null
  readonly saved: QuoteVersion | null
  readonly state: VersionState | null
  readonly concept: boolean
  readonly canSave: boolean
}

export const NO_FIGURES: CustomerFigures = { now: null, saved: null, state: null, concept: false, canSave: false }

export function customerFigures(
  outcome: QuoteOutcome | null,
  quote: ProjectQuote,
  scene: SceneDesign
): CustomerFigures {
  if (outcome === null) {
    return NO_FIGURES
  }
  const saved = lastVersion(quote)
  return {
    now: outcome.customer,
    saved,
    state: saved === null ? null : compareWithVersion(saved, outcome.customer, scene),
    concept: outcome.concept !== null,
    canSave: outcome.customer !== null && outcome.block === null
  }
}

export interface HeaderPrice {
  readonly inclCents: number | null
  readonly earlier: QuoteVersion | null
}

export function headerPrice({ now, saved }: CustomerFigures): HeaderPrice {
  return {
    inclCents: now?.inclCents ?? null,
    earlier: now !== null && saved !== null && saved.inclCents !== now.inclCents ? saved : null
  }
}

export type ChangeNote =
  | { readonly key: 'quote.changed.amount' | 'quote.changed.customer'; readonly cents: number }
  | { readonly key: 'quote.changed.lines' | 'quote.changed.design' | 'quote.changed.unknown' }

export function changeNote(figures: CustomerFigures, customerView: boolean): ChangeNote | null {
  const { now, saved, state } = figures
  if (saved === null || state === null || state === 'same') {
    return null
  }
  const amountDiffers = now !== null && now.inclCents !== saved.inclCents
  if (customerView) {
    return amountDiffers ? { key: 'quote.changed.customer', cents: now.inclCents } : null
  }
  switch (state) {
    case 'unknown':
      return { key: 'quote.changed.unknown' }
    case 'design-changed':
      return { key: 'quote.changed.design' }
    case 'amount-changed':
      return amountDiffers ? { key: 'quote.changed.amount', cents: now.inclCents } : { key: 'quote.changed.lines' }
  }
}
