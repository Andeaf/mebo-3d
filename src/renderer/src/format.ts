import type { Language } from '@state/language'

const eurFormatter = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' })
const quantityFormatter = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 })

export function formatEur(value: number): string {
  return eurFormatter.format(value)
}

const DATE_LOCALES: Record<Language, string> = { nl: 'nl-NL', en: 'en-GB', ro: 'ro-RO' }

export function formatDateTime(iso: string, language: Language): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[language], { dateStyle: 'long', timeStyle: 'short' }).format(
    new Date(iso)
  )
}

export function formatDate(date: Date, language: Language): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[language], { dateStyle: 'long' }).format(date)
}

export function formatShortDate(iso: string, language: Language): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[language], { dateStyle: 'medium' }).format(new Date(iso))
}

export function formatQuantity(value: number): string {
  return quantityFormatter.format(value)
}
