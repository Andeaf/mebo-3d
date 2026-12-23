import { QUOTE_LIMITS, type ExtraLine } from '@core/customerQuote/types'

export interface RemovedExtra {
  readonly line: ExtraLine
  readonly index: number
}

const numberOf = ({ id }: ExtraLine): number => Number(id.slice('extra-'.length))

export function addExtra(extras: readonly ExtraLine[], removed: RemovedExtra | null): readonly ExtraLine[] {
  if (extras.length >= QUOTE_LIMITS.extras) {
    return extras
  }
  const used = removed === null ? extras : [...extras, removed.line]
  const highest = used.reduce((most, line) => Math.max(most, numberOf(line)), 0)
  return [...extras, { id: `extra-${highest + 1}`, description: '', cents: 0, withMarkup: true }]
}

export function removeExtra(
  extras: readonly ExtraLine[],
  id: string
): { readonly extras: readonly ExtraLine[]; readonly removed: RemovedExtra | null } {
  const index = extras.findIndex((line) => line.id === id)
  return index === -1
    ? { extras, removed: null }
    : { extras: extras.filter((line) => line.id !== id), removed: { line: extras[index], index } }
}

export function putExtraBack(extras: readonly ExtraLine[], { line, index }: RemovedExtra): readonly ExtraLine[] {
  return extras.length >= QUOTE_LIMITS.extras || extras.some(({ id }) => id === line.id)
    ? extras
    : [...extras.slice(0, index), line, ...extras.slice(index)]
}
