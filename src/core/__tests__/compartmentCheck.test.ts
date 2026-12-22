import { describe, expect, it } from 'vitest'
import { checkCompartmentPiece, smallestPieceMm } from '@core/compartment/check'
import { defaultContent, divide, resizePiece, setContent, setDoors, setPartSize } from '@core/compartment/edit'
import { generateCompartmentPiece } from '@core/compartment/generate'
import { leavesOf, type CompartmentPieceSpec, type DoorGroup, type LeafContent } from '@core/compartment/spec'
import { createStarterSpec } from '@core/compartment/starters'
import { designWidthLimits, compartmentPieceOf } from '@core/design'
import { rangeOf, tvBench, wardrobe, FRONT } from './compartmentFixtures'

const empty = createStarterSpec('empty')
const sized = (widthMm: number, heightMm: number, depthMm: number): CompartmentPieceSpec => ({
  ...empty,
  widthMm,
  heightMm,
  depthMm
})
const columns = (spec: CompartmentPieceSpec, count: number): CompartmentPieceSpec =>
  divide(spec, ['c-1'], count, 'columns').spec
const drawers = (count: number): (() => LeafContent) => () => ({ type: 'drawers', count })

describe('leaves by width, table 2.3', () => {
  it.each([
    [1800, [599.5, 591, 599.5]],
    [1801, [599.8, 591.3, 599.8]],
    [1802, [298.5, 298.5, 294.3, 294.3, 298.5, 298.5]],
    [2000, [331.5, 331.5, 327.3, 327.3, 331.5, 331.5]]
  ])('%d wide', (widthMm, leaves) => {
    for (const spec of [wardrobe(widthMm), resizePiece(wardrobe(1800), { widthMm })]) {
      expect(checkCompartmentPiece(spec)).toBeNull()
      const doors = generateCompartmentPiece(spec, FRONT).panels.filter((panel) => panel.role === 'door')
      expect(doors.map((door) => door.widthMm)).toEqual(leaves)
      const edges = doors.map((door) => rangeOf(door, 'x'))
      edges.slice(1).forEach(([from], index) => {
        const gap = from - edges[index][1]
        expect(gap).toBeGreaterThan(3 - 1e-6)
        expect(gap).toBeLessThan(3.2)
      })
    }
  })

  it('two leaves hinge left and right', () => {
    const doors = generateCompartmentPiece(wardrobe(2000), FRONT).panels.filter((panel) => panel.role === 'door')
    expect(doors.map((door) => door.hinge)).toEqual(['left', 'right', 'left', 'right', 'left', 'right'])
  })

  it('refuses a door that needs more than two leaves', () => {
    const spec = columns(sized(1800, 2400, 600), 3)
    expect(checkCompartmentPiece(setDoors(spec, ['c-2', 'c-3', 'c-4'], 2, true))).toMatchObject({
      code: 'door-wide',
      leaves: 2,
      maxMm: 600,
      hasMm: 896.5
    })
  })
})

describe('dividing and filling', () => {
  it('starts with enough drawers to keep every front low enough', () => {
    const spec = sized(600, 626, 600)
    expect(defaultContent(spec, 'c-1', 'drawers')).toEqual({ type: 'drawers', count: 2 })
  })

  it('keeps a door across all compartments when their number changes', () => {
    const three = columns(sized(1100, 2400, 600), 2)
    const across = setDoors(three, ['c-2', 'c-3'], 2, true)
    const { spec } = divide(across, ['c-2', 'c-3'], 3, 'columns')
    expect(spec.root.doors).toMatchObject([{ from: 0, to: 2, leaves: 2 }])
  })
})

describe('refusals, table 2.4', () => {
  it('two fixed compartments of 800 need 1772', () => {
    const three = columns(sized(2400, 2400, 600), 3)
    const fixed = setPartSize(setPartSize(three, 'c-2', 800), 'c-3', 800)
    expect(checkCompartmentPiece(resizePiece(fixed, { widthMm: 1600 }))).toMatchObject({
      code: 'too-small',
      axis: 'width',
      compartmentId: 'c-4',
      pieceMinMm: 1772
    })
    expect(checkCompartmentPiece(resizePiece(fixed, { widthMm: 1771 }))).not.toBeNull()
    expect(checkCompartmentPiece(resizePiece(fixed, { widthMm: 1772 }))).toBeNull()
    expect(designWidthLimits(compartmentPieceOf(fixed))?.min).toBe(1772)
  })

  it('drawers behind a door need 308 depth, without a door 270', () => {
    expect(checkCompartmentPiece(resizePiece(wardrobe(), { depthMm: 280 }))).toEqual({
      code: 'drawer-depth',
      inner: true,
      minMm: 308
    })
    expect(checkCompartmentPiece(resizePiece(wardrobe(), { depthMm: 308 }))).toBeNull()
    const open = setDoors(wardrobe(), ['c-2', 'c-3', 'c-4'], 0)
    expect(checkCompartmentPiece(resizePiece(open, { depthMm: 269 }))).toEqual({
      code: 'drawer-depth',
      inner: false,
      minMm: 270
    })
    expect(checkCompartmentPiece(resizePiece(open, { depthMm: 270 }))).toBeNull()
  })

  it('4 inner drawers need 735', () => {
    const spec = setContent(setDoors(sized(600, 536, 600), ['c-1'], 1), ['c-1'], drawers(4))
    expect(checkCompartmentPiece(spec)).toEqual({
      code: 'too-small',
      axis: 'height',
      compartmentId: 'c-1',
      content: 'inner-drawers',
      count: 4,
      neededMm: 735,
      hasMm: 500,
      pieceMinMm: 771
    })
    expect(checkCompartmentPiece(resizePiece(spec, { heightMm: 771 }))).toBeNull()
    expect(checkCompartmentPiece(resizePiece(spec, { heightMm: 770 }))).not.toBeNull()
  })
})

