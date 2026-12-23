import { parseNumberText } from '@core/numberText'

export function hundredthsFromText(text: string): number | null {
  const value = parseNumberText(text.trim().replace(/^(?:€|eur)\s*/i, '').replace(/\s*(?:€|euro?|uur|uren|hours?|ore)$/i, '').replace(/[.,][-–]+$/, ''))
  return value === null || value < 0 ? null : Math.round(Number((value * 100).toFixed(4)))
}

export function hundredthsAsText(hundredths: number, decimals: 'always' | 'when-needed'): string {
  const text = (hundredths / 100).toFixed(2).replace('.', ',')
  return decimals === 'always' ? text : text.replace(/0$/, '').replace(/,0?$/, '')
}
