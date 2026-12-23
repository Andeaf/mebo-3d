const AMOUNT = /€\s*(-?[\d.]+(?:,\d{1,2})?)|(-?[\d.]+,\d{2})\s*€/g
const DRAWN_ATTRIBUTES = ['d', 'points', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'width', 'height', 'transform', 'viewBox', 'style']

const WORDS = [
  /\bopslag(?:en|percentage)?\b/i,
  /\bmarges?\b/i,
  /\buurtarief\b/i,
  /\bvoorbereiding(?:skosten)?\b/i,
  /\bkostprijs\b/i,
  /\binkoop(?:prijs)?\b/i,
  /voorbeeldprijs/i,
  /\bmateriaalkosten\b/i,
  /\bmarkups?\b/i,
  /\bmargins?\b/i,
  /\bhourly rate\b/i,
  /\bpreparation\b/i,
  /\bcost price\b/i,
  /\bpurchase price\b/i,
  /\bexample price\b/i,
  /\bmaterial cost\b/i,
  /\badaos(?:ul)?\b/i,
  /\bmarj[ăa]/i,
  /\btarif(?:ul)? (?:orar|pe oră)/i,
  /\bpregătire\b/i,
  /\bpreț de (?:cost|achiziție|exemplu)\b/i,
  /\bcost(?:ul)? materiale/i
]

export function writtenAs(value) {
  const [whole, cents] = Math.abs(value).toFixed(2).split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, '.')
  return [...new Set([`${grouped},${cents}`, `${whole},${cents}`, `${whole}.${cents}`])]
}

const holds = (text, written) =>
  new RegExp(`(?<![\\d.,])${written.replace(/[.]/g, '\\.')}(?![\\d]|[.,]\\d)`).test(text)

export const numberFrom = (text) => Number(text.replace(/[^\d,-]/g, '').replace(',', '.'))

export function amountsIn(text) {
  return [...text.matchAll(AMOUNT)].map(([, after, before]) => numberFrom(after ?? before))
}

export function leaksIn(text, { forbidden, allowed, words = true }) {
  const flat = text.replace(/[\s\u00A0\u202F]+/g, ' ')
  return [
    ...forbidden
      .filter((value) => writtenAs(value).some((written) => holds(flat, written)))
      .map((value) => `forbidden number ${value}`),
    ...[...new Set(amountsIn(flat))]
      .filter((value) => !allowed.some((one) => Math.abs(one - value) < 0.005))
      .map((value) => `amount that is no customer amount: ${value}`),
    ...(words ? WORDS.flatMap((word) => word.exec(flat)?.[0] ?? []).map((word) => `forbidden word "${word}"`) : [])
  ]
}

export const pageContent = (page) =>
  page.evaluate((drawn) => {
    const texts = [document.title]
    const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ALL)
    for (let node = walker.currentNode; node !== null; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE && !['STYLE', 'SCRIPT'].includes(node.parentElement?.tagName)) {
        texts.push(node.data)
      }
      if (node.nodeType === Node.COMMENT_NODE) {
        texts.push(node.data)
      }
      if (node instanceof Element) {
        texts.push(...[...node.attributes].filter(({ name }) => !drawn.includes(name)).map(({ value }) => value))
        if ('value' in node && typeof node.value === 'string') {
          texts.push(node.value)
        }
      }
    }
    return texts.join('\n')
  }, DRAWN_ATTRIBUTES)
