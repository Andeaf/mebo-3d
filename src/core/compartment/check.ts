import { DRAWER_FRONT_MIN_HEIGHT_MM, DRAWER_MIN_CARCASS_DEPTH_MM } from '../catalog/drawer'
import { DOOR_THICKNESS_MM, FRONT_GAP_MM } from '../catalog/parts'
import { CUSTOM_DRAWER_LIMITS } from '../customPiece'
import { FRONT_GRAINS } from '../panel'
import { areaHeight, areaWidth, frontAreaOf, layoutPiece, type Area, type CompartmentBox } from './layout'
import {
  compartmentNumberOf,
  compartmentsOf,
  contentCount,
  depthOf,
  isSplit,
  COMPARTMENT_PIECE_LIMITS,
  DIVIDER_MM,
  DRAWER_COUNT,
  INNER_DRAWER_CLEARANCE_MM,
  INNER_DRAWER_FRONT_HEIGHT_MM,
  INNER_DRAWER_SETBACK_MM,
  LEAF_COUNTS,
  MAX_COMPARTMENTS,
  MAX_DEPTH,
  MAX_DOOR_LEAF_MM,
  type LeafCount,
  MAX_NAME_LENGTH,
  MAX_PARTS_PER_SPLIT,
  MIN_COMPARTMENT_MM,
  MIN_DOOR_LEAF_MM,
  MIN_RAIL_COMPARTMENT_HEIGHT_MM,
  MIN_SHELF_OPENING_MM,
  SHELF_COUNT,
  type Compartment,
  type CompartmentPieceSpec,
  type ContentType
} from './spec'

export type PieceField = 'widthMm' | 'heightMm' | 'depthMm' | 'mountingHeightMm'
export type PieceContent = ContentType | 'inner-drawers'

export type PieceProblem =
  | { readonly code: 'limit'; readonly field: PieceField; readonly minMm: number; readonly maxMm: number }
  | {
      readonly code: 'too-small'
      readonly axis: 'width' | 'height'
      readonly compartmentId: string
      readonly content: PieceContent
      readonly count: number | null
      readonly neededMm: number
      readonly hasMm: number
      readonly pieceMinMm: number | null
    }
  | { readonly code: 'drawer-depth'; readonly inner: boolean; readonly minMm: number }
  | {
      readonly code: 'drawer-front'
      readonly axis: 'width' | 'height'
      readonly compartmentId: string
      readonly maxMm: number
      readonly hasMm: number
    }
  | {
      readonly code: 'door-wide'
      readonly ownerId: string
      readonly leaves: LeafCount
      readonly maxMm: number
      readonly hasMm: number
    }
  | { readonly code: 'door-narrow'; readonly ownerId: string; readonly minMm: number; readonly hasMm: number }
  | { readonly code: 'structure'; readonly detail: string }

const FITS_MM = 1e-6

interface Needs {
  readonly widthMm: number
  readonly heightMm: number
  readonly content: PieceContent
}

function needsOf(node: Compartment, behindDoor: boolean): Needs {
  if (isSplit(node)) {
    return { widthMm: MIN_COMPARTMENT_MM, heightMm: MIN_COMPARTMENT_MM, content: 'empty' }
  }
  const { content } = node
  switch (content.type) {
    case 'empty':
      return { widthMm: MIN_COMPARTMENT_MM, heightMm: MIN_COMPARTMENT_MM, content: 'empty' }
    case 'rail':
      return { widthMm: MIN_COMPARTMENT_MM, heightMm: MIN_RAIL_COMPARTMENT_HEIGHT_MM, content: 'rail' }
    case 'shelves':
      return {
        widthMm: MIN_COMPARTMENT_MM,
        heightMm: Math.max(
          MIN_COMPARTMENT_MM,
          content.count * DIVIDER_MM + (content.count + 1) * MIN_SHELF_OPENING_MM
        ),
        content: 'shelves'
      }
    case 'drawers':
      return behindDoor || node.doors.length > 0
        ? {
            widthMm: CUSTOM_DRAWER_LIMITS.widthMm.min + 2 * INNER_DRAWER_CLEARANCE_MM,
            heightMm:
              content.count * (INNER_DRAWER_FRONT_HEIGHT_MM + FRONT_GAP_MM) + INNER_DRAWER_CLEARANCE_MM,
            content: 'inner-drawers'
          }
        : {
            widthMm: CUSTOM_DRAWER_LIMITS.widthMm.min,
            heightMm: Math.max(
              MIN_COMPARTMENT_MM,
              content.count * DRAWER_FRONT_MIN_HEIGHT_MM + (content.count - 1) * FRONT_GAP_MM
            ),
            content: 'drawers'
          }
  }
}

