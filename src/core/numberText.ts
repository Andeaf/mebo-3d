const THOUSANDS = /^[1-9]\d{0,2}([.,]\d{3})+$/
const DECIMAL = /^(\d+[.,]?\d*|[.,]\d+)$/

function unsigned(text: string): string | null {
  const decimalAt = Math.max(text.lastIndexOf('.'), text.lastIndexOf(','))
  if (decimalAt === -1) {
    return /^\d+$/.test(text) ? text : null
  }
  if (text.includes('.') && text.includes(',')) {
    const whole = text.slice(0, decimalAt)
    const fraction = text.slice(decimalAt + 1)
    return !whole.includes(text[decimalAt]) && THOUSANDS.test(whole) && /^\d*$/.test(fraction)
      ? `${whole.replace(/[.,]/g, '')}.${fraction}`
      : null
  }
  if (THOUSANDS.test(text)) {
    return text.replace(/[.,]/g, '')
  }
  return DECIMAL.test(text) ? text.replace(',', '.') : null
}

export function parseNumberText(text: string): number | null {
  const compact = text.replace(/\s/g, '')
  const negative = compact.startsWith('-')
  const digits = unsigned(/^[+-]/.test(compact) ? compact.slice(1) : compact)
  if (digits === null) {
    return null
  }
  const value = Number(digits)
  if (!Number.isFinite(value)) {
    return null
  }
  return negative && value !== 0 ? -value : value
}

export type StepDirection = 1 | -1

export function stepNumber(
  value: number,
  direction: StepDirection,
  step: number,
  min: number,
  max: number
): number {
  const next = Math.round((value + direction * step) * 1000) / 1000
  return Math.min(max, Math.max(min, next))
}
