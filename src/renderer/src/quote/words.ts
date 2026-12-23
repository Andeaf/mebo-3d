import { formatDate, formatQuantity } from '../format'
import type { Language } from '@state/language'

const centsFormatter = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' })

export function formatCents(cents: number): string {
  return centsFormatter.format(cents / 100)
}

export function formatPercent(basisPoints: number): string {
  return formatQuantity(basisPoints / 100)
}

export function formatDay(day: string, language: Language): string {
  return formatDate(new Date(`${day}T12:00:00`), language)
}

const SHORT_LOCALES: Readonly<Record<Language, string>> = { nl: 'nl-NL', en: 'en-GB', ro: 'ro-RO' }

export function formatShortDay(day: string, language: Language): string {
  return new Intl.DateTimeFormat(SHORT_LOCALES[language], { day: 'numeric', month: 'short' }).format(
    new Date(`${day}T12:00:00`)
  )
}

export function withValues(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(/\{(\w+)\}/g, (placeholder, key: string) => values[key] ?? placeholder)
}
