import type { ApplianceKind } from '../catalog/parts'
import {
  fail,
  rejectUnknownKeys,
  requireArray,
  requireBoolean,
  requireDate,
  requireOneOf,
  requireRecord,
  requireString,
  show
} from '../projectRead'
import { isDay } from './days'
import {
  PRESENTATIONS,
  QUOTE_LIMITS,
  type CustomerLine,
  type ExtraLine,
  type Installation,
  type NotIncluded,
  type ProjectQuote,
  type QuoteCustomer,
  type QuoteVersion
} from './types'

const APPLIANCES: readonly ApplianceKind[] = ['sink', 'tap', 'oven', 'hob', 'fridge', 'dishwasher']
const NOT_INCLUDED: readonly NotIncluded[] = [...APPLIANCES, 'installation']
const INSTALLATIONS: readonly Installation['type'][] = ['none', 'hours', 'amount']
const EXTRA_ID = /^extra-\d{1,9}$/
const LONGEST_LINE_TEXT = 4000
const LARGEST_TOTAL_CENTS = 1_000_000_000_000
const LARGEST_BASIS_POINTS = 10_000

const QUOTE_KEYS = [
  'customer',
  'number',
  'date',
  'title',
  'note',
  'installation',
  'extras',
  'suppliedAppliances',
  'presentation',
  'editing',
  'versions'
] as const
const CUSTOMER_KEYS = ['name', 'address', 'email'] as const
const INSTALLATION_KEYS = {
  none: ['type'],
  hours: ['type', 'hundredths'],
  amount: ['type', 'cents']
} as const
const EXTRA_KEYS = ['id', 'description', 'cents', 'withMarkup'] as const
const LINE_KEYS = ['key', 'name', 'size', 'material', 'cents'] as const
const VERSION_KEYS = [
  'version',
  'savedAt',
  'concept',
  'number',
  'date',
  'validUntil',
  'customer',
  'title',
  'note',
  'presentation',
  'lines',
  'notIncluded',
  'exclCents',
  'btwBasisPoints',
  'btwCents',
  'inclCents',
  'designPrint'
] as const

function text(value: unknown, path: string, longest: number): string {
  const read = requireString(value, path)
  if (read.length > longest) {
    fail(`${path} must have at most ${longest} characters`)
  }
  return read
}

function whole(value: unknown, path: string, max: number, min = 0): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    fail(`${path} must be a whole number from ${min} to ${max} (got ${show(value)})`)
  }
  return value
}

function day(value: unknown, path: string): string {
  const read = requireString(value, path)
  if (!isDay(read)) {
    fail(`${path} must be a date like 2026-12-23 (got ${show(read)})`)
  }
  return read
}

function distinct<T extends string>(value: unknown, path: string, allowed: readonly T[]): readonly T[] {
  const read = requireArray(value, path).map((entry, index) => requireOneOf(entry, `${path}[${index}]`, allowed))
  if (new Set(read).size !== read.length) {
    fail(`${path} has the same value twice`)
  }
  return read
}

function decodeCustomer(raw: unknown, path: string): QuoteCustomer {
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, CUSTOMER_KEYS)
  return {
    name: text(record.name, `${path}.name`, QUOTE_LIMITS.name),
    address: text(record.address, `${path}.address`, QUOTE_LIMITS.address),
    email: text(record.email, `${path}.email`, QUOTE_LIMITS.email)
  }
}

function decodeInstallation(raw: unknown, path: string): Installation {
  const record = requireRecord(raw, path)
  const type = requireOneOf(record.type, `${path}.type`, INSTALLATIONS)
  rejectUnknownKeys(record, path, INSTALLATION_KEYS[type])
  switch (type) {
    case 'none':
      return { type }
    case 'hours':
      return { type, hundredths: whole(record.hundredths, `${path}.hundredths`, QUOTE_LIMITS.hundredths) }
    case 'amount':
      return { type, cents: whole(record.cents, `${path}.cents`, QUOTE_LIMITS.cents) }
  }
}