function has(area: Area, axis: 'width' | 'height'): number {
  return axis === 'width' ? areaWidth(area) : areaHeight(area)
}

function isBigEnough(spec: CompartmentPieceSpec, axis: 'width' | 'height'): boolean {
  const { compartments, doors } = layoutPiece(spec)
  return (
    compartments.every((box) => {
      const needs = needsOf(box.node, box.behindDoor)
      return has(box.area, axis) >= (axis === 'width' ? needs.widthMm : needs.heightMm) - FITS_MM
    }) &&
    (axis === 'height' ||
      doors.every(
        (door) => doorLeafMm(areaWidth(door.front), door.group.leaves) >= MIN_DOOR_LEAF_MM - FITS_MM
      ))
  )
}

function isSmallEnough(spec: CompartmentPieceSpec, axis: 'width' | 'height'): boolean {
  const { compartments, doors } = layoutPiece(spec)
  return (
    compartments.every((box) => {
      const problem = drawerFrontProblem(spec, box)
      return problem === null || problem.code !== 'drawer-front' || problem.axis !== axis
    }) &&
    (axis === 'height' ||
      doors.every((door) => doorLeafMm(areaWidth(door.front), MOST_LEAVES) <= MAX_DOOR_LEAF_MM + FITS_MM))
  )
}

const MOST_LEAVES = Math.max(...LEAF_COUNTS)
const AXIS_OF = { widthMm: 'width', heightMm: 'height' } as const

export function smallestPieceMm(spec: CompartmentPieceSpec, field: 'widthMm' | 'heightMm'): number {
  let { min, max } = COMPARTMENT_PIECE_LIMITS[field]
  while (min < max) {
    const middle = Math.floor((min + max) / 2)
    if (isBigEnough({ ...spec, [field]: middle }, AXIS_OF[field])) {
      max = middle
    } else {
      min = middle + 1
    }
  }
  return min
}

function smallestThatWorks(spec: CompartmentPieceSpec, field: 'widthMm' | 'heightMm'): number | null {
  const minMm = smallestPieceMm(spec, field)
  const resized = { ...spec, [field]: minMm }
  const axis = AXIS_OF[field]
  return minMm > spec[field] && isBigEnough(resized, axis) && isSmallEnough(resized, axis) ? minMm : null
}

