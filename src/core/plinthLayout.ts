import { designStandsOnPlinth } from './catalog/registry'
import {
  acrossAxis,
  cornerIsFree,
  deadCornerBetween,
  endOf,
  extentOf,
  frontSign,
  rangeOf,
  stretchEndTo,
  withRange,
  type AxisDirection,
  type FloorAxis,
  type FloorRow
} from './geometry/cornerJoint'
import {
  placedCabinetRect,
  placedVerticalInterval,
  OVERLAP_EPSILON_MM,
  type FloorRect
} from './footprint'
import { PLINTH_SETBACK_MM, PLINTH_THICKNESS_MM } from './plinth'
import { roomWallSegments } from './room'
import { cabinetNumberOf, type PlacedCabinet, type SceneDesign } from './scene'
import { connectedRuns, FLUSH_TOLERANCE_MM } from './snap'

export interface PlinthStrip {
  readonly id: string
  readonly materialId: string
  readonly rect: FloorRect
  readonly heightMm: number
  readonly axis: 'x' | 'z'
  readonly lengthMm: number
  readonly memberIds: readonly string[]
}

interface PlinthRow extends FloorRow {
  readonly axis: FloorAxis
  readonly members: readonly PlacedCabinet[]
  readonly orderNumber: number
  readonly strip: FloorRect
  readonly closed: readonly AxisDirection[]
}

const DIRECTIONS: readonly AxisDirection[] = [-1, 1]

function rangesOverlap(a: readonly [number, number], b: readonly [number, number]): boolean {
  return Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > OVERLAP_EPSILON_MM
}

function withClosedEnd(row: PlinthRow, direction: AxisDirection, reachMm: number | null): PlinthRow {
  return {
    ...row,
    strip: reachMm === null ? row.strip : stretchEndTo(row.strip, row.axis, direction, reachMm),
    closed: [...row.closed, direction]
  }
}

function plinthRows(scene: SceneDesign): readonly PlinthRow[] {
  const standing = scene.cabinets.filter((cabinet) => designStandsOnPlinth(cabinet.design))
  const byId = new Map(standing.map((cabinet) => [cabinet.id, cabinet]))
  return connectedRuns({ ...scene, cabinets: standing })
    .map((run): PlinthRow => {
      const members = run.memberIds.flatMap((id) => {
        const member = byId.get(id)
        return member === undefined ? [] : [member]
      })
      const facing = frontSign(run.rotationDeg)
      const face = endOf(run.runRect, acrossAxis(run.axis), facing) - facing * PLINTH_SETBACK_MM
      const rear = face - facing * PLINTH_THICKNESS_MM
      return {
        rect: run.runRect,
        rotationDeg: run.rotationDeg,
        axis: run.axis,
        members,
        orderNumber: Math.min(
          ...members.map((member) => cabinetNumberOf(member.id) ?? Number.MAX_SAFE_INTEGER)
        ),
        strip: withRange(run.runRect, acrossAxis(run.axis), Math.min(face, rear), Math.max(face, rear)),
        closed: []
      }
    })
    .sort((a, b) => a.orderNumber - b.orderNumber)
}

function meetInDeadCorners(
  sorted: readonly PlinthRow[],
  obstacles: readonly FloorRect[]
): readonly PlinthRow[] {
  const rows = [...sorted]
  for (let i = 0; i < rows.length; i += 1) {
    for (let j = i + 1; j < rows.length; j += 1) {
      const corner = deadCornerBetween(rows[i], rows[j])
      if (corner === null || !cornerIsFree(corner, obstacles)) {
        continue
      }
      rows[i] = withClosedEnd(rows[i], corner.a.direction, corner.a.otherRearMm)
      rows[j] = withClosedEnd(
        rows[j],
        corner.b.direction,
        corner.b.otherFrontMm + corner.b.direction * PLINTH_SETBACK_MM
      )
    }
  }
  return rows
}

