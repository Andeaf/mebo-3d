import { describe, expect, it } from 'vitest'
import { parseNumberText, stepNumber } from '@core/numberText'

describe('parseNumberText', () => {
  it.each<[string, number]>([
    ['600', 600],
    ['0', 0],
    ['0650', 650],
    [' 600 ', 600],
    ['+600', 600],
    ['-600', -600],
    ['- 600', -600],
    ['600,5', 600.5],
    ['600.5', 600.5],
    ['12,5', 12.5],
    ['12.25', 12.25],
    ['0.125', 0.125],
    ['0,125', 0.125],
    ['0.200', 0.2],
    ['012.500', 12.5],
    ['1234.567', 1234.567],
    ['1.2000', 1.2],
    ['.5', 0.5],
    [',5', 0.5],
    ['5.', 5],
    ['5,', 5],
    ['1.200', 1200],
    ['1,200', 1200],
    ['1.250', 1250],
    ['999.999', 999999],
    ['-1.200', -1200],
    ['-1.200,5', -1200.5],
    ['1.200,5', 1200.5],
    ['1,200.5', 1200.5],
    ['1.200,500', 1200.5],
    ['1.200.000', 1200000],
    ['1,200,000', 1200000],
    ['1.200.000,25', 1200000.25],
    ['1 200', 1200],
    ['1\u00a0200', 1200],
    ['1\u202f200,5', 1200.5]
  ])('reads %j as %d', (text, value) => {
    expect(parseNumberText(text)).toBe(value)
  })

  it.each([
    '',
    '   ',
    'abc',
    '-',
    '+',
    '.',
    ',',
    '-.',
    '--5',
    '5-',
    '1e3',
    '0x10',
    'Infinity',
    'NaN',
    '600mm',
    '60a',
    '1.2.3',
    '1..200',
    '1.20.000',
    '0.200.000',
    '1234.567.890',
    '1.200.00',
    '1,200,5',
    '12.34,5',
    '1234.567,8',
    '1.200,5,5',
    '1.200,5.5',
    '.,5',
    '9'.repeat(400)
  ])('refuses %j', (text) => {
    expect(parseNumberText(text)).toBeNull()
  })

  it('reads minus zero as plain zero', () => {
    expect(Object.is(parseNumberText('-0'), 0)).toBe(true)
  })

  it('reads back every whole number it is shown as', () => {
    for (const value of [-4000, -1200, -1, 0, 1, 96, 999, 1000, 1200, 4000]) {
      expect(parseNumberText(String(value))).toBe(value)
    }
  })
})

describe('stepNumber', () => {
  it('moves by the given step within the limits', () => {
    expect(stepNumber(600, 1, 10, 300, 1200)).toBe(610)
    expect(stepNumber(600, -1, 10, 300, 1200)).toBe(590)
    expect(stepNumber(600, 1, 1, 300, 1200)).toBe(601)
    expect(stepNumber(600, -1, 1, 300, 1200)).toBe(599)
    expect(stepNumber(0, -1, 10, -2000, 2000)).toBe(-10)
  })

  it('stops at the limits and returns to them from outside', () => {
    expect(stepNumber(1195, 1, 10, 300, 1200)).toBe(1200)
    expect(stepNumber(1200, 1, 10, 300, 1200)).toBe(1200)
    expect(stepNumber(300, -1, 10, 300, 1200)).toBe(300)
    expect(stepNumber(5, 1, 10, 300, 1200)).toBe(300)
    expect(stepNumber(9999, -1, 10, 300, 1200)).toBe(1200)
  })

  it('keeps the fraction and does not go to round tens', () => {
    expect(stepNumber(1234.5, 1, 10, 300, 4000)).toBe(1244.5)
    expect(stepNumber(1234.5, -1, 1, 300, 4000)).toBe(1233.5)
    expect(stepNumber(542.7, 1, 10, 100, 4000)).toBe(552.7)
    expect(stepNumber(64.1, 1, 10, 0, 4000)).toBe(74.1)
  })
})
