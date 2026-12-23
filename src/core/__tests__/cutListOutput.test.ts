import { describe, expect, it } from 'vitest'
import { cutListCsv } from '@core/cutList/csv'
import { cssString, cutListHtml, escapeHtml, type CutListPage } from '@core/cutList/html'
import type { ListTable } from '@core/cutList/tables'

const table = (rows: ListTable['rows'], columns = ['Kast', 'Aantal']): ListTable => ({
  id: 'parts',
  title: 'Onderdelen',
  columns: columns.map((label, index) => ({ label, numeric: index === 1 })),
  rows,
  groupColumn: 0
})

const page = (overrides: Partial<CutListPage> = {}): CutListPage => ({
  language: 'nl',
  title: 'Zaaglijst',
  warning: 'Niet bevestigd',
  projectName: 'Keuken Jansen',
  date: '23 december 2026',
  pageOf: 'pagina {page} van {pages}',
  notices: ['Afgewerkte maten'],
  tables: [table([['#1 Kast', 2]])],
  ...overrides
})

describe('the CSV', () => {
  it('starts with the UTF-8 byte order mark and has the exact bytes', () => {
    const csv = cutListCsv([table([['#1 Tv–meubel', 799.5]])], ['Klaar; einde'])
    expect([...Buffer.from(csv, 'utf-8').subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(csv).toBe('\uFEFFKast;Aantal\r\n#1 Tv–meubel;799,5\r\n\r\n"Klaar; einde"\r\n')
  })

  it('puts every list under its own header row, then the notices', () => {
    const csv = cutListCsv([table([['a', 1]]), table([['b', 2]], ['Naam', 'Aantal'])], ['een', 'twee'])
    expect(csv).toBe('\uFEFFKast;Aantal\r\na;1\r\n\r\nNaam;Aantal\r\nb;2\r\n\r\neen\r\ntwee\r\n')
  })

  it('doubles quotes and quotes separators and line ends', () => {
    const csv = cutListCsv([table([['a "b" c', 1], ['x;y', 2], ['regel\neen', 3]])], [])
    expect(csv).toContain('"a ""b"" c";1\r\n"x;y";2\r\n"regel\neen";3\r\n')
  })

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\tx'])('writes %j as text', (value) => {
    expect(cutListCsv([table([[value, 1]])], [])).toContain(`\r\n'${value};1\r\n`)
  })

  it('protects a text that starts with a return and holds quotes', () => {
    expect(cutListCsv([table([['\r=1', 1], ['=HYPERLINK("x";"y")', 2]])], [])).toContain(
      `"'\r=1";1\r\n"'=HYPERLINK(""x"";""y"")";2\r\n`
    )
  })

  it('writes numbers as numbers, also a negative one, and leaves an empty cell empty', () => {
    expect(cutListCsv([table([['a', -1.5], [null, 1200]])], [])).toContain('a;-1,5\r\n;1200\r\n')
  })
})

describe('the page for the PDF', () => {
  it('escapes names in the text and in the running header', () => {
    const name = `</style><b>"A" & 'B'</b>`
    const html = cutListHtml(page({ projectName: name, tables: [table([[name, 1]])], notices: [name], date: name }))
    expect(html).not.toContain('<b>')
    expect(html.match(/<\/style>/g)).toHaveLength(1)
    expect(html).toContain('&lt;/style&gt;&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;')
  })

  it('writes a CSS string that cannot end early', () => {
    expect(cssString('a"\\\n}ș')).toBe('"a\\22 \\5c  \\7d ș"')
    expect(escapeHtml('<&>')).toBe('&lt;&amp;&gt;')
  })

  it('carries the warning first on the page and at the foot of every page', () => {
    const html = cutListHtml(page({ notices: ['Niet bevestigd', 'Afgewerkte maten'] }))
    expect(html).toContain('<div class="notices"><p>Niet bevestigd</p>')
    expect(html).toContain('content: "Zaaglijst \\2d  Niet bevestigd";')
  })

  it('counts the pages in the chosen language and repeats the header row', () => {
    const html = cutListHtml(page({ pageOf: 'pagina {page} din {pages}' }))
    expect(html).toContain('content: "pagina " counter(page) " din " counter(pages);')
    expect(html).toContain('thead { display: table-header-group; }')
    expect(html).toContain('tr { break-inside: avoid; }')
    expect(html).toContain('size: A4 portrait;')
  })

  it('shortens a very long name in the running header only', () => {
    const name = 'n'.repeat(200)
    const html = cutListHtml(page({ projectName: name }))
    expect(html).toContain(`content: "${'n'.repeat(59)}…"`)
    expect(html).toContain(`<h1>${name}</h1>`)
  })

  it('holds no script, no link and nothing to load', () => {
    expect(cutListHtml(page())).not.toMatch(/<script|<link|<img|url\(|https?:/)
  })

  it('has a heavier line where another cabinet starts', () => {
    const html = cutListHtml(page({ tables: [table([['a', 1], ['a', 2], ['b', 3]])] }))
    expect(html.match(/<tr class="next">/g)).toHaveLength(1)
  })
})
