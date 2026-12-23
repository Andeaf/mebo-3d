import type { NotIncluded } from '../customerQuote/types'
import type { WallId } from '../room'

export interface QuoteWords {
  readonly language: string
  readonly quote: string
  readonly number: string
  readonly version: string
  readonly date: string
  readonly validUntil: string
  readonly kvk: string
  readonly btwNumber: string
  readonly iban: string
  readonly months: readonly string[]
  readonly pageOf: string
  readonly concept: string
  readonly conceptNote: string
  readonly frontView: Readonly<Record<WallId | 'free', string>>
  readonly heightFromFloor: string
  readonly heightWithPlinth: string
  readonly heightWithoutWorktop: string
  readonly hingeSide: string
  readonly numbersBelong: string
  readonly sizesInMm: string
  readonly columns: {
    readonly number: string
    readonly description: string
    readonly size: string
    readonly material: string
    readonly amount: string
  }
  readonly sizeNote: string
  readonly sizeNotePlinth: string
  readonly exclBtw: string
  readonly btw: string
  readonly inclBtw: string
  readonly notIncluded: string
  readonly notIncludedNames: Readonly<Record<NotIncluded, string>>
  readonly payment: string
  readonly delivery: string
  readonly note: string
  readonly agreement: string
  readonly signedBy: string
  readonly signedOn: string
  readonly signature: string
}
