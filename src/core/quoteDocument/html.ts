import { isNumbered } from '../customerQuote/lines'
import { cssString, escapeHtml, pageCounter } from '../cutList/html'
import { frontViews, type FrontView, type Paper } from './frontView'
import { frontViewSvg } from './frontViewSvg'
import type { QuoteDocument } from './types'
import type { QuoteWords } from './words'

type Quote = QuoteDocument['quote']

const FONT = "'Segoe UI', 'Liberation Sans', Arial, sans-serif"
const RUNNING_NAME_LENGTH = 50
const ONE_VIEW: Paper = { maxWidth: 175, maxHeight: 76 }
const MORE_VIEWS: Paper = { maxWidth: 175, maxHeight: 56 }

export function euros(cents: number): string {
  const whole = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+$)/g, '.')
  return `€ ${whole},${String(cents % 100).padStart(2, '0')}`
}

export function percentage(basisPoints: number): string {
  return String(basisPoints / 100).replace('.', ',')
}

export function longDate(day: string, months: readonly string[]): string {
  const [year, month, date] = day.split('-')
  return `${Number(date)} ${months[Number(month) - 1]} ${year}`
}

function shortened(text: string): string {
  const characters = [...text.replace(/\s+/g, ' ').trim()]
  return characters.length <= RUNNING_NAME_LENGTH
    ? characters.join('')
    : `${characters.slice(0, RUNNING_NAME_LENGTH - 1).join('')}…`
}