function standsAgainstWall(scene: SceneDesign, row: PlinthRow, direction: AxisDirection): boolean {
  return roomWallSegments(scene.room).some(
    (wall) =>
      wall.axis === row.axis &&
      wall.interiorSign === -direction &&
      Math.abs(wall.faceMm - endOf(row.rect, row.axis, direction)) <= FLUSH_TOLERANCE_MM &&
      rangesOverlap([wall.fromMm, wall.toMm], rangeOf(row.rect, acrossAxis(row.axis)))
  )
}

function endMember(row: PlinthRow, direction: AxisDirection): PlacedCabinet {
  return direction === 1 ? row.members[row.members.length - 1] : row.members[0]
}

function closeTouchingEnds(
  scene: SceneDesign,
  row: PlinthRow,
  rows: readonly PlinthRow[],
  obstacles: readonly FloorRect[]
): PlinthRow {
  let next = row
  for (const direction of DIRECTIONS) {
    if (next.closed.includes(direction)) {
      continue
    }
    const end = endOf(row.rect, row.axis, direction)
    const opposite: AxisDirection = direction === 1 ? -1 : 1
    const isFlush = (faceMm: number): boolean => Math.abs(faceMm - end) <= FLUSH_TOLERANCE_MM
    const across = acrossAxis(row.axis)
    const crossing = rows.find(
      (other) =>
        other.axis !== row.axis &&
        frontSign(other.rotationDeg) === opposite &&
        isFlush(endOf(other.rect, row.axis, opposite)) &&
        rangesOverlap(rangeOf(other.strip, across), rangeOf(row.strip, across))
    )
    if (crossing !== undefined) {
      next = withClosedEnd(next, direction, endOf(crossing.strip, row.axis, opposite))
      continue
    }
    const side = rangeOf(placedCabinetRect(endMember(row, direction)), across)
    const touchesCabinet = obstacles.some(
      (obstacle) =>
        isFlush(endOf(obstacle, row.axis, opposite)) && rangesOverlap(rangeOf(obstacle, across), side)
    )
    if (touchesCabinet || standsAgainstWall(scene, row, direction)) {
      next = withClosedEnd(next, direction, null)
    }
  }
  return next
}

function returnRect(row: PlinthRow, direction: AxisDirection): FloorRect {
  const across = acrossAxis(row.axis)
  const facing = frontSign(row.rotationDeg)
  const end = endOf(row.rect, row.axis, direction)
  const inner = end - direction * PLINTH_THICKNESS_MM
  const rear = endOf(
    placedCabinetRect(endMember(row, direction)),
    across,
    facing === 1 ? -1 : 1
  )
  const stripRear = endOf(row.strip, across, facing === 1 ? -1 : 1)
  return withRange(
    withRange(row.rect, row.axis, Math.min(inner, end), Math.max(inner, end)),
    across,
    Math.min(rear, stripRear),
    Math.max(rear, stripRear)
  )
}

export function computePlinths(scene: SceneDesign): readonly PlinthStrip[] {
  const { heightMm, materialId } = scene.plinth
  if (heightMm <= 0) {
    return []
  }
  const obstacles = scene.cabinets
    .filter((cabinet) => placedVerticalInterval(cabinet, heightMm).bottomMm < heightMm)
    .map(placedCabinetRect)
  const cornered = meetInDeadCorners(plinthRows(scene), obstacles)
  const rows = cornered.map((row) => closeTouchingEnds(scene, row, cornered, obstacles))

  const pieces = rows.flatMap((row) => [
    { rect: row.strip, axis: row.axis, memberIds: row.members.map((member) => member.id) },
    ...DIRECTIONS.filter((direction) => !row.closed.includes(direction)).map((direction) => ({
      rect: returnRect(row, direction),
      axis: acrossAxis(row.axis),
      memberIds: [endMember(row, direction).id]
    }))
  ])
  return pieces.map((piece, index) => ({
    id: `plinth-${index + 1}`,
    materialId,
    rect: piece.rect,
    heightMm,
    axis: piece.axis,
    lengthMm: extentOf(piece.rect, piece.axis),
    memberIds: piece.memberIds
  }))
}
