import { frontDirection, rectsOverlap, type FloorRect } from '../footprint'
import type { RotationDegrees } from '../scene'
import { FLUSH_TOLERANCE_MM } from '../snap'

export type FloorAxis = 'x' | 'z'

export interface FloorRow {
  readonly rect: FloorRect
  readonly rotationDeg: RotationDegrees
}

export type AxisDirection = 1 | -1

export interface CornerEnd {
  readonly direction: AxisDirection
  readonly otherRearMm: number
  readonly otherFrontMm: number
}

export interface DeadCorner {
  readonly region: FloorRect
  readonly a: CornerEnd
  readonly b: CornerEnd
}

// Provisional until the company's real list arrives.
export const DEAD_CORNER_CLEARANCE_MM = 50

export function acrossAxis(axis: FloorAxis): FloorAxis {
  return axis === 'x' ? 'z' : 'x'
}

export function rowAxis(rotationDeg: RotationDegrees): FloorAxis {
  return rotationDeg === 0 || rotationDeg === 180 ? 'x' : 'z'
}

export function rangeOf(rect: FloorRect, axis: FloorAxis): readonly [number, number] {
  return axis === 'x' ? [rect.minX, rect.maxX] : [rect.minZ, rect.maxZ]
}

export function extentOf(rect: FloorRect, axis: FloorAxis): number {
  const [from, to] = rangeOf(rect, axis)
  return to - from
}

export function withRange(rect: FloorRect, axis: FloorAxis, from: number, to: number): FloorRect {
  return axis === 'x'
    ? { ...rect, minX: from, maxX: to }
    : { ...rect, minZ: from, maxZ: to }
}

export function endOf(rect: FloorRect, axis: FloorAxis, direction: AxisDirection): number {
  const [from, to] = rangeOf(rect, axis)
  return direction === 1 ? to : from
}

export function stretchEndTo(
  rect: FloorRect,
  axis: FloorAxis,
  direction: AxisDirection,
  toMm: number
): FloorRect {
  const [from, to] = rangeOf(rect, axis)
  return direction === 1
    ? withRange(rect, axis, from, Math.max(to, toMm))
    : withRange(rect, axis, Math.min(from, toMm), to)
}

export function frontSign(rotationDeg: RotationDegrees): AxisDirection {
  const front = frontDirection(rotationDeg)
  return front.x + front.z > 0 ? 1 : -1
}

function cornerEnd(row: FloorRow, other: FloorRow): CornerEnd | null {
  const axis = rowAxis(row.rotationDeg)
  const otherFacing = frontSign(other.rotationDeg)
  const direction: AxisDirection = otherFacing === 1 ? -1 : 1
  const otherFrontMm = endOf(other.rect, axis, otherFacing)
  const gap = (otherFrontMm - endOf(row.rect, axis, direction)) * direction
  if (gap < -FLUSH_TOLERANCE_MM || gap > DEAD_CORNER_CLEARANCE_MM + FLUSH_TOLERANCE_MM) {
    return null
  }
  return { direction, otherFrontMm, otherRearMm: endOf(other.rect, axis, direction) }
}

export function deadCornerBetween(a: FloorRow, b: FloorRow): DeadCorner | null {
  if (rowAxis(a.rotationDeg) === rowAxis(b.rotationDeg)) {
    return null
  }
  const aEnd = cornerEnd(a, b)
  const bEnd = cornerEnd(b, a)
  if (aEnd === null || bEnd === null) {
    return null
  }
  const aAxis = rowAxis(a.rotationDeg)
  const bAxis = rowAxis(b.rotationDeg)
  const between = (from: number, to: number): readonly [number, number] => [
    Math.min(from, to),
    Math.max(from, to)
  ]
  const alongA = between(endOf(a.rect, aAxis, aEnd.direction), aEnd.otherRearMm)
  const alongB = between(endOf(b.rect, bAxis, bEnd.direction), bEnd.otherRearMm)
  return {
    region: withRange(withRange(a.rect, aAxis, alongA[0], alongA[1]), bAxis, alongB[0], alongB[1]),
    a: aEnd,
    b: bEnd
  }
}

export function cornerIsFree(corner: DeadCorner, obstacles: readonly FloorRect[]): boolean {
  return obstacles.every((obstacle) => !rectsOverlap(corner.region, obstacle))
}
