import { afterEach, describe, expect, it, vi } from 'vitest'
import { quoteGroups } from '@core/customerQuote/order'
import { euros, longDate, percentage, quoteHtml } from '@core/quoteDocument/html'
import type { QuoteDocument } from '@core/quoteDocument/types'
import {
  bigKitchenScene,
  EXAMPLE_PRICES,
  freeStandingScene,
  materialIdsOf,
  openPieceScene,
  PIXEL,
  sampleDocument
} from '../../../../core/__tests__/quoteDocumentFixtures'
import { quoteWords } from '../../i18n/quoteDocument'
import { takeDesignPicture } from '../../viewport/designPicture'
import { renderQuoteDocument } from '../renderQuoteDocument'

vi.mock('../../viewport/designPicture', () => ({ takeDesignPicture: vi.fn() }))

const htmlOf = (document: QuoteDocument): string => quoteHtml(document, quoteWords)
const bodyOf = (html: string): string => html.slice(html.indexOf('<body>'))
const count = (text: string, part: string): number => text.split(part).length - 1
const headings = (html: string): readonly string[] => [...html.matchAll(/<h3>([^<]*)<\/h3>/g)].map(([, text]) => text)

function rowsOf(html: string): readonly string[] {
  return [...html.slice(html.indexOf('<tbody>'), html.indexOf('</tbody>')).matchAll(/<tr>(.*?)<\/tr>/g)].map(([, row]) => row)
}

describe('texts on the quote', () => {
  it('writes amounts, percentages and dates in Dutch', () => {
    expect([0, 5, 99_999, 199_500, 100_000_000].map(euros)).toEqual([
      '€ 0,00',
      '€ 0,05',
      '€ 999,99',
      '€ 1.995,00',
      '€ 1.000.000,00'
    ])
    expect([2100, 900, 2125, 0].map(percentage)).toEqual(['21', '9', '21,25', '0'])
    expect(longDate('2027-01-02', quoteWords.months)).toBe('2 januari 2027')
  })
})

