import { beforeEach, describe, expect, it } from 'vitest'
import { checkCompartmentPiece } from '@core/compartment/check'
import { resizePiece, setPartSize } from '@core/compartment/edit'
import {
  isSplit,
  leavesOf,
  CONTENT_TYPES,
  type CompartmentPieceSpec,
  type ContentType
} from '@core/compartment/spec'
import { createStarterSpec } from '@core/compartment/starters'
import { compartmentPieceOf, isCompartmentPieceDesign } from '@core/design'
import { useAppStore } from '@state/store'
import {
  compartmentNumbers,
  contentOptions,
  countOptions,
  divideOptions,
  doorOptions,
  hingeOf,
  levelAround,
  partSizeRange,
  sizeChains,
  type DoorChoice,
  type Option
} from '../offers'

const state = () => useAppStore.getState()

function spec(): CompartmentPieceSpec {
  const design = state().scene.cabinets[0].design
  if (!isCompartmentPieceDesign(design)) {
    throw new Error('no compartment piece')
  }
  return design.spec
}

const selected = (): readonly string[] => state().editor.selectedCompartmentIds

function choose<V>(options: readonly Option<V>[], value: V): void {
  const chosen = options.find((option) => option.value === value)
  if (chosen === undefined || chosen.problem !== null) {
    throw new Error(`${String(value)} is not offered: ${JSON.stringify(chosen?.problem)}`)
  }
  state().editPiece(chosen.edit)
}

const typed = (field: 'widthMm' | 'heightMm' | 'depthMm', mm: number): void =>
  state().updateSelectedDesign(compartmentPieceOf(resizePiece(spec(), { [field]: mm })), field)
const divideIn = (count: number): void => choose(divideOptions(spec(), selected(), 'columns').options, count)
const fill = (type: ContentType): void => choose(contentOptions(spec(), selected(), CONTENT_TYPES).options, type)
const doors = (count: DoorChoice): void => choose(doorOptions(spec(), selected(), false).options, count)

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true)
  state().openStarters()
})

describe('the two example pieces, built from Empty along the clicks of the plan', () => {
  it('TV bench', () => {
    state().addCompartmentPiece('empty', '')
    typed('widthMm', 2400)
    typed('heightMm', 400)
    typed('depthMm', 400)
    state().updateSelectedDesign(compartmentPieceOf({ ...spec(), mountingHeightMm: 300, onPlinth: false }))
    divideIn(3)
    fill('drawers')
    expect(state().gateNotice).toBeNull()
    expect(spec()).toMatchObject({ widthMm: 2400, heightMm: 400, depthMm: 400, mountingHeightMm: 300 })
    expect(leavesOf(spec().root).map((leaf) => leaf.content)).toEqual(
      Array.from({ length: 3 }, () => ({ type: 'drawers', count: 1 }))
    )
  })

  it('wardrobe', () => {
    state().addCompartmentPiece('empty', '')
    typed('widthMm', 1800)
    typed('heightMm', 2400)
    typed('depthMm', 600)
    divideIn(3)
    doors(1)
    const [first, second, third] = selected()
    state().selectCompartment(first)
    fill('shelves')
    state().selectCompartment(second)
    fill('rail')
    state().selectCompartment(third)
    fill('drawers')
    expect(leavesOf(spec().root).map((leaf) => [leaf.content, leaf.doors[0].leaves, leaf.doors[0].hinge])).toEqual([
      [{ type: 'shelves', count: 4 }, 1, 'left'],
      [{ type: 'rail' }, 1, 'left'],
      [{ type: 'drawers', count: 4 }, 1, 'right']
    ])
  })
})

