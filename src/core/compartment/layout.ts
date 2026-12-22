import { FRONT_GAP_MM, FRONT_REVEAL_MM } from '../catalog/parts'
import {
  isSplit,
  DIVIDER_MM,
  type Compartment,
  type CompartmentPieceSpec,
  type DoorGroup,
  type Split,
  type SplitDirection
} from './spec'

export interface Area {
  readonly left: number
  readonly right: number
  readonly bottom: number
  readonly top: number
}

export interface CompartmentBox {
  readonly node: Compartment
  readonly area: Area
  readonly parentId: string | null
  readonly index: number
  readonly behindDoor: boolean
}

export interface DividerBox {
  readonly splitId: string
  readonly direction: SplitDirection
  readonly area: Area
}

export interface DoorArea {
  readonly ownerId: string
  readonly groupIndex: number
  readonly group: DoorGroup
  readonly area: Area
  readonly front: Area
}

export interface PieceLayout {
  readonly compartments: readonly CompartmentBox[]
  readonly dividers: readonly DividerBox[]
  readonly doors: readonly DoorArea[]
}

type PieceSize = Pick<CompartmentPieceSpec, 'widthMm' | 'heightMm'>

export function areaWidth(area: Area): number {
  return area.right - area.left
}

export function areaHeight(area: Area): number {
  return area.top - area.bottom
}

export function innerArea(size: PieceSize): Area {
  return {
    left: DIVIDER_MM,
    right: size.widthMm - DIVIDER_MM,
    bottom: DIVIDER_MM,
    top: size.heightMm - DIVIDER_MM
  }
}

export function frontAreaOf(size: PieceSize, area: Area): Area {
  const inner = innerArea(size)
  const overDivider = (DIVIDER_MM - FRONT_GAP_MM) / 2
  const reach = DIVIDER_MM - FRONT_REVEAL_MM
  const past = (edge: number, outer: number): number => (edge === outer ? reach : overDivider)
  return {
    left: area.left - past(area.left, inner.left),
    right: area.right + past(area.right, inner.right),
    bottom: area.bottom - past(area.bottom, inner.bottom),
    top: area.top + past(area.top, inner.top)
  }
}

export function equalPartMm(split: Split, totalMm: number): number {
  const fixed = split.parts.reduce((sum, part) => sum + (part.size === 'equal' ? 0 : part.size), 0)
  const equal = split.parts.filter((part) => part.size === 'equal').length
  return (totalMm - (split.parts.length - 1) * DIVIDER_MM - fixed) / equal
}

function partAreas(split: Split, area: Area): readonly Area[] {
  const columns = split.direction === 'columns'
  const equalMm = equalPartMm(split, columns ? areaWidth(area) : areaHeight(area))
  const last = split.parts.length - 1
  let reached = columns ? area.left : area.top
  return split.parts.map((part, index) => {
    const size = part.size === 'equal' ? equalMm : part.size
    if (columns) {
      const left = reached
      const right = index === last ? area.right : left + size
      reached = right + DIVIDER_MM
      return { ...area, left, right }
    }
    const top = reached
    const bottom = index === last ? area.bottom : top - size
    reached = bottom - DIVIDER_MM
    return { ...area, top, bottom }
  })
}

function around(areas: readonly Area[]): Area {
  return {
    left: Math.min(...areas.map((area) => area.left)),
    right: Math.max(...areas.map((area) => area.right)),
    bottom: Math.min(...areas.map((area) => area.bottom)),
    top: Math.max(...areas.map((area) => area.top))
  }
}

export function layoutPiece(spec: CompartmentPieceSpec): PieceLayout {
  const compartments: CompartmentBox[] = []
  const dividers: DividerBox[] = []
  const doors: DoorArea[] = []

  const visit = (
    node: Compartment,
    area: Area,
    parentId: string | null,
    index: number,
    behindDoor: boolean
  ): void => {
    const parts = isSplit(node) ? partAreas(node, area) : [area]
    node.doors.forEach((group, groupIndex) => {
      const covered = around(parts.slice(group.from, group.to + 1))
      doors.push({ ownerId: node.id, groupIndex, group, area: covered, front: frontAreaOf(spec, covered) })
    })
    if (!isSplit(node)) {
      compartments.push({ node, area, parentId, index, behindDoor: behindDoor || node.doors.length > 0 })
      return
    }
    compartments.push({ node, area, parentId, index, behindDoor })
    parts.slice(1).forEach((part, after) => {
      const before = parts[after]
      dividers.push({
        splitId: node.id,
        direction: node.direction,
        area:
          node.direction === 'columns'
            ? { ...part, left: before.right, right: part.left }
            : { ...part, bottom: part.top, top: before.bottom }
      })
    })
    node.parts.forEach((part, partIndex) => {
      const covered = node.doors.some((group) => group.from <= partIndex && partIndex <= group.to)
      visit(part.content, parts[partIndex], node.id, partIndex, behindDoor || covered)
    })
  }

  visit(spec.root, innerArea(spec), null, 0, false)
  return { compartments, dividers, doors }
}

function distanceTo(area: Area, point: { readonly x: number; readonly y: number }): number {
  return Math.hypot(
    Math.max(area.left - point.x, 0, point.x - area.right),
    Math.max(area.bottom - point.y, 0, point.y - area.top)
  )
}

export function compartmentAt(
  spec: CompartmentPieceSpec,
  point: { readonly x: number; readonly y: number }
): string {
  const leaves = layoutPiece(spec).compartments.filter((box) => !isSplit(box.node))
  return leaves.reduce((nearest, box) =>
    distanceTo(box.area, point) < distanceTo(nearest.area, point) ? box : nearest
  ).node.id
}
