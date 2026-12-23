import { describe, expect, it } from 'vitest'
import { createDefaultCustomPieceSpec } from '@core/customPiece'
import { alongFront, quoteGroups } from '@core/customerQuote/order'
import { frontViews, type FrontView, type Rect } from '@core/quoteDocument/frontView'
import { frontViewSvg } from '@core/quoteDocument/frontViewSvg'
import type { SceneDesign } from '@core/scene'
import { atWall, bigKitchenScene, freeStandingScene, openPieceScene } from './quoteDocumentFixtures'
import { designOf, kitchenScene } from './quoteFixtures'

const PAPER = { maxWidth: 175, maxHeight: 56 }

function linesOf(scene: SceneDesign): readonly { readonly key: string }[] {
  return quoteGroups(scene).flatMap(({ cabinets }) => cabinets.map(({ id }) => ({ key: id })))
}

const viewsOf = (scene: SceneDesign): readonly FrontView[] => frontViews(scene, linesOf(scene), () => PAPER)

function overlap(a: Rect, b: Rect): boolean {
  return (
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1e-6 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1e-6
  )
}

function expectApart(view: FrontView): void {
  const texts = [...view.widths, view.totalHeight, ...(view.totalWidth === null ? [] : [view.totalWidth])].map(
    ({ text }) => text
  )
  texts.forEach((text, index) => {
    expect(texts.slice(index + 1).some((other) => overlap(text, other))).toBe(false)
    expect(text.x).toBeGreaterThanOrEqual(0)
    expect(text.y).toBeGreaterThanOrEqual(0)
    expect(text.x + text.width).toBeLessThanOrEqual(view.width)
    expect(text.y + text.height).toBeLessThanOrEqual(view.height)
  })
  view.numbers.forEach((a, index) =>
    view.numbers.slice(index + 1).forEach((b) => {
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.radius + b.radius - 1e-6)
    })
  )
}