function decodeExtra(raw: unknown, path: string): ExtraLine {
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, EXTRA_KEYS)
  const id = requireString(record.id, `${path}.id`)
  if (!EXTRA_ID.test(id)) {
    fail(`${path}.id must be extra-<number> (got ${show(id)})`)
  }
  return {
    id,
    description: text(record.description, `${path}.description`, QUOTE_LIMITS.description),
    cents: whole(record.cents, `${path}.cents`, QUOTE_LIMITS.cents),
    withMarkup: requireBoolean(record.withMarkup, `${path}.withMarkup`)
  }
}

function decodeLine(raw: unknown, path: string, priced: boolean): CustomerLine {
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, LINE_KEYS)
  if (!priced && record.cents !== null) {
    fail(`${path}.cents must be null on a quote with one price`)
  }
  return {
    key: text(record.key, `${path}.key`, QUOTE_LIMITS.number),
    name: text(record.name, `${path}.name`, LONGEST_LINE_TEXT),
    size: text(record.size, `${path}.size`, LONGEST_LINE_TEXT),
    material: text(record.material, `${path}.material`, LONGEST_LINE_TEXT),
    cents: priced ? whole(record.cents, `${path}.cents`, LARGEST_TOTAL_CENTS) : null
  }
}

function decodeVersion(raw: unknown, path: string, number: number): QuoteVersion {
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, VERSION_KEYS)
  if (record.version !== number) {
    fail(`${path}.version must be ${number} (got ${show(record.version)})`)
  }
  const presentation = requireOneOf(record.presentation, `${path}.presentation`, PRESENTATIONS)
  const lines = requireArray(record.lines, `${path}.lines`).map((line, index) =>
    decodeLine(line, `${path}.lines[${index}]`, presentation === 'per-line')
  )
  const exclCents = whole(record.exclCents, `${path}.exclCents`, LARGEST_TOTAL_CENTS)
  const btwCents = whole(record.btwCents, `${path}.btwCents`, LARGEST_TOTAL_CENTS)
  const inclCents = whole(record.inclCents, `${path}.inclCents`, 2 * LARGEST_TOTAL_CENTS)
  if (presentation === 'per-line' && lines.reduce((sum, line) => sum + (line.cents ?? 0), 0) !== exclCents) {
    fail(`${path}.lines do not add up to exclCents`)
  }
  if (exclCents + btwCents !== inclCents) {
    fail(`${path}.exclCents and btwCents do not add up to inclCents`)
  }
  return {
    version: number,
    savedAt: requireDate(record.savedAt, `${path}.savedAt`),
    concept: requireBoolean(record.concept, `${path}.concept`),
    number: text(record.number, `${path}.number`, QUOTE_LIMITS.number),
    date: day(record.date, `${path}.date`),
    validUntil: day(record.validUntil, `${path}.validUntil`),
    customer: decodeCustomer(record.customer, `${path}.customer`),
    title: text(record.title, `${path}.title`, QUOTE_LIMITS.title),
    note: text(record.note, `${path}.note`, QUOTE_LIMITS.note),
    presentation,
    lines,
    notIncluded: distinct(record.notIncluded, `${path}.notIncluded`, NOT_INCLUDED),
    exclCents,
    btwBasisPoints: whole(record.btwBasisPoints, `${path}.btwBasisPoints`, LARGEST_BASIS_POINTS),
    btwCents,
    inclCents,
    designPrint: text(record.designPrint, `${path}.designPrint`, QUOTE_LIMITS.number)
  }
}

function list(value: unknown, path: string, max: number): readonly unknown[] {
  const read = requireArray(value, path)
  if (read.length > max) {
    fail(`${path} must have at most ${max} entries (got ${read.length})`)
  }
  return read
}