describe('a size under the general limit', () => {
  it('names what the compartments of the TV bench need', () => {
    const bench = resizePiece(tvBench(), { widthMm: 100 })
    expect(checkCompartmentPiece(bench)).toMatchObject({
      code: 'too-small',
      axis: 'width',
      content: 'drawers',
      pieceMinMm: 522
    })
    expect(checkCompartmentPiece(resizePiece(bench, { widthMm: 521 }))).toMatchObject({ pieceMinMm: 522 })
    expect(checkCompartmentPiece(resizePiece(bench, { widthMm: 522 }))).toBeNull()
  })

  it('names the height and the depth the contents need', () => {
    const heightMm = smallestPieceMm(wardrobe(), 'heightMm')
    expect(heightMm).toBeGreaterThan(136)
    expect(checkCompartmentPiece(resizePiece(wardrobe(), { heightMm: 50 }))).toMatchObject({
      code: 'too-small',
      axis: 'height',
      pieceMinMm: heightMm
    })
    expect(checkCompartmentPiece(resizePiece(wardrobe(), { depthMm: 50 }))).toEqual({
      code: 'drawer-depth',
      inner: true,
      minMm: 308
    })
  })

  it('names the limit raised by the doors when only they need more', () => {
    const doubles = setDoors(empty, ['c-1'], 2)
    const minMm = smallestPieceMm(doubles, 'widthMm')
    expect(minMm).toBeGreaterThan(136)
    expect(checkCompartmentPiece({ ...doubles, widthMm: 100 })).toMatchObject({ code: 'limit', field: 'widthMm', minMm })
  })

  it('keeps the general limit when nothing needs more, and above the largest size', () => {
    expect(checkCompartmentPiece({ ...empty, widthMm: 100 })).toEqual({
      code: 'limit',
      field: 'widthMm',
      minMm: 136,
      maxMm: 4000
    })
    expect(checkCompartmentPiece({ ...tvBench(), widthMm: 4001 })).toMatchObject({ code: 'limit', minMm: 136 })
  })
})

describe('the smallest piece', () => {
  it('counts the doors too', () => {
    const doubles = setDoors(columns(sized(1800, 2400, 600), 3), ['c-2', 'c-3', 'c-4'], 2)
    const minMm = smallestPieceMm(doubles, 'widthMm')
    expect(checkCompartmentPiece(resizePiece(doubles, { widthMm: minMm }))).toBeNull()
    expect(checkCompartmentPiece(resizePiece(doubles, { widthMm: minMm - 1 }))).toMatchObject({ code: 'door-narrow' })
  })

  it('names no size for the piece when none helps', () => {
    const half = setPartSize(columns(sized(1200, 2400, 600), 2), 'c-2', 60)
    expect(checkCompartmentPiece(half)).toMatchObject({ code: 'too-small', neededMm: 100, hasMm: 60, pieceMinMm: null })
    expect(checkCompartmentPiece(setPartSize(half, 'c-2', 100))).toBeNull()
  })
})

describe('edits', () => {
  it('a typed size becomes whole millimetres, a size that is not typed stays', () => {
    const spec = { ...wardrobe(), depthMm: 600.5 }
    expect(resizePiece(spec, { widthMm: 1900.4 })).toMatchObject({ widthMm: 1900, heightMm: 2400, depthMm: 600.5 })
    expect(resizePiece(spec, { depthMm: 600.5 })).toEqual(spec)
  })

  it('dividing again moves the right hinge to the new last door, and keeps a chosen one', () => {
    const three = wardrobe()
    const hinges = (spec: CompartmentPieceSpec): readonly (string | undefined)[] =>
      leavesOf(spec.root).map((leaf) => (leaf.doors as readonly DoorGroup[])[0]?.hinge)
    expect(hinges(three)).toEqual(['left', 'left', 'right'])
    const all = ['c-2', 'c-3', 'c-4']
    expect(hinges(divide(three, all, 4, 'columns').spec)).toEqual(['left', 'left', 'left', 'right'])
    expect(hinges(setDoors(columns(sized(1200, 2400, 600), 2), ['c-2', 'c-3'], 1))).toEqual(['left', 'right'])
    expect(hinges(divide(resizePiece(three, { widthMm: 1200 }), all, 2, 'columns').spec)).toEqual(['left', 'right'])
  })

  it('a door over compartments takes the doors under it away', () => {
    const across = setDoors(wardrobe(1200), ['c-2', 'c-3'], 2, true)
    expect(checkCompartmentPiece(across)).toBeNull()
    expect(across.root.doors).toEqual([{ from: 0, to: 1, leaves: 2, hinge: 'left' }])
    expect(leavesOf(across.root).map((leaf) => leaf.doors.length)).toEqual([0, 0, 1])
  })
})
