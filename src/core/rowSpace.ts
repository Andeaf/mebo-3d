import {
  cabinetFootprintSize,
  frontDirection,
  placedCabinetRect,
  OVERLAP_EPSILON_MM,
  type FloorRect
} from './footprint'
import { DEAD_CORNER_CLEARANCE_MM } from './geometry/cornerJoint'
import type { WallId } from './room'
import { frameOfCabinet, isHanging, rectOnWall, shareHeight, type WallEnd, type WallFrame } from './rowFrame'
import type { PlacedCabinet, SceneDesign } from './scene'

export const FRONT_ZONE_MM = 900

export interface Stretch {
  readonly fromMm: number
  readonly toMm: number
}

export interface StretchOptions {
  readonly frontZones: boolean
  readonly ownRow: boolean
  readonly cornerAt?: (end: WallEnd) => number
  readonly clearanceMm?: number
}

const EVERYTHING: StretchOptions = { frontZones: true, ownRow: true }

function overlap(aFrom: number, aTo: number, bFrom: number, bTo: number): boolean {
  return Math.min(aTo, bTo) - Math.max(aFrom, bFrom) > OVERLAP_EPSILON_MM
}

function frontZone(placed: PlacedCabinet, clearanceMm = DEAD_CORNER_CLEARANCE_MM): FloorRect {
  const rect = placedCabinetRect(placed)
  const front = frontDirection(placed.rotationDeg)
  if (front.x === 0) {
    return {
      minX: rect.minX - clearanceMm,
      maxX: rect.maxX + clearanceMm,
      minZ: front.z > 0 ? rect.maxZ : rect.minZ - FRONT_ZONE_MM,
      maxZ: front.z > 0 ? rect.maxZ + FRONT_ZONE_MM : rect.minZ
    }
  }
  return {
    minX: front.x > 0 ? rect.maxX : rect.minX - FRONT_ZONE_MM,
    maxX: front.x > 0 ? rect.maxX + FRONT_ZONE_MM : rect.minX,
    minZ: rect.minZ - clearanceMm,
    maxZ: rect.maxZ + clearanceMm
  }
}

export function inFrontOfEachOther(a: PlacedCabinet, b: PlacedCabinet): boolean {
  const hits = (zone: FloorRect, rect: FloorRect): boolean =>
    overlap(zone.minX, zone.maxX, rect.minX, rect.maxX) && overlap(zone.minZ, zone.maxZ, rect.minZ, rect.maxZ)
  return hits(frontZone(a), placedCabinetRect(b)) || hits(frontZone(b), placedCabinetRect(a))
}

const CLOCKWISE: readonly WallId[] = ['back', 'right', 'front', 'left']

export function wallBeside(wallId: WallId, end: WallEnd): WallId {
  const step = end === 'end' ? 1 : CLOCKWISE.length - 1
  return CLOCKWISE[(CLOCKWISE.indexOf(wallId) + step) % CLOCKWISE.length]
}

export type CornerRule = 'full' | 'dead' | 'none'

export function cornerMm(
  scene: SceneDesign,
  frame: WallFrame,
  end: WallEnd,
  cabinet: PlacedCabinet,
  rule: CornerRule,
  clearanceMm = DEAD_CORNER_CLEARANCE_MM
): number {
  if (rule === 'none') {
    return 0
  }
  const { depthMm } = cabinetFootprintSize(cabinet.design)
  const hanging = isHanging(cabinet)
  const beside = wallBeside(frame.wall.id, end)
  const besideKitchen = beside === 'back'
  let limit = 0
  for (const other of scene.cabinets) {
    const otherFrame = other.id === cabinet.id ? null : frameOfCabinet(scene.room, other)
    if (otherFrame === null || otherFrame.wall.id !== beside || (!hanging && isHanging(other))) {
      continue
    }
    const rect = rectOnWall(otherFrame, placedCabinetRect(other))
    const fromCorner = end === 'end' ? rect.fromMm : otherFrame.lengthMm - rect.toMm
    if (besideKitchen || fromCorner < depthMm + FRONT_ZONE_MM - OVERLAP_EPSILON_MM) {
      limit = Math.max(limit, rect.farMm + clearanceMm)
    }
    if (rule === 'full' && fromCorner < depthMm + DEAD_CORNER_CLEARANCE_MM - OVERLAP_EPSILON_MM) {
      limit = Math.max(limit, rect.farMm + FRONT_ZONE_MM)
    }
  }
  return limit
}

export function cornerIsTight(
  scene: SceneDesign,
  frame: WallFrame,
  end: WallEnd,
  cabinet: PlacedCabinet
): boolean {
  return cornerMm(scene, frame, end, cabinet, 'full') === cornerMm(scene, frame, end, cabinet, 'dead')
}

export function freeStretches(
  scene: SceneDesign,
  frame: WallFrame,
  cabinet: PlacedCabinet,
  options: StretchOptions = EVERYTHING
): readonly Stretch[] {
  const { depthMm } = cabinetFootprintSize(cabinet.design)
  const clearanceMm = options.clearanceMm ?? DEAD_CORNER_CLEARANCE_MM
  const cornerAt =
    options.cornerAt ?? ((end: WallEnd) => cornerMm(scene, frame, end, cabinet, 'dead', clearanceMm))
  const blocked: Stretch[] = [
    { fromMm: -Infinity, toMm: cornerAt('start') },
    { fromMm: frame.lengthMm - cornerAt('end'), toMm: Infinity }
  ]
  for (const other of scene.cabinets) {
    if (other.id === cabinet.id) {
      continue
    }
    const sameWall = frameOfCabinet(scene.room, other)?.wall.id === frame.wall.id
    if (sameWall && !options.ownRow) {
      continue
    }
    const rect = rectOnWall(frame, placedCabinetRect(other))
    if (
      overlap(rect.nearMm, rect.farMm, 0, depthMm) &&
      shareHeight(other, cabinet, scene.plinth.heightMm)
    ) {
      blocked.push(rect)
    }
    if (sameWall || !options.frontZones) {
      continue
    }
    if (overlap(rect.nearMm, rect.farMm, depthMm, depthMm + FRONT_ZONE_MM)) {
      blocked.push({ fromMm: rect.fromMm - clearanceMm, toMm: rect.toMm + clearanceMm })
    }
    const zone = rectOnWall(frame, frontZone(other, clearanceMm))
    if (overlap(zone.nearMm, zone.farMm, 0, depthMm)) {
      blocked.push(zone)
    }
  }
  blocked.sort((a, b) => a.fromMm - b.fromMm)
  const free: Stretch[] = []
  let reached = -Infinity
  for (const span of blocked) {
    if (span.fromMm > reached && reached > -Infinity) {
      free.push({ fromMm: reached, toMm: span.fromMm })
    }
    reached = Math.max(reached, span.toMm)
  }
  return free
}

export function stretchLength(stretch: Stretch): number {
  return stretch.toMm - stretch.fromMm
}
