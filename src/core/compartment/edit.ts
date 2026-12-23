import { FRONT_GAP_MM } from '../catalog/parts'
import { CUSTOM_DRAWER_LIMITS } from '../customPiece'
import { doorLeafMm } from './check'
import { areaHeight, areaWidth, frontAreaOf, layoutPiece } from './layout'
import {
  emptyLeaf,
  findCompartment,
  isSplit,
  nextCompartmentNumber,
  placeOf,
  DRAWER_COUNT,
  MAX_DOOR_LEAF_MM,
  type Compartment,
  type CompartmentPieceSpec,
  type ContentType,
  type DoorGroup,
  type HingeSide,
  type Leaf,
  type LeafContent,
  type LeafCount,
  type PartSize,
  type Split,
  type SplitDirection
} from './spec'

export interface PieceEdit {
  readonly spec: CompartmentPieceSpec
  readonly selectedIds: readonly string[]
}

export interface CoveringDoor {
  readonly ownerId: string
  readonly groupIndex: number
  readonly group: DoorGroup
  readonly across: boolean
}

function mapCompartment(
  node: Compartment,
  id: string,
  change: (node: Compartment) => Compartment
): Compartment {
  if (node.id === id) {
    return change(node)
  }
  if (!isSplit(node)) {
    return node
  }
  let changed = false
  const parts = node.parts.map((part) => {
    const content = mapCompartment(part.content, id, change)
    if (content === part.content) {
      return part
    }
    changed = true
    return { ...part, content }
  })
  return changed ? { ...node, parts } : node
}

function withRoot(spec: CompartmentPieceSpec, root: Compartment): CompartmentPieceSpec {
  return root === spec.root ? spec : { ...spec, root }
}

function changeEach(
  spec: CompartmentPieceSpec,
  ids: readonly string[],
  change: (node: Compartment) => Compartment
): CompartmentPieceSpec {
  return withRoot(
    spec,
    ids.reduce((root, id) => mapCompartment(root, id, change), spec.root)
  )
}

function withoutDoorsInside(node: Compartment): Compartment {
  if (!isSplit(node)) {
    return node.doors.length === 0 ? node : { ...node, doors: [] }
  }
  return {
    ...node,
    doors: [],
    parts: node.parts.map((part) => ({ ...part, content: withoutDoorsInside(part.content) }))
  }
}

export function hingeFor(index: number, count: number, direction: SplitDirection): HingeSide {
  return direction === 'columns' && index > 0 && index === count - 1 ? 'right' : 'left'
}

function ownDoors(node: Compartment, leaves: LeafCount, hinge: HingeSide): readonly DoorGroup[] {
  return [{ from: 0, to: isSplit(node) ? node.parts.length - 1 : 0, leaves, hinge }]
}

function defaultHinge(root: Compartment, id: string): HingeSide {
  const place = placeOf(root, id)
  if (place === null) {
    return 'left'
  }
  return place.split.direction === 'rows'
    ? defaultHinge(root, place.split.id)
    : hingeFor(place.index, place.split.parts.length, 'columns')
}

export function doorOver(root: Compartment, id: string): CoveringDoor | null {
  const node = findCompartment(root, id)
  if (node === null) {
    return null
  }
  const last = isSplit(node) ? node.parts.length - 1 : 0
  const own = node.doors.findIndex((group) => group.from === 0 && group.to === last)
  if (own >= 0) {
    return { ownerId: node.id, groupIndex: own, group: node.doors[own], across: false }
  }
  const place = placeOf(root, id)
  if (place === null) {
    return null
  }
  const groupIndex = place.split.doors.findIndex(
    (group) => group.from <= place.index && place.index <= group.to
  )
  if (groupIndex >= 0) {
    const group = place.split.doors[groupIndex]
    return { ownerId: place.split.id, groupIndex, group, across: group.to > group.from }
  }
  const above = doorOver(root, place.split.id)
  return above === null ? null : { ...above, across: true }
}

function withoutDoorOver(root: Compartment, id: string): Compartment {
  const door = doorOver(root, id)
  return door === null
    ? root
    : mapCompartment(root, door.ownerId, (node) => ({
        ...node,
        doors: node.doors.filter((_group, index) => index !== door.groupIndex)
      }))
}

export function sharedSplit(root: Compartment, ids: readonly string[]): Split | null {
  const place = ids.length < 2 ? null : placeOf(root, ids[0])
  if (place === null) {
    return null
  }
  const own = place.split.parts.map((part) => part.content.id)
  return ids.every((id) => own.includes(id)) ? place.split : null
}

export function wholeSplit(root: Compartment, ids: readonly string[]): Split | null {
  const split = sharedSplit(root, ids)
  return split !== null && new Set(ids).size === split.parts.length ? split : null
}

