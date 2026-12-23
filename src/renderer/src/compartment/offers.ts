import {
  checkCompartmentPiece,
  type PieceProblem
} from '@core/compartment/check'
import {
  defaultContent,
  divide,
  doorOver,
  neighbourSpan,
  setContent,
  setDoors,
  setPartSize,
  wholeSplit,
  type PieceEdit
} from '@core/compartment/edit'
import { areaWidth, layoutPiece } from '@core/compartment/layout'
import {
  contentCount,
  findCompartment,
  isSplit,
  leavesOf,
  placeOf,
  MAX_DOOR_LEAF_MM,
  type Compartment,
  type CompartmentPieceSpec,
  type ContentType,
  type HingeSide,
  type LeafContent,
  type LeafCount,
  type PartSize,
  type Split,
  type SplitDirection
} from '@core/compartment/spec'

export interface Option<V> {
  readonly value: V
  readonly edit: PieceEdit
  readonly problem: PieceProblem | null
}

export type DoorChoice = 0 | LeafCount
export const DOOR_CHOICES: readonly DoorChoice[] = [0, 1, 2]
export const PART_COUNTS: readonly number[] = [1, 2, 3, 4, 5]

function same<V>(values: readonly V[]): V | null {
  return values.length > 0 && values.every((value) => value === values[0]) ? values[0] : null
}

function option<V>(value: V, edit: PieceEdit): Option<V> {
  return { value, edit, problem: checkCompartmentPiece(edit.spec) }
}

function partIds(split: Split): readonly string[] {
  return split.parts.map((part) => part.content.id)
}

export function leafIdsIn(root: Compartment, ids: readonly string[]): readonly string[] {
  return ids.flatMap((id) => {
    const node = findCompartment(root, id)
    return node === null ? [] : leavesOf(node).map((leaf) => leaf.id)
  })
}

export function compartmentNumbers(root: Compartment): ReadonlyMap<string, number> {
  return new Map(leavesOf(root).map((leaf, index) => [leaf.id, index + 1]))
}

export function levelAround(root: Compartment, ids: readonly string[]): readonly string[] | null {
  if (ids.length === 0) {
    return null
  }
  const whole = wholeSplit(root, ids)
  const place = placeOf(root, whole === null ? ids[0] : whole.id)
  return place === null ? null : partIds(place.split)
}

function levelOf(root: Compartment, ids: readonly string[]): readonly string[] {
  const only = ids.length === 1 ? findCompartment(root, ids[0]) : null
  return only !== null && isSplit(only) ? partIds(only) : ids
}

export function dividedDirection(root: Compartment, ids: readonly string[]): SplitDirection | null {
  return wholeSplit(root, levelOf(root, ids))?.direction ?? null
}

export function divideOptions(
  spec: CompartmentPieceSpec,
  ids: readonly string[],
  direction: SplitDirection
): { readonly value: number; readonly options: readonly Option<number>[] } {
  const level = levelOf(spec.root, ids)
  const whole = wholeSplit(spec.root, level)
  const along = whole !== null && whole.direction === direction
  const targets = along ? level : leafIdsIn(spec.root, level)
  return {
    value: along ? whole.parts.length : 1,
    options: PART_COUNTS.map((count) => option(count, divide(spec, targets, count, direction)))
  }
}

function withContent(
  spec: CompartmentPieceSpec,
  ids: readonly string[],
  contentOf: (id: string) => LeafContent
): PieceEdit {
  return { spec: setContent(spec, leafIdsIn(spec.root, ids), contentOf), selectedIds: ids }
}

function contentsOf(root: Compartment, ids: readonly string[]): readonly LeafContent[] {
  return ids.flatMap((id) => {
    const node = findCompartment(root, id)
    return node === null ? [] : leavesOf(node).map((leaf) => leaf.content)
  })
}

export function contentOptions(
  spec: CompartmentPieceSpec,
  ids: readonly string[],
  types: readonly ContentType[]
): { readonly value: ContentType | null; readonly options: readonly Option<ContentType>[] } {
  const leaves = new Map(
    leafIdsIn(spec.root, ids).flatMap((id) => contentsOf(spec.root, [id]).map((content) => [id, content] as const))
  )
  return {
    value: same([...leaves.values()].map((content) => content.type)),
    options: types.map((type) =>
      option(
        type,
        withContent(spec, ids, (id) => {
          const content = leaves.get(id)
          return content?.type === type ? content : defaultContent(spec, id, type)
        })
      )
    )
  }
}

export interface CountOptions {
  readonly type: 'shelves' | 'drawers'
  readonly lowest: number
  readonly highest: number
  readonly fewer: Option<-1>
  readonly more: Option<1>
}

