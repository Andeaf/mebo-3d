import { FRONT_GRAINS } from '../panel'
import {
  fail,
  rejectUnknownKeys,
  requireArray,
  requireBoolean,
  requireFiniteNumber,
  requireOneOf,
  requireRecord,
  requireString
} from '../projectRead'
import {
  isSplit,
  CONTENT_TYPES,
  HINGE_SIDES,
  MAX_COMPARTMENTS,
  MAX_DEPTH,
  SPLIT_DIRECTIONS,
  type Compartment,
  type CompartmentPieceSpec,
  type DoorGroup,
  type LeafContent,
  type PartSize
} from './spec'

const SPEC_KEYS = [
  'name',
  'widthMm',
  'heightMm',
  'depthMm',
  'mountingHeightMm',
  'onPlinth',
  'carcassMaterialId',
  'backMaterialId',
  'edgeBandMaterialId',
  'frontGrain',
  'root'
] as const
const SPLIT_KEYS = ['id', 'direction', 'parts', 'doors'] as const
const PART_KEYS = ['size', 'content'] as const
const LEAF_KEYS = ['id', 'content', 'doors'] as const
const DOOR_KEYS = ['from', 'to', 'leaves', 'hinge'] as const

function serializeDoors(doors: readonly DoorGroup[]): readonly DoorGroup[] {
  return doors.map(({ from, to, leaves, hinge }) => ({ from, to, leaves, hinge }))
}

function serializeContent(content: LeafContent): LeafContent {
  return content.type === 'shelves' || content.type === 'drawers'
    ? { type: content.type, count: content.count }
    : { type: content.type }
}

function serializeCompartment(node: Compartment): Compartment {
  return isSplit(node)
    ? {
        id: node.id,
        direction: node.direction,
        parts: node.parts.map((part) => ({ size: part.size, content: serializeCompartment(part.content) })),
        doors: serializeDoors(node.doors)
      }
    : { id: node.id, content: serializeContent(node.content), doors: serializeDoors(node.doors) }
}

export function serializeCompartmentPieceSpec(spec: CompartmentPieceSpec): CompartmentPieceSpec {
  return {
    name: spec.name,
    widthMm: spec.widthMm,
    heightMm: spec.heightMm,
    depthMm: spec.depthMm,
    mountingHeightMm: spec.mountingHeightMm,
    onPlinth: spec.onPlinth,
    carcassMaterialId: spec.carcassMaterialId,
    backMaterialId: spec.backMaterialId,
    edgeBandMaterialId: spec.edgeBandMaterialId,
    frontGrain: spec.frontGrain,
    root: serializeCompartment(spec.root)
  }
}

function decodeDoors(raw: unknown, path: string): readonly DoorGroup[] {
  return requireArray(raw, path).map((entry, index) => {
    const at = `${path}[${index}]`
    const record = requireRecord(entry, at)
    rejectUnknownKeys(record, at, DOOR_KEYS)
    if (record.leaves !== 1 && record.leaves !== 2) {
      fail(`${at}.leaves must be 1 or 2 (got ${JSON.stringify(record.leaves) ?? 'nothing'})`)
    }
    return {
      from: requireFiniteNumber(record.from, `${at}.from`),
      to: requireFiniteNumber(record.to, `${at}.to`),
      leaves: record.leaves,
      hinge: requireOneOf(record.hinge, `${at}.hinge`, HINGE_SIDES)
    }
  })
}

function decodeContent(raw: unknown, path: string): LeafContent {
  const record = requireRecord(raw, path)
  const type = requireOneOf(record.type, `${path}.type`, CONTENT_TYPES)
  if (type === 'shelves' || type === 'drawers') {
    rejectUnknownKeys(record, path, ['type', 'count'])
    return { type, count: requireFiniteNumber(record.count, `${path}.count`) }
  }
  rejectUnknownKeys(record, path, ['type'])
  return { type }
}

function decodeSize(raw: unknown, path: string): PartSize {
  return raw === 'equal' ? 'equal' : requireFiniteNumber(raw, path)
}

export function decodeCompartmentPieceSpec(raw: unknown, path: string): CompartmentPieceSpec {
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, SPEC_KEYS)
  let found = 0
  const compartment = (value: unknown, at: string, depth: number): Compartment => {
    found += 1
    if (found > MAX_COMPARTMENTS) {
      fail(`${path}.root holds more than ${MAX_COMPARTMENTS} compartments`)
    }
    const node = requireRecord(value, at)
    if (node.parts === undefined) {
      rejectUnknownKeys(node, at, LEAF_KEYS)
      return {
        id: requireString(node.id, `${at}.id`),
        content: decodeContent(node.content, `${at}.content`),
        doors: decodeDoors(node.doors, `${at}.doors`)
      }
    }
    if (depth >= MAX_DEPTH) {
      fail(`${path}.root is split more than ${MAX_DEPTH} levels deep`)
    }
    rejectUnknownKeys(node, at, SPLIT_KEYS)
    return {
      id: requireString(node.id, `${at}.id`),
      direction: requireOneOf(node.direction, `${at}.direction`, SPLIT_DIRECTIONS),
      parts: requireArray(node.parts, `${at}.parts`).map((entry, index) => {
        const partPath = `${at}.parts[${index}]`
        const part = requireRecord(entry, partPath)
        rejectUnknownKeys(part, partPath, PART_KEYS)
        return {
          size: decodeSize(part.size, `${partPath}.size`),
          content: compartment(part.content, `${partPath}.content`, depth + 1)
        }
      }),
      doors: decodeDoors(node.doors, `${at}.doors`)
    }
  }
  return {
    name: requireString(record.name, `${path}.name`),
    widthMm: requireFiniteNumber(record.widthMm, `${path}.widthMm`),
    heightMm: requireFiniteNumber(record.heightMm, `${path}.heightMm`),
    depthMm: requireFiniteNumber(record.depthMm, `${path}.depthMm`),
    mountingHeightMm: requireFiniteNumber(record.mountingHeightMm, `${path}.mountingHeightMm`),
    onPlinth: requireBoolean(record.onPlinth, `${path}.onPlinth`),
    carcassMaterialId: requireString(record.carcassMaterialId, `${path}.carcassMaterialId`),
    backMaterialId: requireString(record.backMaterialId, `${path}.backMaterialId`),
    edgeBandMaterialId: requireString(record.edgeBandMaterialId, `${path}.edgeBandMaterialId`),
    frontGrain: requireOneOf(record.frontGrain, `${path}.frontGrain`, FRONT_GRAINS),
    root: compartment(record.root, `${path}.root`, 0)
  }
}