export function neighbourSpan(
  root: Compartment,
  ids: readonly string[]
): { readonly split: Split; readonly from: number; readonly to: number } | null {
  const split = sharedSplit(root, ids)
  if (split === null) {
    return null
  }
  const places = split.parts.flatMap((part, index) => (ids.includes(part.content.id) ? [index] : []))
  const from = places[0]
  const to = places[places.length - 1]
  return to - from + 1 === places.length ? { split, from, to } : null
}

function dividedLeaf(leaf: Leaf, count: number, direction: SplitDirection, firstNumber: number): Split {
  const door = leaf.doors[0]
  const ownDoor = door !== undefined && direction === 'columns'
  return {
    id: leaf.id,
    direction,
    parts: Array.from({ length: count }, (_, index) => ({
      size: 'equal' as const,
      content: {
        id: `c-${firstNumber + index}`,
        content: leaf.content,
        doors: ownDoor
          ? [{ from: 0, to: 0, leaves: 1 as const, hinge: hingeFor(index, count, direction) }]
          : []
      }
    })),
    doors: door !== undefined && !ownDoor ? [{ ...door, from: 0, to: count - 1 }] : []
  }
}

function withHinges(node: Compartment, hinge: HingeSide): Compartment {
  return node.doors.every((group) => group.hinge === hinge)
    ? node
    : { ...node, doors: node.doors.map((group) => ({ ...group, hinge })) }
}

function redivided(split: Split, count: number, firstNumber: number): Split {
  const before = split.parts.length
  const hinged = (node: Compartment, from: number, to: number): Compartment => {
    const usual = hingeFor(from, before, split.direction)
    return split.direction === 'columns' &&
      node.doors.every((group) => coversWhole(node, group) && group.hinge === usual)
      ? withHinges(node, hingeFor(to, count, split.direction))
      : node
  }
  const last = split.parts[split.parts.length - 1].content
  const parts = Array.from({ length: count }, (_, index) => ({
    size: 'equal' as const,
    content:
      index < split.parts.length
        ? hinged(split.parts[index].content, index, index)
        : isSplit(last)
          ? emptyLeaf(`c-${firstNumber + index}`)
          : { ...hinged(last, before - 1, index), id: `c-${firstNumber + index}` }
  }))
  return {
    ...split,
    parts,
    doors: split.doors.flatMap((group) => {
      if (group.from === 0 && group.to === split.parts.length - 1) {
        return [{ ...group, to: count - 1 }]
      }
      return group.to < count ? [group] : []
    })
  }
}

export function divide(
  spec: CompartmentPieceSpec,
  ids: readonly string[],
  count: number,
  direction: SplitDirection
): PieceEdit {
  const whole = wholeSplit(spec.root, ids)
  if (whole !== null && whole.direction === direction) {
    const first = whole.parts[0].content
    const next =
      count === 1
        ? {
            ...(isSplit(first) ? emptyLeaf(whole.id) : { ...first, id: whole.id }),
            doors: whole.doors.length > 0 || first.doors.length > 0
              ? [{ from: 0, to: 0, leaves: 1 as const, hinge: defaultHinge(spec.root, whole.id) }]
              : []
          }
        : redivided(whole, count, nextCompartmentNumber(spec.root))
    const divided = settleDoors(changeEach(spec, [whole.id], () => next))
    return {
      spec: divided,
      selectedIds: isSplit(next) ? next.parts.map((part) => part.content.id) : [next.id]
    }
  }
  if (count === 1) {
    return { spec, selectedIds: ids }
  }
  let root = spec.root
  const selectedIds: string[] = []
  for (const id of ids) {
    root = mapCompartment(root, id, (node) => {
      if (isSplit(node)) {
        return node
      }
      const split = dividedLeaf(node, count, direction, nextCompartmentNumber(root))
      selectedIds.push(...split.parts.map((part) => part.content.id))
      return split
    })
  }
  return selectedIds.length === 0
    ? { spec, selectedIds: ids }
    : { spec: settleDoors(withRoot(spec, root)), selectedIds }
}

export function defaultContent(spec: CompartmentPieceSpec, id: string, type: ContentType): LeafContent {
  if (type === 'empty' || type === 'rail') {
    return { type }
  }
  const box = layoutPiece(spec).compartments.find((compartment) => compartment.node.id === id)
  const heightMm = box === undefined ? 0 : areaHeight(box.area)
  if (type === 'shelves') {
    return { type, count: Math.min(4, Math.max(1, Math.floor(heightMm / 450))) }
  }
  const usual = Math.min(4, Math.max(1, Math.floor(heightMm / 300)))
  if (box === undefined || box.behindDoor) {
    return { type, count: usual }
  }
  const frontMm = areaHeight(frontAreaOf(spec, box.area)) + FRONT_GAP_MM
  const lowEnough = Math.ceil(frontMm / (CUSTOM_DRAWER_LIMITS.heightMm.max + FRONT_GAP_MM))
  return { type, count: Math.min(DRAWER_COUNT.max, Math.max(usual, lowEnough)) }
}