describe('what the panel offers', () => {
  const wardrobe = createStarterSpec('wardrobe')
  const columns = leavesOf(wardrobe.root).map((leaf) => leaf.id)

  it('counts the division of all neighbours in their own direction, and one for each in the other', () => {
    expect(divideOptions(wardrobe, columns, 'columns').value).toBe(3)
    expect(divideOptions(wardrobe, columns, 'rows').value).toBe(1)
    expect(divideOptions(wardrobe, [wardrobe.root.id], 'columns').value).toBe(3)
    expect(divideOptions(wardrobe, [columns[0]], 'columns').value).toBe(1)
  })

  it('names the reason when a division does not fit', () => {
    const narrow = { ...createStarterSpec('empty'), widthMm: 400 }
    const { options } = divideOptions(narrow, [narrow.root.id], 'columns')
    expect(options.map((option) => option.problem?.code ?? null)).toEqual([null, null, null, 'too-small', 'too-small'])
  })

  it('says that one door is too wide instead of quietly making two', () => {
    const empty = createStarterSpec('empty')
    const { options } = doorOptions(empty, [empty.root.id], false)
    expect(options.map((option) => option.problem)).toEqual([
      null,
      { code: 'door-wide', ownerId: 'c-1', leaves: 1, maxMm: 600, hasMm: 1196 },
      null
    ])
  })

  it('offers doors across neighbours only', () => {
    expect(doorOptions(wardrobe, columns, false)).toMatchObject({ value: 1, across: false, neighbours: true })
    expect(doorOptions(wardrobe, [columns[0], columns[2]], true).neighbours).toBe(false)
    const bench = createStarterSpec('tv-bench')
    const [first, second] = leavesOf(bench.root).map((leaf) => leaf.id)
    const made = doorOptions(bench, [first, second], true).options[2]
    expect(made.problem).toBeNull()
    expect(doorOptions(made.edit.spec, [first, second], false)).toMatchObject({ value: 2, across: true })
    expect(doorOptions(made.edit.spec, [first], false).sharedWithOthers).toBe(true)
  })

  it('steps the count of every selected compartment and stops with a reason', () => {
    const { widthMm } = wardrobe
    const shelves = contentOptions(wardrobe, columns, ['shelves']).options[0].edit.spec
    expect(countOptions(shelves, columns)).toMatchObject({ type: 'shelves', lowest: 4, highest: 4 })
    const more = countOptions(shelves, columns)?.more.edit.spec ?? shelves
    expect(leavesOf(more.root).map((leaf) => leaf.content)).toEqual(
      Array.from({ length: 3 }, () => ({ type: 'shelves', count: 5 }))
    )
    expect(more.widthMm).toBe(widthMm)
    expect(countOptions(wardrobe, columns)).toBeNull()
  })

  it('knows the hinge side, and when there is no single door', () => {
    expect(hingeOf(wardrobe.root, [columns[2]])).toBe('right')
    expect(hingeOf(wardrobe.root, columns)).toBeNull()
    expect(hingeOf(createStarterSpec('bookcase').root, ['c-1'])).toBe('none')
    const pair = doorOptions(wardrobe, [columns[0]], false).options[2].edit.spec
    expect(hingeOf(pair.root, [columns[0]])).toBe('none')
    expect(hingeOf(pair.root, columns)).toBe('none')
    expect(hingeOf(pair.root, columns.slice(1))).toBeNull()
    const stacked = divideOptions(wardrobe, [columns[2]], 'rows').options[1].edit
    expect(hingeOf(stacked.spec.root, [columns[0], ...stacked.selectedIds])).toBeNull()
  })

  it('numbers the compartments from left to right and finds the level around one', () => {
    expect([...compartmentNumbers(wardrobe.root).values()]).toEqual([1, 2, 3])
    expect(levelAround(wardrobe.root, [columns[1]])).toEqual(columns)
    expect(levelAround(wardrobe.root, columns)).toBeNull()
  })

  it('lists the sizes from the selected compartment outwards', () => {
    const divided = divideOptions(wardrobe, [columns[2]], 'rows').options[1].edit
    const chains = sizeChains(divided.spec, divided.selectedIds)
    expect(chains.map((chain) => [chain.direction, chain.parts.length])).toEqual([
      ['rows', 2],
      ['columns', 3]
    ])
    const fixed = setPartSize(wardrobe, columns[0], 400)
    expect(sizeChains(fixed, []).at(0)?.parts.map((part) => [part.size, part.toMm - part.fromMm])).toEqual([
      [400, 400],
      ['equal', 664],
      ['equal', 664]
    ])
    expect(isSplit(fixed.root)).toBe(true)
  })
})

describe('the sizes one compartment can take', () => {
  it.each(['wardrobe', 'tv-bench'] as const)('names the smallest and the largest that work: %s', (starter) => {
    const piece = createStarterSpec(starter)
    const [{ parts }] = sizeChains(piece, [])
    const { id, fromMm, toMm } = parts[0]
    const { minMm, maxMm } = partSizeRange(piece, id, toMm - fromMm, piece.widthMm)
    const problem = (mm: number) => checkCompartmentPiece(setPartSize(piece, id, mm))
    expect(minMm).toBeLessThan(toMm - fromMm)
    expect(maxMm).toBeGreaterThan(toMm - fromMm)
    expect([problem(minMm), problem(maxMm)]).toEqual([null, null])
    expect(problem(minMm - 1)).not.toBeNull()
    expect(problem(maxMm + 1)).not.toBeNull()
  })
})
