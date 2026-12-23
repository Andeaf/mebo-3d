const eurFormatter = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' })

export function formatInternalEur(value: number): string {
  return eurFormatter.format(value)
}
