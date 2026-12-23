import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const FOLDER = 'src/core/quoteDocument'
const FILES = [...readdirSync(FOLDER).map((name) => join(FOLDER, name)), 'src/main/quotePdf.ts']
const INTERNAL = /(?:^|\/)(?:materials|pricing|scenePricing|companySettings|customerQuote\/(?:buildUp|outcome))$/

function importsOf(source: string): readonly string[] {
  return [...source.matchAll(/(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"]([^'"]+)['"]/g)].map(([, path]) => path)
}

const internalImports = (source: string): readonly string[] => importsOf(source).filter((path) => INTERNAL.test(path))

describe('the imports of the document', () => {
  it('finds a forbidden import in every form', () => {
    for (const source of [
      "import { x } from '../companySettings'",
      "import type { x } from '@core/materials'",
      "import {\n  x\n} from '../customerQuote/buildUp'",
      "export * from '../scenePricing'",
      "const x = await import('../pricing')"
    ]) {
      expect(internalImports(source)).toHaveLength(1)
    }
  })

  it('allows what the customer may see', () => {
    expect(internalImports("import { x } from '../companyDetails'\nimport { y } from '../worktop'")).toEqual([])
  })

  it.each(FILES)('%s knows no prices, settings or build-up', (file) => {
    const source = readFileSync(file, 'utf-8')
    expect(internalImports(source)).toEqual([])
  })

  it('reads every file of the document', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(6)
  })
})
