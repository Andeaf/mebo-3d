import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join('src', 'renderer', 'src')

const files = readdirSync(ROOT, { recursive: true, encoding: 'utf-8' })
  .filter((name) => /\.tsx?$/.test(name) && !name.includes('__tests__'))
  .map((name) => ({
    name: relative('.', name).replaceAll('\\', '/'),
    source: readFileSync(join(ROOT, name), 'utf-8')
  }))

const using = (pattern: RegExp): readonly string[] =>
  files.filter(({ source }) => pattern.test(source)).map(({ name }) => name).sort()

describe('internal money', () => {
  it('is formatted in these files only', () => {
    expect(using(/from '[^']*internalMoney'/)).toEqual([
      'panels/PricePanel.tsx',
      'piece/PiecePricePanel.tsx',
      'quote/BuildUpStage.tsx',
      'shell/Header.tsx',
      'steps/PriceStep.tsx'
    ])
  })

  it('has one way to be written, next to the one for customer amounts', () => {
    expect(using(/style: 'currency'/)).toEqual(['internalMoney.ts', 'quote/words.ts'])
  })

  it('is read from the calculation in these files only', () => {
    expect(using(/\b(?:buildUpQuote|BuildUpQuote|BuildUpLine|BuildUpResult|CostCents)\b/)).toEqual([
      'quote/BuildUpStage.tsx'
    ])
    expect(using(/\b(?:quoteOutcome|QuoteOutcome)\b/)).toEqual([
      'quote/QuoteOutcomeContext.tsx',
      'quote/figures.ts',
      'quote/quoteWork.ts'
    ])
    expect(using(/\b(?:quoteForScene|quoteForDesign|useSceneQuote|SceneQuote|calculateQuote)\b/)).toEqual([
      'panels/PricePanel.tsx',
      'piece/PiecePricePanel.tsx',
      'shell/SceneQuoteContext.tsx',
      'steps/PriceStep.tsx'
    ])
    expect(using(/pricePerUnitEur|unitPriceEur/)).toEqual(['panels/PricePanel.tsx'])
  })
})