export function countOptions(spec: CompartmentPieceSpec, ids: readonly string[]): CountOptions | null {
  const contents = contentsOf(spec.root, ids)
  const type = same(contents.map((content) => content.type))
  if (type !== 'shelves' && type !== 'drawers') {
    return null
  }
  const counts = contents.map((content) => contentCount(content) ?? 0)
  const stepped = (delta: number): PieceEdit => {
    const byId = new Map(leafIdsIn(spec.root, ids).map((id, index) => [id, counts[index] + delta]))
    return withContent(spec, ids, (id) => ({ type, count: byId.get(id) ?? 1 }))
  }
  return {
    type,
    lowest: Math.min(...counts),
    highest: Math.max(...counts),
    fewer: option(-1, stepped(-1)),
    more: option(1, stepped(1))
  }
}

export interface DoorOptions {
  readonly value: DoorChoice | null
  readonly across: boolean
  readonly neighbours: boolean
  readonly sharedWithOthers: boolean
  readonly options: readonly Option<DoorChoice>[]
}

function doorsOver(root: Compartment, ids: readonly string[]): readonly DoorChoice[] {
  return ids.map((id) => doorOver(root, id)?.group.leaves ?? 0)
}

export function coveringKeys(root: Compartment, ids: readonly string[]): readonly (string | null)[] {
  return ids.map((id) => {
    const door = doorOver(root, id)
    return door === null ? null : `${door.ownerId}:${door.groupIndex}`
  })
}

export function doorsAreAcross(root: Compartment, ids: readonly string[]): boolean {
  return ids.length > 1 && same(coveringKeys(root, ids)) !== null
}

function doorProblem(spec: CompartmentPieceSpec, ids: readonly string[], wanted: DoorChoice): PieceProblem | null {
  if (doorsOver(spec.root, ids).every((leaves) => leaves === wanted)) {
    return null
  }
  const keys = coveringKeys(spec.root, ids)
  const wide = layoutPiece(spec).doors.find(
    (door) => keys.includes(`${door.ownerId}:${door.groupIndex}`) && door.group.leaves !== wanted
  )
  return wide === undefined
    ? null
    : { code: 'door-wide', ownerId: wide.ownerId, leaves: 1, maxMm: MAX_DOOR_LEAF_MM, hasMm: areaWidth(wide.front) }
}

export function doorOptions(
  spec: CompartmentPieceSpec,
  ids: readonly string[],
  across: boolean
): DoorOptions {
  const { root } = spec
  const together = across && neighbourSpan(root, ids) !== null
  return {
    value: same(doorsOver(root, ids)),
    across: doorsAreAcross(root, ids),
    neighbours: neighbourSpan(root, ids) !== null,
    sharedWithOthers: ids.length === 1 && (doorOver(root, ids[0])?.across ?? false),
    options: DOOR_CHOICES.map((leaves) => {
      const made = option(leaves, { spec: setDoors(spec, ids, leaves, together), selectedIds: ids })
      return { ...made, problem: made.problem ?? doorProblem(made.edit.spec, ids, leaves) }
    })
  }
}

export function hingeOf(root: Compartment, ids: readonly string[]): HingeSide | null | 'none' {
  const groups = leafIdsIn(root, ids).flatMap((id) => doorOver(root, id)?.group ?? [])
  return groups.length === 0 || groups.some((group) => group.leaves !== 1)
    ? 'none'
    : same(groups.map((group) => group.hinge))
}

export interface ChainPart {
  readonly id: string
  readonly size: PartSize
  readonly fromMm: number
  readonly toMm: number
}

export interface SizeChain {
  readonly splitId: string
  readonly direction: SplitDirection
  readonly parts: readonly ChainPart[]
}

export function sizeChains(spec: CompartmentPieceSpec, ids: readonly string[]): readonly SizeChain[] {
  const boxes = new Map(layoutPiece(spec).compartments.map((box) => [box.node.id, box]))
  const chains: SizeChain[] = []
  let node = findCompartment(spec.root, ids[0] ?? spec.root.id)
  while (node !== null) {
    if (isSplit(node)) {
      const { direction } = node
      chains.push({
        splitId: node.id,
        direction,
        parts: node.parts.flatMap((part) => {
          const area = boxes.get(part.content.id)?.area
          return area === undefined
            ? []
            : [
                {
                  id: part.content.id,
                  size: part.size,
                  fromMm: direction === 'columns' ? area.left : area.bottom,
                  toMm: direction === 'columns' ? area.right : area.top
                }
              ]
        })
      })
    }
    node = placeOf(spec.root, node.id)?.split ?? null
  }
  return chains
}

export function partSizeRange(
  spec: CompartmentPieceSpec,
  id: string,
  nowMm: number,
  totalMm: number
): { readonly minMm: number; readonly maxMm: number } {
  const fits = (mm: number): boolean => checkCompartmentPiece(setPartSize(spec, id, mm)) === null
  const furthest = (from: number, to: number): number => {
    let [good, bad] = [from, to]
    while (Math.abs(bad - good) > 1) {
      const middle = Math.trunc((good + bad) / 2)
      if (fits(middle)) {
        good = middle
      } else {
        bad = middle
      }
    }
    return good
  }
  return { minMm: furthest(Math.ceil(nowMm), 0), maxMm: furthest(Math.floor(nowMm), Math.ceil(totalMm)) }
}