describe('the front view', () => {
  it('has one view per wall with the numbers of the lines', () => {
    const scene = bigKitchenScene()
    const views = viewsOf(scene)
    expect(views.map(({ group }) => (group.type === 'wall' ? group.wallId : 'free'))).toEqual(['left', 'back', 'right'])
    expect(views.flatMap(({ numbers }) => numbers.map(({ number }) => number))).toEqual(
      Array.from({ length: 30 }, (_, index) => index + 1)
    )
  })

  it('takes the number from the place of the line, not from the cabinet', () => {
    const lines = [{ key: 'cab-4' }, { key: 'worktop' }, { key: 'cab-1' }, { key: 'cab-9' }]
    const [view] = frontViews(kitchenScene(), lines, () => PAPER)
    expect(view.numbers.map(({ number }) => number)).toEqual([3, 1])
  })

  it.each(['back', 'left', 'right'] as const)('shows the %s wall from the room, never mirrored', (wall) => {
    const base = kitchenScene()
    const scene = {
      ...base,
      cabinets: [
        atWall(base, wall, 1, designOf('base-cabinet', { widthMm: 400, doorCount: 1 }), 100),
        atWall(base, wall, 2, designOf('drawer-cabinet', { widthMm: 900 }), 500)
      ]
    }
    const [view] = viewsOf(scene)
    expect(alongFront(scene.cabinets[0])).toBeLessThan(alongFront(scene.cabinets[1]))
    expect(view.widths.map(({ mm }) => mm)).toEqual([400, 900])
    expect(view.numbers[0].x).toBeLessThan(view.numbers[1].x)
  })

  it('gives the width per cabinet, the total width and the height to the top of the cabinets', () => {
    const [view] = viewsOf(kitchenScene())
    expect(view.widths.map(({ mm }) => mm)).toEqual([600, 600, 800, 600, 600])
    expect(view.totalWidth?.mm).toBe(2600)
    expect(view.totalHeight.mm).toBe(2200)
    expect(view.onPlinth).toBe(true)
  })

  it('draws worktop, plinth, drawers and the hinge side', () => {
    const [view] = viewsOf(kitchenScene())
    const count = (kind: string): number => view.parts.filter((part) => part.kind === kind).length
    expect(count('worktop')).toBe(1)
    expect(count('plinth')).toBe(1)
    expect(count('front')).toBe(3 + 2 + 1 + 2 + 2)
    expect(count('board')).toBe(0)
    const doors = view.parts.filter(({ hinge }) => hinge !== null)
    expect(doors.map(({ hinge }) => hinge)).toEqual(['left', 'right', 'left', 'right', 'left', 'right'])
  })

  it('follows the chosen door side', () => {
    const base = kitchenScene()
    const door = (doorHinge: 'left' | 'right'): FrontView =>
      viewsOf({
        ...base,
        cabinets: [atWall(base, 'back', 1, designOf('base-cabinet', { widthMm: 400, doorCount: 1, doorHinge }), 0)]
      })[0]
    expect(door('left').parts.find(({ kind }) => kind === 'front')?.hinge).toBe('left')
    expect(door('right').parts.find(({ kind }) => kind === 'front')?.hinge).toBe('right')
  })

  it('shows the inside of an open cabinet', () => {
    const base = kitchenScene()
    const [view] = viewsOf({
      ...base,
      cabinets: [atWall(base, 'back', 1, designOf('base-cabinet', { widthMm: 600, doorCount: 0, shelfCount: 2 }), 0)]
    })
    expect(view.parts.filter(({ kind }) => kind === 'board').length).toBeGreaterThanOrEqual(5)
  })

  it.each([
    ['the kitchen', kitchenScene()],
    ['thirty cabinets', bigKitchenScene()],
    ['free-standing cabinets', freeStandingScene()],
    ['a wardrobe', openPieceScene()]
  ])('keeps the labels apart and on the paper: %s', (_name, scene) => {
    for (const view of viewsOf(scene)) {
      expectApart(view)
      expect(view.width).toBeLessThanOrEqual(PAPER.maxWidth + 1e-6)
      expect(view.height).toBeLessThanOrEqual(PAPER.maxHeight + 1e-6)
    }
  })

  it('keeps the labels apart for thirty cabinets of 300 mm and for pieces of 100 mm on one wall', () => {
    const base = { ...kitchenScene(), room: { widthMm: 10_000, lengthMm: 4000, wallHeightMm: 2600 } }
    const row = (count: number, widthMm: number, narrow: boolean): SceneDesign => ({
      ...base,
      cabinets: Array.from({ length: count }, (_, index) =>
        atWall(
          base,
          'back',
          index + 1,
          narrow
            ? { kind: 'custom-piece', spec: { ...createDefaultCustomPieceSpec(''), widthMm } }
            : designOf('base-cabinet', { widthMm, doorCount: 1 }),
          index * widthMm
        )
      )
    })
    for (const scene of [row(30, 300, false), row(40, 100, true)]) {
      const [view] = viewsOf(scene)
      expect(view.numbers).toHaveLength(scene.cabinets.length)
      expectApart(view)
    }
  })

  it('draws every wall at the same scale', () => {
    const scales = viewsOf(bigKitchenScene()).flatMap(({ widths }) => widths.map(({ mm, from, to }) => (to - from) / mm))
    expect(Math.max(...scales) - Math.min(...scales)).toBeLessThan(1e-9)
  })

  it('gives free-standing cabinets behind each other their own view', () => {
    const views = viewsOf(freeStandingScene())
    expect(views).toHaveLength(2)
    expect(views.map(({ totalWidth }) => totalWidth)).toEqual([null, null])
  })

  it('leaves the number out of a cabinet without a line', () => {
    const [view] = frontViews(kitchenScene(), [], () => PAPER)
    expect(view.numbers).toEqual([])
    expect(frontViewSvg(view)).toMatch(/^<svg [\s\S]*<\/svg>$/)
  })

  it('has nothing to draw without cabinets', () => {
    expect(viewsOf({ ...kitchenScene(), cabinets: [] })).toEqual([])
  })
})