describe('the page of the quote', () => {
  const html = htmlOf(sampleDocument())

  it('has the company, the customer, the dates, every line and the totals', () => {
    for (const text of [
      'Voorbeeldbedrijf',
      'KvK: 00000000',
      'Btw-nummer: NL000000000B00',
      'Testklant',
      'Teststraat 2',
      '2026-014',
      '23 december 2026',
      '22 januari 2027',
      'Keuken voor het voorbeeldhuis',
      'Kast voor spoelbak',
      '€ 1.995,00',
      'Btw 21%',
      '€ 418,95',
      '€ 2.413,95',
      'Spoelbak, kraan',
      'De hoogte is zonder plint.',
      'Voor akkoord',
      'Handtekening'
    ]) {
      expect(html).toContain(text)
    }
    expect(rowsOf(html)).toHaveLength(10)
  })

  it('has only the number as its title and no other metadata', () => {
    expect(html).toContain('<title>2026-014</title>')
    expect(html).not.toMatch(/<meta name=/)
  })

  it('lets only its own pictures in', () => {
    expect(html).toContain("default-src 'none'; style-src 'unsafe-inline'; img-src data:")
    expect([...html.matchAll(/src="([^"]*)"/g)].map(([, source]) => source)).toEqual([PIXEL])
    expect(html).not.toMatch(/<script|url\(|\shref=/)
  })

  it('has the same numbers in the front view and in front of the lines', () => {
    for (const scene of [bigKitchenScene(), freeStandingScene()]) {
      const document = sampleDocument({ scene })
      const drawn = [...htmlOf(document).matchAll(/font-weight="600">(\d+)<\/text>/g)].map(([, number]) => Number(number))
      const ids = quoteGroups(scene).flatMap(({ cabinets }) => cabinets.map(({ id }) => id))
      expect(drawn).toHaveLength(ids.length)
      expect(drawn.map((number) => document.quote.lines[number - 1].key).sort()).toEqual([...ids].sort())
      const rows = rowsOf(htmlOf(document))
      drawn.forEach((number) => expect(rows[number - 1]).toMatch(new RegExp(`^<td>${number}</td>`)))
    }
  })

  it.each([
    ['the kitchen', sampleDocument()],
    ['thirty cabinets', sampleDocument({ scene: bigKitchenScene() })],
    ['a wardrobe', sampleDocument({ scene: openPieceScene() })],
    ['a concept on example prices', sampleDocument({ prices: EXAMPLE_PRICES, version: { concept: true } })]
  ])('names no material id, no cabinet id and no example price: %s', (_name, document) => {
    const text = htmlOf(document)
    expect(text).toContain('Front saliegroen 18 mm</td>')
    for (const id of [...materialIdsOf(document.scene), ...document.scene.cabinets.map(({ id }) => id)]) {
      expect(text).not.toMatch(new RegExp(`${id}(?![0-9])`))
    }
    expect(text).not.toMatch(/voorbeeldprijs|cab-\d|panel-\d/i)
  })
})

describe('one price', () => {
  const html = htmlOf(sampleDocument({ quote: { presentation: 'one-price' } }))

  it('keeps the lines and shows only the three totals', () => {
    expect(rowsOf(html)).toHaveLength(10)
    expect([...bodyOf(html).matchAll(/€ [\d.,]+/g)].map(([amount]) => amount)).toEqual([
      '€ 1.995,00',
      '€ 418,95',
      '€ 2.413,95'
    ])
    expect(html).not.toContain('>Bedrag<')
  })
})

describe('a concept', () => {
  it('says so on every page, without naming materials', () => {
    const html = htmlOf(sampleDocument({ version: { concept: true } }))
    expect(html).toContain('<div class="watermark"><span>CONCEPT</span></div>')
    expect(html).toMatch(/\.watermark \{ position: fixed/)
    expect(bodyOf(html)).toContain('Concept: prijzen zijn niet definitief')
    expect(html).toMatch(/@bottom-left \{[^}]*Concept/)
  })

  it('is not mentioned on a final quote', () => {
    expect(htmlOf(sampleDocument())).not.toMatch(/>CONCEPT<|Concept: |prijzen zijn niet/)
  })
})

describe('what is empty or missing', () => {
  it('leaves out the headings of empty texts', () => {
    const base = sampleDocument()
    const html = htmlOf({
      ...base,
      texts: { payment: ' ', delivery: '\n', notIncluded: '' },
      quote: { ...base.quote, notIncluded: [], note: '  ', title: '' }
    })
    expect(headings(html)).toEqual(['Vooraanzicht achterwand', 'Voor akkoord'])
    expect(html).not.toContain('<h2>')
  })

  it('puts the company name in the place of a missing logo', () => {
    const base = sampleDocument()
    expect(count(bodyOf(htmlOf(base)), 'Voorbeeldbedrijf')).toBe(1)
    expect(htmlOf(base)).toContain('<p class="company-name">Voorbeeldbedrijf</p>')
    const withLogo = htmlOf({ ...base, company: { ...base.company, logo: PIXEL } })
    expect(withLogo).toContain(`<img class="logo" src="${PIXEL}"`)
    expect(withLogo).not.toContain('<p class="company-name">')
    expect(count(bodyOf(withLogo), 'Voorbeeldbedrijf')).toBe(1)
  })

  it('names the version from the second one on', () => {
    expect(htmlOf(sampleDocument())).not.toContain('Versie')
    expect(htmlOf(sampleDocument({ version: { version: 2 } }))).toContain('<th>Versie</th><td>2</td>')
  })
})

describe('long and strange content', () => {
  it('keeps sixty lines in one table with a repeated head', () => {
    const base = sampleDocument()
    const line = { key: 'extra', name: 'Kast', size: '600 × 720 × 560', material: 'Wit', cents: 123_456 }
    const html = htmlOf({ ...base, quote: { ...base.quote, lines: Array.from({ length: 60 }, () => line) } })
    expect(rowsOf(html)).toHaveLength(60)
    expect(rowsOf(html)[59]).toMatch(/^<td>60<\/td>/)
    expect(html).toContain('.items thead { display: table-header-group; }')
    expect(html).toContain('.items tr { break-inside: avoid; }')
  })

  it('escapes names everywhere and keeps every letter', () => {
    const strange = `</style><b>"A" & 'B'</b> € Țară șură İğdır 😀`
    const base = sampleDocument({ quote: { title: strange, note: strange } })
    const html = htmlOf({
      ...base,
      company: { ...base.company, name: strange },
      quote: {
        ...base.quote,
        number: strange,
        customer: { name: strange, address: strange, email: strange },
        lines: [{ key: 'x', name: strange, size: strange, material: strange, cents: 1 }]
      }
    })
    expect(count(html, '</style>')).toBe(1)
    expect(html).not.toContain('<b>')
    expect(count(html, '&lt;/style&gt;&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt; € Țară șură İğdır 😀')).toBeGreaterThanOrEqual(10)
  })

  it('prints a name of 200 characters whole, and short above the pages', () => {
    const name = 'M'.repeat(200)
    const base = sampleDocument()
    const html = htmlOf({ ...base, quote: { ...base.quote, customer: { ...base.quote.customer, name } } })
    expect(bodyOf(html)).toContain(name)
    expect(html.slice(0, html.indexOf('<body>'))).not.toContain('M'.repeat(60))
    expect(html).toContain('overflow-wrap: anywhere')
  })
})

describe('a very wide logo', () => {
  it('stays within its place at the top', () => {
    const base = sampleDocument()
    const html = htmlOf({ ...base, company: { ...base.company, logo: PIXEL } })
    expect(html).toMatch(/\.logo \{[^}]*max-width: 80mm; max-height: 22mm;/)
    expect(html).not.toMatch(/<img class="logo"[^>]*(?:width|height)=/)
  })
})

describe('making the PDF', () => {
  const { picture: _picture, ...request } = sampleDocument()
  const ready = { status: 'ready', key: 'k', url: 'mebo-quote://preview/k.pdf' } as const

  function withApi(renderQuote: (html: string) => Promise<unknown>): void {
    vi.stubGlobal('window', { api: { renderQuote } })
  }

  afterEach(() => vi.unstubAllGlobals())

  it('sends the page with the picture', async () => {
    vi.mocked(takeDesignPicture).mockResolvedValue(PIXEL)
    const renderQuote = vi.fn(async (_html: string) => ready)
    withApi(renderQuote)
    expect(await renderQuoteDocument(request)).toEqual(ready)
    expect(renderQuote).toHaveBeenCalledExactlyOnceWith(htmlOf({ ...request, picture: PIXEL }))
  })

  it('turns every failure into a message', async () => {
    withApi(async () => ready)
    vi.mocked(takeDesignPicture).mockRejectedValue(new Error('no picture'))
    expect(await renderQuoteDocument(request)).toEqual({ status: 'failed', message: 'no picture' })
    vi.mocked(takeDesignPicture).mockResolvedValue(PIXEL)
    withApi(async () => Promise.reject(new Error('no window')))
    expect(await renderQuoteDocument(request)).toEqual({ status: 'failed', message: 'no window' })
  })
})
