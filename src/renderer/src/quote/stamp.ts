import type { CompanySettings } from '@core/companySettings'
import { dayOf } from '@core/customerQuote/days'
import type { ProjectQuote } from '@core/customerQuote/types'
import { lastVersion, nextQuoteNumber } from '@core/customerQuote/versions'

export interface NumberAndDate {
  readonly number: string
  readonly date: string
}

export function numberAndDate(
  quote: ProjectQuote,
  settings: Pick<CompanySettings, 'lastQuoteNumber'> | null,
  now: Date
): NumberAndDate {
  const saved = quote.editing ? null : lastVersion(quote)
  if (saved !== null) {
    return { number: saved.number, date: saved.date }
  }
  const date = quote.date ?? dayOf(now)
  return {
    number: quote.number ?? lastVersion(quote)?.number ?? nextQuoteNumber(settings?.lastQuoteNumber ?? null, Number(date.slice(0, 4))),
    date
  }
}