export function setContent(
  spec: CompartmentPieceSpec,
  ids: readonly string[],
  contentOf: (id: string) => LeafContent
): CompartmentPieceSpec {
  return changeEach(spec, ids, (node) => (isSplit(node) ? node : { ...node, content: contentOf(node.id) }))
}

export function setDoors(
  spec: CompartmentPieceSpec,
  ids: readonly string[],
  leaves: 0 | LeafCount,
  across = false
): CompartmentPieceSpec {
  let root = ids.reduce(withoutDoorOver, spec.root)
  root = ids.reduce((next, id) => mapCompartment(next, id, withoutDoorsInside), root)
  if (leaves === 0) {
    return withRoot(spec, root)
  }
  const span = across ? neighbourSpan(root, ids) : null
  if (span !== null) {
    const whole = span.from === 0 && span.to === span.split.parts.length - 1
    const hinge = whole
      ? defaultHinge(root, span.split.id)
      : span.split.direction === 'columns'
        ? hingeFor(span.to, span.split.parts.length, 'columns')
        : defaultHinge(root, span.split.id)
    return withRoot(
      spec,
      mapCompartment(root, span.split.id, (node) => ({
        ...node,
        doors: [...node.doors, { from: span.from, to: span.to, leaves, hinge }]
      }))
    )
  }
  return settleDoors(
    withRoot(
      spec,
      ids.reduce(
        (next, id) =>
          mapCompartment(next, id, (node) => ({ ...node, doors: ownDoors(node, leaves, defaultHinge(root, id)) })),
        root
      )
    )
  )
}

export function setHinge(
  spec: CompartmentPieceSpec,
  ids: readonly string[],
  hinge: HingeSide
): CompartmentPieceSpec {
  return ids.reduce((next, id) => {
    const door = doorOver(next.root, id)
    return door === null || door.group.hinge === hinge
      ? next
      : changeEach(next, [door.ownerId], (node) => ({
          ...node,
          doors: node.doors.map((group, index) => (index === door.groupIndex ? { ...group, hinge } : group))
        }))
  }, spec)
}

export function setPartSize(spec: CompartmentPieceSpec, id: string, size: PartSize): CompartmentPieceSpec {
  const place = placeOf(spec.root, id)
  if (place === null || place.split.parts[place.index].size === size) {
    return spec
  }
  return settleDoors(
    changeEach(spec, [place.split.id], (node) => {
      if (!isSplit(node)) {
        return node
      }
      const parts = node.parts.map((part, index) => (index === place.index ? { ...part, size } : part))
      if (parts.some((part) => part.size === 'equal')) {
        return { ...node, parts }
      }
      const free = place.index === parts.length - 1 ? parts.length - 2 : parts.length - 1
      return {
        ...node,
        parts: parts.map((part, index) => (index === free ? { ...part, size: 'equal' as const } : part))
      }
    })
  )
}

function coversWhole(node: Compartment, group: DoorGroup): boolean {
  return group.from === 0 && group.to === (isSplit(node) ? node.parts.length - 1 : 0)
}

export function settleDoors(spec: CompartmentPieceSpec): CompartmentPieceSpec {
  const wide = layoutPiece(spec).doors.filter(
    (door) => door.group.leaves === 1 && doorLeafMm(areaWidth(door.front), 1) > MAX_DOOR_LEAF_MM + 1e-6
  )
  return wide.reduce((next, door) => {
    const place = placeOf(next.root, door.ownerId)
    const node = findCompartment(next.root, door.ownerId)
    const together =
      node !== null &&
      coversWhole(node, door.group) &&
      place !== null &&
      place.split.direction === 'columns' &&
      place.split.parts[place.index].size === 'equal'
    const owners = together
      ? place.split.parts.filter((part) => part.size === 'equal').map((part) => part.content.id)
      : [door.ownerId]
    return changeEach(next, owners, (owner) => ({
      ...owner,
      doors: owner.doors.map((group, index) =>
        together ? (coversWhole(owner, group) ? { ...group, leaves: 2 as const } : group)
          : index === door.groupIndex ? { ...group, leaves: 2 as const } : group
      )
    }))
  }, spec)
}

export type PieceSize = Partial<Pick<CompartmentPieceSpec, 'widthMm' | 'heightMm' | 'depthMm'>>

export function resizePiece(
  spec: CompartmentPieceSpec,
  patch: PieceSize
): CompartmentPieceSpec {
  const whole = (field: keyof typeof patch): number => {
    const typed = patch[field]
    return typed === undefined || typed === spec[field] ? spec[field] : Math.round(typed)
  }
  return settleDoors({
    ...spec,
    widthMm: whole('widthMm'),
    heightMm: whole('heightMm'),
    depthMm: whole('depthMm')
  })
}