export function decodeProjectQuote(raw: unknown): ProjectQuote {
  const path = 'quote'
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, QUOTE_KEYS)
  const extras = list(record.extras, `${path}.extras`, QUOTE_LIMITS.extras).map((extra, index) =>
    decodeExtra(extra, `${path}.extras[${index}]`)
  )
  if (new Set(extras.map(({ id }) => id)).size !== extras.length) {
    fail(`${path}.extras has the same id twice`)
  }
  const versions = list(record.versions, `${path}.versions`, QUOTE_LIMITS.versions).map((version, index) =>
    decodeVersion(version, `${path}.versions[${index}]`, index + 1)
  )
  const editing = requireBoolean(record.editing, `${path}.editing`)
  if (!editing && versions.length === 0) {
    fail(`${path}.editing must be true when no version was saved`)
  }
  return {
    customer: decodeCustomer(record.customer, `${path}.customer`),
    number: record.number === null ? null : text(record.number, `${path}.number`, QUOTE_LIMITS.number),
    date: record.date === null ? null : day(record.date, `${path}.date`),
    title: text(record.title, `${path}.title`, QUOTE_LIMITS.title),
    note: text(record.note, `${path}.note`, QUOTE_LIMITS.note),
    installation: decodeInstallation(record.installation, `${path}.installation`),
    extras,
    suppliedAppliances: distinct(record.suppliedAppliances, `${path}.suppliedAppliances`, APPLIANCES),
    presentation: requireOneOf(record.presentation, `${path}.presentation`, PRESENTATIONS),
    editing,
    versions
  }
}

function writeCustomer({ name, address, email }: QuoteCustomer): QuoteCustomer {
  return { name, address, email }
}

function writeInstallation(installation: Installation): Installation {
  switch (installation.type) {
    case 'none':
      return { type: 'none' }
    case 'hours':
      return { type: 'hours', hundredths: installation.hundredths }
    case 'amount':
      return { type: 'amount', cents: installation.cents }
  }
}

export function writeProjectQuote(quote: ProjectQuote): ProjectQuote {
  return {
    customer: writeCustomer(quote.customer),
    number: quote.number,
    date: quote.date,
    title: quote.title,
    note: quote.note,
    installation: writeInstallation(quote.installation),
    extras: quote.extras.map(({ id, description, cents, withMarkup }) => ({ id, description, cents, withMarkup })),
    suppliedAppliances: [...quote.suppliedAppliances],
    presentation: quote.presentation,
    editing: quote.editing,
    versions: quote.versions.map((version) => ({
      version: version.version,
      savedAt: version.savedAt,
      concept: version.concept,
      number: version.number,
      date: version.date,
      validUntil: version.validUntil,
      customer: writeCustomer(version.customer),
      title: version.title,
      note: version.note,
      presentation: version.presentation,
      lines: version.lines.map(({ key, name, size, material, cents }) => ({ key, name, size, material, cents })),
      notIncluded: [...version.notIncluded],
      exclCents: version.exclCents,
      btwBasisPoints: version.btwBasisPoints,
      btwCents: version.btwCents,
      inclCents: version.inclCents,
      designPrint: version.designPrint
    }))
  }
}

function within(value: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : 0
}

function clampInstallation(installation: Installation): Installation {
  switch (installation.type) {
    case 'none':
      return installation
    case 'hours':
      return { type: 'hours', hundredths: within(installation.hundredths, QUOTE_LIMITS.hundredths) }
    case 'amount':
      return { type: 'amount', cents: within(installation.cents, QUOTE_LIMITS.cents) }
  }
}

export function clampProjectQuote(quote: ProjectQuote): ProjectQuote {
  const { customer } = quote
  const number = quote.number?.trim().slice(0, QUOTE_LIMITS.number) ?? ''
  return {
    ...quote,
    customer: {
      name: customer.name.slice(0, QUOTE_LIMITS.name),
      address: customer.address.slice(0, QUOTE_LIMITS.address),
      email: customer.email.slice(0, QUOTE_LIMITS.email)
    },
    number: number === '' ? null : number,
    date: quote.date !== null && isDay(quote.date) ? quote.date : null,
    title: quote.title.slice(0, QUOTE_LIMITS.title),
    note: quote.note.slice(0, QUOTE_LIMITS.note),
    installation: clampInstallation(quote.installation),
    extras: quote.extras.slice(0, QUOTE_LIMITS.extras).map((extra) => ({
      ...extra,
      description: extra.description.slice(0, QUOTE_LIMITS.description),
      cents: within(extra.cents, QUOTE_LIMITS.cents)
    })),
    suppliedAppliances: APPLIANCES.filter((kind) => quote.suppliedAppliances.includes(kind))
  }
}
