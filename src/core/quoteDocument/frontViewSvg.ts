import { NUMBER_FONT, SIZE_FONT, type DrawnPart, type FrontView, type PartKind, type Rect, type SizeMark } from './frontView'

const FILL: Readonly<Record<PartKind, string>> = {
  cabinet: '#ffffff',
  board: '#ffffff',
  front: '#ffffff',
  appliance: '#e4e4e4',
  handle: '#444444',
  worktop: '#bdbdbd',
  plinth: '#dedede'
}
const STROKE: Readonly<Record<PartKind, number>> = {
  cabinet: 0.3,
  board: 0.12,
  front: 0.2,
  appliance: 0.2,
  handle: 0,
  worktop: 0.25,
  plinth: 0.15
}
const BASELINE = 0.36
const TICK = 0.9

const n = (value: number): string => String(Math.round(value * 100) / 100)

function rectSvg({ x, y, width, height }: Rect, fill: string, stroke: number): string {
  const line = stroke === 0 ? '' : ` stroke="#000" stroke-width="${stroke}"`
  return `<rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" fill="${fill}"${line}/>`
}

function hingeSvg({ x, y, width, height }: Rect, hinge: 'left' | 'right'): string {
  const [side, other] = hinge === 'left' ? [x, x + width] : [x + width, x]
  return `<path d="M${n(other)} ${n(y)}L${n(side)} ${n(y + height / 2)}L${n(other)} ${n(y + height)}" fill="none" stroke="#666" stroke-width="0.12" stroke-dasharray="0.9 0.6"/>`
}

function partSvg({ kind, rect, hinge }: DrawnPart): string {
  return rectSvg(rect, FILL[kind], STROKE[kind]) + (hinge === null ? '' : hingeSvg(rect, hinge))
}

function widthSvg({ mm, from, to, line, edge, text }: SizeMark): string {
  const ends = [from, to].map((x) => `M${n(x)} ${n(edge)}V${n(line)}M${n(x)} ${n(line - TICK)}v${n(TICK * 2)}`).join('')
  const middle = text.y + text.height / 2 + SIZE_FONT * BASELINE
  return `<path d="M${n(from)} ${n(line)}H${n(to)}${ends}" class="size"/><text x="${n(text.x + text.width / 2)}" y="${n(middle)}" font-size="${SIZE_FONT}">${Math.round(mm)}</text>`
}

function heightSvg({ mm, from, to, line, edge, text }: SizeMark): string {
  const ends = [from, to].map((y) => `M${n(edge)} ${n(y)}H${n(line)}M${n(line - TICK)} ${n(y)}h${n(TICK * 2)}`).join('')
  const x = text.x + text.width / 2 + SIZE_FONT * BASELINE
  const y = text.y + text.height / 2
  return `<path d="M${n(line)} ${n(from)}V${n(to)}${ends}" class="size"/><text transform="translate(${n(x)} ${n(y)}) rotate(-90)" font-size="${SIZE_FONT}">${Math.round(mm)}</text>`
}

export function frontViewSvg(view: FrontView): string {
  const numbers = view.numbers.map(
    ({ number, x, y, radius }) =>
      `<circle cx="${n(x)}" cy="${n(y)}" r="${n(radius)}" fill="#fff" stroke="#000" stroke-width="0.25"/><text x="${n(x)}" y="${n(y + NUMBER_FONT * BASELINE)}" font-size="${NUMBER_FONT}" font-weight="600">${number}</text>`
  )
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(view.width)}mm" height="${n(view.height)}mm" viewBox="0 0 ${n(view.width)} ${n(view.height)}">`,
    ...view.parts.map(partSvg),
    `<path d="M${n(view.totalHeight.line)} ${n(view.floor)}H${n(view.width)}" stroke="#000" stroke-width="0.35"/>`,
    ...view.widths.map(widthSvg),
    view.totalWidth === null ? '' : widthSvg(view.totalWidth),
    heightSvg(view.totalHeight),
    ...numbers,
    '</svg>'
  ].join('\n')
}
