import {
  cabinetFootprintSize,
  cabinetOverlapsOthers,
  intervalsOverlapMm,
  placedCabinetRect,
  placedVerticalInterval,
  type FloorPosition,
  type FloorRect
} from './footprint'
import { designMountingHeightMm } from './catalog/registry'
import { roomContainsRect, roomWallSegments, type RoomDesign, type WallId, type WallSegment } from './room'
import type { PlacedCabinet, RotationDegrees, SceneDesign } from './scene'
import { rotationFacingAwayFrom, wallFlushDelta, FLUSH_TOLERANCE_MM } from './snap'

export interface WallFrame {
  readonly wall: WallSegment
  readonly rotationDeg: RotationDegrees
  readonly lengthMm: number
  readonly reversed: boolean
}

export interface WallRect {
  readonly fromMm: number
  readonly toMm: number
  readonly nearMm: number
  readonly farMm: number
}

export type WallEnd = 'start' | 'end'

function frameOfWall(wall: WallSegment): WallFrame {
  return {
    wall,
    rotationDeg: rotationFacingAwayFrom(wall),
    lengthMm: wall.toMm - wall.fromMm,
    reversed: wall.id === 'front' || wall.id === 'left'
  }
}

export function wallFrame(room: RoomDesign, wallId: WallId): WallFrame {
  const wall = roomWallSegments(room).find((segment) => segment.id === wallId)
  if (wall === undefined) {
    throw new Error(`the room has no ${wallId} wall`)
  }
  return frameOfWall(wall)
}

const knownFrames = new WeakMap<PlacedCabinet, { readonly room: RoomDesign; readonly frame: WallFrame | null }>()

export function frameOfCabinet(room: RoomDesign, placed: PlacedCabinet): WallFrame | null {
  const known = knownFrames.get(placed)
  if (known !== undefined && known.room === room) {
    return known.frame
  }
  const frame = findFrame(room, placed)
  knownFrames.set(placed, { room, frame })
  return frame
}

function findFrame(room: RoomDesign, placed: PlacedCabinet): WallFrame | null {
  const rect = placedCabinetRect(placed)
  const wall = roomWallSegments(room).find(
    (segment) =>
      placed.rotationDeg === rotationFacingAwayFrom(segment) &&
      Math.abs(wallFlushDelta(segment, rect)) <= FLUSH_TOLERANCE_MM
  )
  return wall === undefined ? null : frameOfWall(wall)
}

export function alongWall(frame: WallFrame, position: FloorPosition): number {
  const along = frame.wall.axis === 'z' ? position.positionX : position.positionZ
  return frame.reversed ? frame.wall.toMm - along : along - frame.wall.fromMm
}

export function offWall(frame: WallFrame, position: FloorPosition): number {
  const across = frame.wall.axis === 'z' ? position.positionZ : position.positionX
  return (across - frame.wall.faceMm) * frame.wall.interiorSign
}

export function rectOnWall(frame: WallFrame, rect: FloorRect): WallRect {
  const a = { positionX: rect.minX, positionZ: rect.minZ }
  const b = { positionX: rect.maxX, positionZ: rect.maxZ }
  const alongA = alongWall(frame, a)
  const alongB = alongWall(frame, b)
  const offA = offWall(frame, a)
  const offB = offWall(frame, b)
  return {
    fromMm: Math.min(alongA, alongB),
    toMm: Math.max(alongA, alongB),
    nearMm: Math.min(offA, offB),
    farMm: Math.max(offA, offB)
  }
}

export function worldFromMm(frame: WallFrame, fromMm: number, widthMm: number): number {
  return frame.reversed ? frame.wall.toMm - fromMm - widthMm : frame.wall.fromMm + fromMm
}

export function standOnWall(
  frame: WallFrame,
  cabinet: PlacedCabinet,
  fromMm: number,
  nearMm = 0
): PlacedCabinet {
  const { widthMm, depthMm } = cabinetFootprintSize(cabinet.design)
  const along = worldFromMm(frame, fromMm, widthMm) + widthMm / 2
  const across = frame.wall.faceMm + frame.wall.interiorSign * (nearMm + depthMm / 2)
  return {
    ...cabinet,
    positionX: frame.wall.axis === 'z' ? along : across,
    positionZ: frame.wall.axis === 'z' ? across : along,
    rotationDeg: frame.rotationDeg
  }
}

export function isHanging(placed: PlacedCabinet): boolean {
  return designMountingHeightMm(placed.design) !== null
}

export function shareHeight(a: PlacedCabinet, b: PlacedCabinet, plinthMm: number): boolean {
  return intervalsOverlapMm(placedVerticalInterval(a, plinthMm), placedVerticalInterval(b, plinthMm))
}

export function isLegalAt(scene: SceneDesign, placed: PlacedCabinet): boolean {
  return (
    roomContainsRect(scene.room, placedCabinetRect(placed)) &&
    !cabinetOverlapsOthers(placed, scene.cabinets, scene.plinth.heightMm)
  )
}

export function withCabinets(
  scene: SceneDesign,
  changed: ReadonlyMap<string, PlacedCabinet>
): SceneDesign | null {
  const present = new Set(scene.cabinets.map((cabinet) => cabinet.id))
  const next: SceneDesign = {
    ...scene,
    cabinets: [
      ...scene.cabinets.map((cabinet) => changed.get(cabinet.id) ?? cabinet),
      ...[...changed.values()].filter((cabinet) => !present.has(cabinet.id))
    ]
  }
  return [...changed.values()].every((cabinet) => isLegalAt(next, cabinet)) ? next : null
}
