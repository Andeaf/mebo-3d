import { cellText, startsGroup, type ListTable } from './tables'

export interface CutListPage {
  readonly language: string
  readonly title: string
  readonly warning: string
  readonly projectName: string
  readonly date: string
  readonly pageOf: string
  readonly notices: readonly string[]
  readonly tables: readonly ListTable[]
}

const RUNNING_NAME_LENGTH = 60

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character])
}

export function cssString(value: string): string {
  const escaped = value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[^A-Za-z0-9 \u0080-\uFFFF]/g, (character) => `\\${character.charCodeAt(0).toString(16)} `)
  return `"${escaped}"`
}

function runningName(name: string): string {
  const characters = [...name]
  return characters.length <= RUNNING_NAME_LENGTH
    ? name
    : `${characters.slice(0, RUNNING_NAME_LENGTH - 1).join('')}…`
}

export function pageCounter(pageOf: string): string {
  return pageOf
    .split(/(\{pages?\})/)
    .filter((piece) => piece !== '')
    .map((piece) =>
      piece === '{page}' ? 'counter(page)' : piece === '{pages}' ? 'counter(pages)' : cssString(piece)
    )
    .join(' ')
}

function styles(page: CutListPage): string {
  const font = "'Segoe UI', 'Liberation Sans', Arial, sans-serif"
  return `
@page {
  size: A4 portrait;
  margin: 18mm 12mm 16mm;
  @top-left { width: 70%; content: ${cssString(runningName(page.projectName))}; font: 600 9pt ${font}; }
  @top-right { content: ${cssString(page.date)}; font: 9pt ${font}; }
  @bottom-left { width: 70%; content: ${cssString(`${page.title} - ${page.warning}`)}; font: 9pt ${font}; }
  @bottom-right { content: ${pageCounter(page.pageOf)}; font: 9pt ${font}; }
}
@page :first {
  margin-top: 12mm;
  @top-left { content: ''; }
  @top-right { content: ''; }
}
* { box-sizing: border-box; }
body { margin: 0; background: #fff; color: #000; font: 9pt/1.3 ${font}; }
h1 { margin: 0 0 1mm; font-size: 16pt; line-height: 1.2; overflow-wrap: anywhere; }
h2 { margin: 7mm 0 2mm; font-size: 11pt; break-after: avoid; }
p { margin: 0 0 1mm; }
.notices { margin-top: 3mm; padding: 2mm 3mm; border: 0.5pt solid #000; break-inside: avoid; }
.notices p:first-child { font-weight: 700; }
.notices p:last-child { margin: 0; }
table { width: 100%; border-collapse: collapse; }
.worktops, .hardware { width: auto; min-width: 65%; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { padding: 1.1mm 2mm 1.1mm 0; border-bottom: 0.4pt solid #888; text-align: left; vertical-align: top; overflow-wrap: anywhere; text-wrap: balance; }
th { border-bottom: 1.5pt solid #000; font-weight: 600; vertical-align: bottom; overflow-wrap: normal; }
.number { padding-right: 4mm; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
th.number { white-space: normal; }
.parts th.number { width: 1%; }
.parts th:nth-child(7) { min-width: 36mm; }
.parts th:last-child { min-width: 21mm; }
.next td { border-top: 1.5pt solid #000; }
`
}

function tableHtml(table: ListTable): string {
  const cell = (tag: 'th' | 'td', column: number, content: string): string =>
    `<${tag}${table.columns[column].numeric ? ' class="number"' : ''}>${escapeHtml(content)}</${tag}>`
  const head = table.columns.map((column, index) => cell('th', index, column.label)).join('')
  const body = table.rows
    .map((row, index) => {
      const cells = row.map((value, column) => cell('td', column, value === null ? '–' : cellText(value)))
      return `<tr${startsGroup(table, index) ? ' class="next"' : ''}>${cells.join('')}</tr>`
    })
    .join('\n')
  return `<h2>${escapeHtml(table.title)}</h2>
<table class="${table.id}"><thead><tr>${head}</tr></thead><tbody>
${body}
</tbody></table>`
}

export function cutListHtml(page: CutListPage): string {
  return `<!doctype html>
<html lang="${escapeHtml(page.language)}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(`${page.projectName} - ${page.title}`)}</title>
<style>${styles(page)}</style>
</head>
<body>
<h1>${escapeHtml(page.projectName)}</h1>
<p>${escapeHtml(page.title)} · ${escapeHtml(page.date)}</p>
<div class="notices">${page.notices.map((notice) => `<p>${escapeHtml(notice)}</p>`).join('')}</div>
${page.tables.map(tableHtml).join('\n')}
</body>
</html>
`
}
