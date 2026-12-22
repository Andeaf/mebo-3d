export type PriceListProblem =
  | {
      readonly kind: 'decimal-comma'
      readonly line: number
      readonly found: string
      readonly suggestion: string
    }
  | { readonly kind: 'invalid-json' }

export class PriceListError extends Error {
  constructor(readonly problem: PriceListProblem) {
    super(problem.kind)
    this.name = 'PriceListError'
  }
}

const NUMBER = String.raw`-?(?:\d+(?:[.,]\d+)*)?,\d+(?:[.,]\d+)*`
const STRING_WITH_VALUE = new RegExp(
  String.raw`"((?:[^"\\\r\n]|\\.)*)"(?:\s*:\s*(?:(${NUMBER})(?=\s*(?:[,}\]]|$)|\s*[\r\n])|("${NUMBER}")))?|"`,
  'g'
)
const NUMBER_KEYS: readonly string[] = ['pricePerUnitEur', 'thicknessMm']

function withDecimalPoint(found: string): string {
  const digits = found.replaceAll('"', '')
  const last = Math.max(digits.lastIndexOf(','), digits.lastIndexOf('.'))
  const separator = digits.charAt(last)
  if (digits.indexOf(separator) !== last) {
    return digits.replace(/[.,]/g, '')
  }
  const whole = digits.slice(0, last).replace(/[.,]/g, '')
  return `${/\d/.test(whole) ? whole : `${whole}0`}.${digits.slice(last + 1)}`
}

export function findDecimalComma(text: string): PriceListProblem | null {
  for (const match of text.matchAll(STRING_WITH_VALUE)) {
    const [whole, key, bare, quoted] = match
    if (key === undefined) {
      return null
    }
    const found = bare ?? (NUMBER_KEYS.includes(key) ? quoted : undefined)
    if (found !== undefined) {
      const at = match.index + whole.length - found.length
      return {
        kind: 'decimal-comma',
        line: text.slice(0, at).split('\n').length,
        found,
        suggestion: withDecimalPoint(found)
      }
    }
  }
  return null
}
