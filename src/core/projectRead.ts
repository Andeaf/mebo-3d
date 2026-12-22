export class ProjectParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProjectParseError'
  }
}

const SHOWN_LENGTH = 120
const MESSAGE_LENGTH = 2000

function shortened(text: string, length: number): string {
  return text.length <= length ? text : `${text.slice(0, length)}…`
}

export function fail(message: string): never {
  throw new ProjectParseError(shortened(message, MESSAGE_LENGTH))
}

export function show(value: unknown): string {
  if (typeof value === 'object' && value !== null) {
    return Array.isArray(value) ? 'a list' : 'an object'
  }
  return value === undefined ? 'nothing' : shortened(JSON.stringify(value), SHOWN_LENGTH)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function requireRecord(value: unknown, path: string): Record<string, unknown> {
  if (value === undefined) {
    fail(`${path} is missing`)
  }
  if (!isRecord(value)) {
    fail(`${path} must be an object (got ${show(value)})`)
  }
  return value
}

export function rejectUnknownKeys(
  record: Record<string, unknown>,
  path: string,
  known: readonly string[]
): void {
  for (const key of Object.keys(record)) {
    if (!known.includes(key)) {
      fail(`${path}${path === '' ? '' : '.'}${key} is not a known field`)
    }
  }
}

export function requireString(value: unknown, path: string): string {
  if (value === undefined) {
    fail(`${path} is missing`)
  }
  if (typeof value !== 'string') {
    fail(`${path} must be a string (got ${show(value)})`)
  }
  return value
}

export function requireBoolean(value: unknown, path: string): boolean {
  if (value === undefined) {
    fail(`${path} is missing`)
  }
  if (typeof value !== 'boolean') {
    fail(`${path} must be a boolean (got ${show(value)})`)
  }
  return value
}

export function requireDate(value: unknown, path: string): string {
  const text = requireString(value, path)
  if (Number.isNaN(Date.parse(text))) {
    fail(`${path} must be an ISO 8601 date (got ${show(text)})`)
  }
  return text
}

export function requireFiniteNumber(value: unknown, path: string): number {
  if (value === undefined) {
    fail(`${path} is missing`)
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`${path} must be a finite number (got ${show(value)})`)
  }
  return value
}

export function requireArray(value: unknown, path: string): readonly unknown[] {
  if (value === undefined) {
    fail(`${path} is missing`)
  }
  if (!Array.isArray(value)) {
    fail(`${path} must be an array (got ${show(value)})`)
  }
  return value
}

/** A string that must be one of a closed set; the match is returned, so no cast is needed. */
export function requireOneOf<T extends string>(value: unknown, path: string, allowed: readonly T[]): T {
  const text = requireString(value, path)
  const match = allowed.find((option) => option === text)
  if (match === undefined) {
    fail(`${path} must be one of ${allowed.join(', ')} (got ${show(text)})`)
  }
  return match
}