function structureErrors(spec: CompartmentPieceSpec): readonly string[] {
  const errors: string[] = []
  if (spec.name.length > MAX_NAME_LENGTH) {
    errors.push(`name must be at most ${MAX_NAME_LENGTH} characters (got ${spec.name.length})`)
  }
  for (const field of ['carcassMaterialId', 'backMaterialId', 'edgeBandMaterialId'] as const) {
    if (spec[field].length === 0) {
      errors.push(`${field} must not be empty`)
    }
  }
  if (!FRONT_GRAINS.includes(spec.frontGrain)) {
    errors.push(`frontGrain must be one of ${FRONT_GRAINS.join(', ')} (got ${spec.frontGrain})`)
  }
  if (spec.onPlinth && spec.mountingHeightMm > 0) {
    errors.push('onPlinth must be false while the piece hangs')
  }
  if (depthOf(spec.root) > MAX_DEPTH) {
    errors.push(`root is split more than ${MAX_DEPTH} levels deep`)
    return errors
  }
  const all = compartmentsOf(spec.root)
  if (all.length > MAX_COMPARTMENTS) {
    errors.push(`root holds more than ${MAX_COMPARTMENTS} compartments (got ${all.length})`)
  }
  const seen = new Set<string>()
  const visit = (node: Compartment, path: string, behindDoor: boolean): void => {
    if (compartmentNumberOf(node.id) === null) {
      errors.push(`${path}.id must look like c-<n> (got ${JSON.stringify(node.id)})`)
    }
    if (seen.has(node.id)) {
      errors.push(`${path}.id is a duplicate (${node.id})`)
    }
    seen.add(node.id)
    const count = isSplit(node) ? node.parts.length : 1
    const covered = new Set<number>()
    node.doors.forEach((group, index) => {
      const at = `${path}.doors[${index}]`
      if (
        !Number.isInteger(group.from) ||
        !Number.isInteger(group.to) ||
        group.from < 0 ||
        group.to < group.from ||
        group.to >= count
      ) {
        errors.push(`${at} covers parts ${group.from} to ${group.to}, there are ${count}`)
        return
      }
      if (behindDoor) {
        errors.push(`${at} lies behind another door`)
      }
      for (let part = group.from; part <= group.to; part += 1) {
        if (covered.has(part)) {
          errors.push(`${at} covers part ${part} twice`)
        }
        covered.add(part)
      }
    })
    if (!isSplit(node)) {
      const amount = contentCount(node.content)
      const limit = node.content.type === 'drawers' ? DRAWER_COUNT : SHELF_COUNT
      if (amount !== null && (!Number.isInteger(amount) || amount < limit.min || amount > limit.max)) {
        errors.push(`${path}.content.count must be an integer between ${limit.min} and ${limit.max} (got ${amount})`)
      }
      return
    }
    if (count < 2 || count > MAX_PARTS_PER_SPLIT) {
      errors.push(`${path}.parts must hold 2 to ${MAX_PARTS_PER_SPLIT} parts (got ${count})`)
    }
    if (!node.parts.some((part) => part.size === 'equal')) {
      errors.push(`${path}.parts must hold at least one equal part`)
    }
    node.parts.forEach((part, index) => {
      if (part.size !== 'equal' && !(Number.isFinite(part.size) && part.size > 0)) {
        errors.push(`${path}.parts[${index}].size must be "equal" or a number above 0 (got ${part.size})`)
      }
      visit(part.content, `${path}.parts[${index}].content`, behindDoor || covered.has(index))
    })
  }
  visit(spec.root, 'root', false)
  return errors
}

function sizeProblem(
  spec: CompartmentPieceSpec,
  box: CompartmentBox,
  axis: 'width' | 'height'
): PieceProblem | null {
  const needs = needsOf(box.node, box.behindDoor)
  const neededMm = axis === 'width' ? needs.widthMm : needs.heightMm
  const hasMm = has(box.area, axis)
  if (hasMm >= neededMm - FITS_MM) {
    return null
  }
  return {
    code: 'too-small',
    axis,
    compartmentId: box.node.id,
    content: needs.content,
    count: isSplit(box.node) ? null : contentCount(box.node.content),
    neededMm,
    hasMm: Math.max(0, hasMm),
    pieceMinMm: smallestThatWorks(spec, axis === 'width' ? 'widthMm' : 'heightMm')
  }
}

function drawerFrontProblem(spec: CompartmentPieceSpec, box: CompartmentBox): PieceProblem | null {
  if (isSplit(box.node) || box.node.content.type !== 'drawers') {
    return null
  }
  const { widthMm, heightMm } = CUSTOM_DRAWER_LIMITS
  const front = frontAreaOf(spec, box.area)
  const wide = box.behindDoor ? areaWidth(box.area) - 2 * INNER_DRAWER_CLEARANCE_MM : areaWidth(front)
  if (wide > widthMm.max + FITS_MM) {
    return { code: 'drawer-front', axis: 'width', compartmentId: box.node.id, maxMm: widthMm.max, hasMm: wide }
  }
  const { count } = box.node.content
  const high = (areaHeight(front) - (count - 1) * FRONT_GAP_MM) / count
  return !box.behindDoor && high > heightMm.max + FITS_MM
    ? { code: 'drawer-front', axis: 'height', compartmentId: box.node.id, maxMm: heightMm.max, hasMm: high }
    : null
}

export function doorLeafMm(frontWidthMm: number, leaves: number): number {
  return (frontWidthMm - (leaves - 1) * FRONT_GAP_MM) / leaves
}

function drawerDepthProblem(
  spec: CompartmentPieceSpec,
  compartments: readonly CompartmentBox[]
): PieceProblem | null {
  const drawers = compartments.filter((box) => !isSplit(box.node) && box.node.content.type === 'drawers')
  const inner = drawers.some((box) => box.behindDoor)
  const minMm = DRAWER_MIN_CARCASS_DEPTH_MM + (inner ? INNER_DRAWER_SETBACK_MM + DOOR_THICKNESS_MM : 0)
  return drawers.length > 0 && spec.depthMm < minMm ? { code: 'drawer-depth', inner, minMm } : null
}

