import { fingerprint } from '../fingerprint'
import { writeScene } from '../project'
import type { SceneDesign } from '../scene'
import { addDays } from './days'
import { QUOTE_LIMITS, type CustomerAmounts, type ProjectQuote, type QuoteVersion } from './types'

export type VersionState = 'same' | 'design-changed' | 'amount-changed' | 'unknown'

const printed = new WeakMap<SceneDesign, string>()

export function designPrint(scene: SceneDesign): string {
  const known = printed.get(scene)
  if (known !== undefined) {
    return known
  }
  const print = fingerprint(writeScene(scene))
  printed.set(scene, print)
  return print
}

export function lastVersion({ versions }: ProjectQuote): QuoteVersion | null {
  return versions.at(-1) ?? null
}

export function compareWithVersion(
  version: QuoteVersion,
  now: CustomerAmounts | null,
  scene: SceneDesign
): VersionState {
  if (now === null) {
    return 'unknown'
  }
  const sameAmounts =
    now.exclCents === version.exclCents &&
    now.btwCents === version.btwCents &&
    now.btwBasisPoints === version.btwBasisPoints &&
    now.lines.length === version.lines.length &&
    now.lines.every(({ key, cents }) => version.lines.find((line) => line.key === key)?.cents === cents)
  if (!sameAmounts) {
    return 'amount-changed'
  }
  return designPrint(scene) === version.designPrint ? 'same' : 'design-changed'
}

export interface VersionStamp {
  readonly number: string
  readonly date: string
  readonly validDays: number
  readonly savedAt: string
  readonly concept: boolean
}

export function newVersion(
  quote: ProjectQuote,
  amounts: CustomerAmounts,
  scene: SceneDesign,
  { number, date, validDays, savedAt, concept }: VersionStamp
): QuoteVersion {
  return {
    ...amounts,
    version: quote.versions.length + 1,
    savedAt,
    concept,
    number,
    date,
    validUntil: addDays(date, validDays),
    customer: quote.customer,
    title: quote.title,
    note: quote.note,
    designPrint: designPrint(scene)
  }
}

export function withSavedVersion(quote: ProjectQuote, version: QuoteVersion): ProjectQuote {
  return { ...quote, number: version.number, editing: false, versions: [...quote.versions, version] }
}

const LAST_DIGITS = /(\d+)(\D*)$/

const DIGITS = /\d+/g

export function latestNumber(last: string | null, used: string): string {
  if (last === null || last.replace(DIGITS, '#') !== used.replace(DIGITS, '#')) {
    return used
  }
  const before = (last.match(DIGITS) ?? []).map(BigInt)
  const after = (used.match(DIGITS) ?? []).map(BigInt)
  const at = before.findIndex((value, index) => value !== after[index])
  return at !== -1 && after[at] < before[at] ? last : used
}

export function nextQuoteNumber(last: string | null, year: number): string {
  const next = numberAfter(last, year)
  return next.length <= QUOTE_LIMITS.number ? next : `${year}-001`
}

function numberAfter(last: string | null, year: number): string {
  if (last === null || last.trim() === '') {
    return `${year}-001`
  }
  const startsWith = /^(20\d{2})(?!\d)/.exec(last)
  const sameYear = startsWith === null || Number(startsWith[1]) >= year
  const current = sameYear ? last : `${year}${last.slice(4)}`
  const digits = LAST_DIGITS.exec(current)
  if (digits === null) {
    return `${current}-2`
  }
  if (digits.index === 0 && startsWith !== null && digits[1].length === 4) {
    return `${current}-001`
  }
  const width = digits[1].length
  const next = sameYear ? BigInt(digits[1]) + 1n : 1n
  return `${current.slice(0, digits.index)}${String(next).padStart(width, '0')}${digits[2]}`
}

const FILE_NAME_LENGTH = 110

export function quoteFileName(
  { number, customer, version, concept }: Pick<QuoteVersion, 'number' | 'customer' | 'version' | 'concept'>,
  words: { readonly quote: string; readonly version: string; readonly concept: string }
): string {
  const start = `${words.quote} ${number}`
  const end = [...(version > 1 ? [`${words.version} ${version}`] : []), ...(concept ? [words.concept] : [])]
  const room = FILE_NAME_LENGTH - [start, '', ...end].join(' - ').length
  const name = [...customer.name.trim()].slice(0, Math.max(0, room)).join('').trim()
  return [start, ...(name === '' ? [] : [name]), ...end].join(' - ')
}
