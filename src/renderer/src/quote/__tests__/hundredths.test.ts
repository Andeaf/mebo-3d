import { describe, expect, it } from 'vitest'
import { hundredthsFromText } from '../hundredths'

describe('a typed amount or number of hours', () => {
  it.each([
    ['125', 12500],
    ['125,50', 12550],
    ['€ 125', 12500],
    ['€1.250,5', 125050],
    ['125 euro', 12500],
    ['125,-', 12500],
    ['€ 125,--', 12500],
    ['6 uur', 600],
    ['6,5 uur', 650]
  ])('reads %s', (text, hundredths) => {
    expect(hundredthsFromText(text)).toBe(hundredths)
  })

  it.each(['', '-5', 'zes', '€', '12 kg', '1,2,3'])('does not guess at %s', (text) => {
    expect(hundredthsFromText(text)).toBeNull()
  })
})