function belowLimit(spec: CompartmentPieceSpec, field: PieceField): PieceProblem {
  const { min, max } = COMPARTMENT_PIECE_LIMITS[field]
  const limit: PieceProblem = { code: 'limit', field, minMm: min, maxMm: max }
  if (field === 'mountingHeightMm') {
    return limit
  }
  const { compartments } = layoutPiece(spec)
  if (field === 'depthMm') {
    return drawerDepthProblem(spec, compartments) ?? limit
  }
  const pieceMinMm = smallestThatWorks(spec, field)
  if (pieceMinMm === null || pieceMinMm <= min) {
    return limit
  }
  const atLimit = layoutPiece({ ...spec, [field]: min }).compartments.filter(({ node }) => !isSplit(node))
  const tight = atLimit.find((box) => sizeProblem(spec, box, AXIS_OF[field]) !== null)
  const typed = compartments.find((box) => box.node.id === tight?.node.id)
  return (typed === undefined ? null : sizeProblem(spec, typed, AXIS_OF[field])) ?? { ...limit, minMm: pieceMinMm }
}

export function checkCompartmentPiece(spec: CompartmentPieceSpec): PieceProblem | null {
  const structure = structureErrors(spec)
  if (structure.length > 0) {
    return { code: 'structure', detail: structure.join('; ') }
  }
  for (const field of ['widthMm', 'heightMm', 'depthMm', 'mountingHeightMm'] as const) {
    const { min, max } = COMPARTMENT_PIECE_LIMITS[field]
    const value = spec[field]
    if (!Number.isFinite(value) || value > max) {
      return { code: 'limit', field, minMm: min, maxMm: max }
    }
    if (value < min) {
      return belowLimit(spec, field)
    }
  }
  const { compartments, doors } = layoutPiece(spec)
  for (const box of compartments.filter(({ node }) => !isSplit(node))) {
    const problem = sizeProblem(spec, box, 'width') ?? sizeProblem(spec, box, 'height')
    if (problem !== null) {
      return problem
    }
  }
  for (const box of compartments) {
    const problem = drawerFrontProblem(spec, box)
    if (problem !== null) {
      return problem
    }
  }
  const depthProblem = drawerDepthProblem(spec, compartments)
  if (depthProblem !== null) {
    return depthProblem
  }
  for (const door of doors) {
    const leafMm = doorLeafMm(areaWidth(door.front), door.group.leaves)
    if (leafMm > MAX_DOOR_LEAF_MM + FITS_MM) {
      return { code: 'door-wide', ownerId: door.ownerId, leaves: door.group.leaves, maxMm: MAX_DOOR_LEAF_MM, hasMm: leafMm }
    }
    if (leafMm < MIN_DOOR_LEAF_MM - FITS_MM) {
      return { code: 'door-narrow', ownerId: door.ownerId, minMm: MIN_DOOR_LEAF_MM, hasMm: leafMm }
    }
  }
  return null
}

function describe(problem: PieceProblem): string {
  switch (problem.code) {
    case 'limit':
      return `${problem.field} must be between ${problem.minMm} and ${problem.maxMm}`
    case 'too-small':
      return `compartment ${problem.compartmentId} (${problem.content}) needs ${problem.neededMm} mm ${problem.axis}, it has ${problem.hasMm}`
    case 'drawer-depth':
      return `depthMm must be at least ${problem.minMm} for these drawers`
    case 'drawer-front':
      return `the drawer fronts of ${problem.compartmentId} are ${problem.hasMm} mm in ${problem.axis}, at most ${problem.maxMm} is possible`
    case 'door-wide':
      return `a door leaf of ${problem.ownerId} is ${problem.hasMm} mm wide, at most ${problem.maxMm} is possible`
    case 'door-narrow':
      return `a door leaf of ${problem.ownerId} is ${problem.hasMm} mm wide, at least ${problem.minMm} is needed`
    case 'structure':
      return problem.detail
  }
}

export function validateCompartmentPieceSpec(spec: CompartmentPieceSpec): string[] {
  const problem = checkCompartmentPiece(spec)
  return problem === null ? [] : [describe(problem)]
}
