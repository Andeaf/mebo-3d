import { CARCASS_THICKNESS_MM } from '../catalog/parts'
import { INNER_DRAWER_CLEARANCE_MM } from '../catalog/drawer'
import type { NumericLimit } from '../cabinet'
import { MAX_PIECE_NAME_LENGTH } from '../customPiece'
import type { FrontGrain } from '../panel'

export const COMPARTMENT_PIECE_KIND = 'compartment-piece' as const
export type CompartmentPieceKind = typeof COMPARTMENT_PIECE_KIND

export type SplitDirection = 'columns' | 'rows'
export const SPLIT_DIRECTIONS: readonly SplitDirection[] = ['columns', 'rows']

export type HingeSide = 'left' | 'right'
export const HINGE_SIDES: readonly HingeSide[] = ['left', 'right']
export type LeafCount = 1 | 2
export const LEAF_COUNTS: readonly LeafCount[] = [1, 2]

export interface DoorGroup {
  readonly from: number
  readonly to: number
  readonly leaves: LeafCount
  readonly hinge: HingeSide
}

export type LeafContent =
  | { readonly type: 'empty' }
  | { readonly type: 'shelves'; readonly count: number }
  | { readonly type: 'drawers'; readonly count: number }
  | { readonly type: 'rail' }
export type ContentType = LeafContent['type']
export const CONTENT_TYPES: readonly ContentType[] = ['empty', 'shelves', 'drawers', 'rail']

export interface Leaf {
  readonly id: string
  readonly content: LeafContent
  readonly doors: readonly DoorGroup[]
}

export type PartSize = 'equal' | number

export interface SplitPart {
  readonly size: PartSize
  readonly content: Compartment
}

export interface Split {
  readonly id: string
  readonly direction: SplitDirection
  readonly parts: readonly SplitPart[]
  readonly doors: readonly DoorGroup[]
}

export type Compartment = Split | Leaf

export interface CompartmentPieceSpec {
  readonly name: string
  readonly widthMm: number
  readonly heightMm: number
  readonly depthMm: number
  readonly mountingHeightMm: number
  readonly onPlinth: boolean
  readonly carcassMaterialId: string
  readonly backMaterialId: string
  readonly edgeBandMaterialId: string
  readonly frontGrain: FrontGrain
  readonly root: Compartment
}

export interface CompartmentPieceDesign {
  readonly kind: CompartmentPieceKind
  readonly spec: CompartmentPieceSpec
}

// Provisional until the company's real list arrives.
export const COMPARTMENT_PIECE_LIMITS: Readonly<
  Record<'widthMm' | 'heightMm' | 'depthMm' | 'mountingHeightMm', NumericLimit>
> = {
  widthMm: { min: 136, max: 4000 },
  heightMm: { min: 136, max: 3000 },
  depthMm: { min: 100, max: 1000 },
  mountingHeightMm: { min: 0, max: 2200 }
}
export const DEFAULT_HANGING_HEIGHT_MM = 300
export const MIN_COMPARTMENT_MM = 100
export const MAX_PARTS_PER_SPLIT = 10
export const MAX_DEPTH = 6
export const MAX_COMPARTMENTS = 40
export const SHELF_COUNT: NumericLimit = { min: 1, max: 12 }
export const DRAWER_COUNT: NumericLimit = { min: 1, max: 8 }
export const MIN_SHELF_OPENING_MM = 50
export const MIN_RAIL_COMPARTMENT_HEIGHT_MM = 300
export const MAX_DOOR_LEAF_MM = 600
export const MIN_DOOR_LEAF_MM = 100
export const INNER_DRAWER_FRONT_HEIGHT_MM = 180
export { INNER_DRAWER_CLEARANCE_MM }
export const INNER_DRAWER_SETBACK_MM = 20
export const RAIL_CLEARANCE_MM = 4
export const RAIL_BELOW_TOP_MM = 60
export const RAIL_DIAMETER_MM = 25
export const RAIL_MATERIAL_ID = 'wardrobe-rail'
export const RAIL_SUPPORT_MATERIAL_ID = 'rail-support-pair'
export const MAX_NAME_LENGTH = MAX_PIECE_NAME_LENGTH
export const DIVIDER_MM = CARCASS_THICKNESS_MM

export function isSplit(node: Compartment): node is Split {
  return 'parts' in node
}

export function contentCount(content: LeafContent): number | null {
  return 'count' in content ? content.count : null
}

const ID_PATTERN = /^c-([1-9][0-9]*)$/

export function compartmentNumberOf(id: string): number | null {
  const match = ID_PATTERN.exec(id)
  return match === null ? null : Number(match[1])
}

export function compartmentsOf(node: Compartment): readonly Compartment[] {
  return isSplit(node) ? [node, ...node.parts.flatMap((part) => compartmentsOf(part.content))] : [node]
}

export function leavesOf(node: Compartment): readonly Leaf[] {
  return isSplit(node) ? node.parts.flatMap((part) => leavesOf(part.content)) : [node]
}

export function findCompartment(root: Compartment, id: string): Compartment | null {
  return compartmentsOf(root).find((node) => node.id === id) ?? null
}

export interface PartPlace {
  readonly split: Split
  readonly index: number
}

export function placeOf(root: Compartment, id: string): PartPlace | null {
  for (const node of compartmentsOf(root)) {
    if (isSplit(node)) {
      const index = node.parts.findIndex((part) => part.content.id === id)
      if (index >= 0) {
        return { split: node, index }
      }
    }
  }
  return null
}

export function depthOf(node: Compartment): number {
  return isSplit(node) ? 1 + Math.max(0, ...node.parts.map((part) => depthOf(part.content))) : 0
}

export function nextCompartmentNumber(root: Compartment): number {
  return 1 + Math.max(0, ...compartmentsOf(root).map((node) => compartmentNumberOf(node.id) ?? 0))
}

export function emptyLeaf(id: string): Leaf {
  return { id, content: { type: 'empty' }, doors: [] }
}