function styles({ quote }: QuoteDocument, words: QuoteWords): string {
  const running = [`${capitalised(words.quote.toLowerCase())} ${shortened(quote.number)}`, shortened(quote.customer.name)]
    .filter((text) => text !== '')
    .join(' · ')
  return `
@page {
  size: A4 portrait;
  margin: 19mm 14mm 16mm;
  @top-left { width: 100%; content: ${cssString(running)}; font: 8.5pt ${FONT}; color: #444; }
  @bottom-left { width: 70%; content: ${quote.concept ? cssString(words.conceptNote) : "''"}; font: 8.5pt ${FONT}; color: #444; }
  @bottom-right { content: ${pageCounter(words.pageOf)}; font: 8.5pt ${FONT}; color: #444; }
}
@page :first {
  margin-top: 13mm;
  @top-left { content: ''; }
}
* { box-sizing: border-box; }
body { margin: 0; background: #fff; color: #000; font: 9.5pt/1.4 ${FONT}; }
h1, h2, h3, p { margin: 0; overflow-wrap: anywhere; }
h1 { margin-bottom: 3mm; font-size: 21pt; font-weight: 600; line-height: 1.1; letter-spacing: 0.04em; }
h2 { margin-bottom: 3mm; font-size: 13pt; font-weight: 600; line-height: 1.25; }
h3 { margin-bottom: 0.8mm; font-size: 9.5pt; font-weight: 600; break-after: avoid; }
.lines-of-text { white-space: pre-line; }
.head, .parties { display: flex; justify-content: space-between; gap: 10mm; }
.head { align-items: flex-start; margin-bottom: 6mm; padding-bottom: 4mm; border-bottom: 0.6pt solid #000; }
.logo { display: block; max-width: 80mm; max-height: 22mm; }
.company-name { max-width: 90mm; font-size: 16pt; font-weight: 600; line-height: 1.2; }
.company { flex: 0 1 80mm; font-size: 8.5pt; text-align: right; overflow-wrap: anywhere; }
.parties { align-items: flex-start; margin-bottom: 6mm; }
.customer { flex: 1 1 0; min-width: 0; }
.customer .name { font-weight: 600; }
.facts { flex: 0 0 78mm; border-collapse: collapse; }
.facts th, .facts td { padding: 0 0 0.6mm; text-align: left; vertical-align: top; }
.facts th { width: 34mm; font-weight: 400; color: #444; }
.facts td { overflow-wrap: anywhere; }
.concept-note { margin-bottom: 4mm; padding: 1.5mm 3mm; border: 0.8pt solid #000; font-weight: 600; }
.picture { display: block; margin: 0 auto 5mm; max-width: 100%; aspect-ratio: 16 / 9; object-fit: contain; border: 0.4pt solid #999; }
.views { orphans: 1; widows: 1; }
.view { display: inline-block; margin: 0 6mm 3mm 0; vertical-align: bottom; break-inside: avoid; }
.view svg { display: block; }
.view .size { fill: none; stroke: #555; stroke-width: 0.1; }
.view text { text-anchor: middle; font-family: ${FONT}; }
.small { font-size: 8pt; color: #444; }
.quote-lines { break-before: page; }
table.items { width: 100%; table-layout: fixed; border-collapse: collapse; }
.items thead { display: table-header-group; }
.items tr { break-inside: avoid; }
.items th, .items td { padding: 1.4mm 3mm 1.4mm 0; border-bottom: 0.4pt solid #999; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
.items th { border-bottom: 1.2pt solid #000; font-weight: 600; }
.items .number { width: 10mm; }
.items .size-column { width: 40mm; }
.items .material { width: 46mm; }
.items .amount { width: 31mm; padding-right: 0; }
.items .together { white-space: nowrap; }
.items .amount, .totals .amount { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.items + .small { margin-top: 1.5mm; }
.totals { margin: 5mm 0 7mm auto; width: 84mm; border-collapse: collapse; break-inside: avoid; }
.totals th, .totals td { padding: 0.8mm 0; font-weight: 400; text-align: left; }
.totals .total th, .totals .total td { padding-top: 1.8mm; border-top: 1.2pt solid #000; font-size: 12pt; font-weight: 600; }
.text { margin-bottom: 4mm; overflow-wrap: anywhere; orphans: 2; widows: 2; }
.signing { margin-top: 8mm; padding: 4mm 5mm 5mm; border: 0.6pt solid #000; break-inside: avoid; }
.signing div { display: flex; gap: 8mm; margin-top: 13mm; }
.signing p { flex: 1 1 0; padding-top: 1mm; border-top: 0.5pt solid #000; font-size: 8.5pt; }
.signing p:last-child { flex-grow: 1.5; }
.watermark { position: fixed; inset: 0; z-index: 1; overflow: hidden; display: flex; align-items: center; justify-content: center; }
.watermark span { transform: rotate(-52deg); font-size: 118pt; font-weight: 700; letter-spacing: 0.05em; color: rgba(0, 0, 0, 0.1); }
`
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function filled(text: string): boolean {
  return text.trim() !== ''
}

function textLine(text: string, className = ''): string {
  return filled(text) ? `<p class="${`lines-of-text ${className}`.trim()}">${escapeHtml(text.trim())}</p>` : ''
}

function headHtml({ company }: QuoteDocument, words: QuoteWords): string {
  const labelled = (label: string, value: string): string => (filled(value) ? `${label}: ${value.trim()}` : '')
  const own =
    company.logo === null
      ? `<p class="company-name">${escapeHtml(company.name.trim())}</p>`
      : `<img class="logo" src="${escapeHtml(company.logo)}" alt="">`
  const details = [
    company.logo === null ? '' : company.name,
    company.address,
    company.email,
    company.phone,
    labelled(words.kvk, company.kvk),
    labelled(words.btwNumber, company.btwNumber),
    labelled(words.iban, company.iban)
  ]
  return `<header class="head"><div>${own}</div><div class="company">${details.map((text) => textLine(text)).join('')}</div></header>`
}

function partiesHtml({ quote }: QuoteDocument, words: QuoteWords): string {
  const facts: readonly (readonly [string, string])[] = [
    [words.number, quote.number],
    ...(quote.version > 1 ? [[words.version, String(quote.version)] as const] : []),
    [words.date, longDate(quote.date, words.months)],
    [words.validUntil, longDate(quote.validUntil, words.months)]
  ]
  const { name, address, email } = quote.customer
  return `<h1>${escapeHtml(words.quote)}</h1>
<section class="parties"><div class="customer">${textLine(name, 'name')}${textLine(address)}${textLine(email)}</div>
<table class="facts">${facts.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join('')}</table></section>`
}

function viewsHtml(views: readonly FrontView[], { scene }: QuoteDocument, words: QuoteWords): string {
  if (views.length === 0) {
    return ''
  }
  const some = (test: (view: FrontView) => boolean): boolean => views.some(test)
  const notes = [
    words.sizesInMm,
    some(({ onPlinth }) => onPlinth)
      ? words.heightWithPlinth.replace('{mm}', String(scene.plinth.heightMm))
      : words.heightFromFloor,
    some(({ parts }) => parts.some(({ kind }) => kind === 'worktop')) ? words.heightWithoutWorktop : '',
    some(({ parts }) => parts.some(({ hinge }) => hinge !== null)) ? words.hingeSide : '',
    words.numbersBelong
  ]
  const figures = views.map((view) => {
    const title = words.frontView[view.group.type === 'wall' ? view.group.wallId : 'free']
    return `<div class="view"><h3>${escapeHtml(title)}</h3>${frontViewSvg(view)}</div>`
  })
  return `<section class="views">${figures.join('')}<p class="small">${escapeHtml(notes.filter(filled).join(' '))}</p></section>`
}

function pictureHtml({ picture }: QuoteDocument, views: number): string {
  return picture === ''
    ? ''
    : `<img class="picture" style="width:${views > 2 ? 104 : views > 1 ? 124 : 132}mm" src="${escapeHtml(picture)}" alt="">`
}

function sizeHtml(size: string): string {
  return size
    .split(' + ')
    .map((part) => (part.length <= 24 ? `<span class="together">${escapeHtml(part)}</span>` : escapeHtml(part)))
    .join(' + ')
}

function linesHtml({ lines, presentation }: Quote, { columns, sizeNote, sizeNotePlinth }: QuoteWords): string {
  const notes = [sizeNote, ...(lines.some(({ key }) => key === 'plinth') ? [sizeNotePlinth] : [])]
  const priced = presentation === 'per-line'
  const amount = (content: string): string => (priced ? content : '')
  const rows = lines.map(
    ({ key, name, size, material, cents }, index) =>
      `<tr><td>${isNumbered({ key }) ? index + 1 : ''}</td><td>${escapeHtml(name)}</td><td>${sizeHtml(size)}</td><td>${escapeHtml(material)}</td>${amount(
        `<td class="amount">${cents === null ? '' : euros(cents)}</td>`
      )}</tr>`
  )
  return `<table class="items"><thead><tr><th class="number">${escapeHtml(columns.number)}</th><th>${escapeHtml(columns.description)}</th><th class="size-column">${escapeHtml(columns.size)}</th><th class="material">${escapeHtml(columns.material)}</th>${amount(
    `<th class="amount">${escapeHtml(columns.amount)}</th>`
  )}</tr></thead><tbody>
${rows.join('\n')}
</tbody></table>
<p class="small">${escapeHtml(notes.join(' '))}</p>`
}

function totalsHtml({ exclCents, btwBasisPoints, btwCents, inclCents }: Quote, words: QuoteWords): string {
  const row = (label: string, cents: number, className = ''): string =>
    `<tr${className}><th>${escapeHtml(label)}</th><td class="amount">${euros(cents)}</td></tr>`
  return `<table class="totals">${row(words.exclBtw, exclCents)}${row(
    words.btw.replace('{percent}', percentage(btwBasisPoints)),
    btwCents
  )}${row(words.inclBtw, inclCents, ' class="total"')}</table>`
}

function textsHtml({ quote, texts }: QuoteDocument, words: QuoteWords): string {
  const names = capitalised(quote.notIncluded.map((key) => words.notIncludedNames[key]).join(', '))
  const section = (title: string, ...paragraphs: readonly string[]): string =>
    paragraphs.some(filled)
      ? `<section class="text"><h3>${escapeHtml(title)}</h3>${paragraphs.map((text) => textLine(text)).join('')}</section>`
      : ''
  return [
    section(words.notIncluded, names, texts.notIncluded),
    section(words.payment, texts.payment),
    section(words.delivery, texts.delivery),
    section(words.note, quote.note)
  ].join('')
}

function signingHtml(words: QuoteWords): string {
  return `<section class="signing"><h3>${escapeHtml(words.agreement)}</h3><div>${[words.signedBy, words.signedOn, words.signature]
    .map((label) => `<p>${escapeHtml(label)}</p>`)
    .join('')}</div></section>`
}

export function quoteHtml(document: QuoteDocument, words: QuoteWords): string {
  const { quote, scene } = document
  const views = frontViews(scene, quote.lines, (count) => (count === 1 ? ONE_VIEW : MORE_VIEWS))
  return `<!doctype html>
<html lang="${escapeHtml(words.language)}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>${escapeHtml(quote.number)}</title>
<style>${styles(document, words)}</style>
</head>
<body>
${quote.concept ? `<div class="watermark"><span>${escapeHtml(words.concept)}</span></div>` : ''}
${headHtml(document, words)}
${partiesHtml(document, words)}
${quote.concept ? `<p class="concept-note">${escapeHtml(words.conceptNote)}</p>` : ''}
${filled(quote.title) ? `<h2>${escapeHtml(quote.title.trim())}</h2>` : ''}
${pictureHtml(document, views.length)}
${viewsHtml(views, document, words)}
<main class="quote-lines">
${linesHtml(quote, words)}
${totalsHtml(quote, words)}
${textsHtml(document, words)}
${signingHtml(words)}
</main>
</body>
</html>
`
}
