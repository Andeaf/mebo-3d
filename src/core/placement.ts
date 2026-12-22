import type { CabinetDesign } from './cabinet'
import { cabinetOverlapsOthers, placedCabinetRect } from './footprint'
import {
  clampRoom,
  roomContainsRect,
  roomInteriorRect,
  roomWallSegments,
  type RoomDesign,
  type WallId,
  type WallSegment
} from './room'
import { findPlacedCabinet, type PlacedCabinet, type SceneDesign } from './scene'
import {
  resolveDragPose,
  rotationFacingAwayFrom,
  spawnPlacement,
  tryPlaceWithoutOverlap,
  wallFlushDelta,
  FLUSH_TOLERANCE_MM
} from './snap'

export interface RowOffer {
  readonly wallId: WallId
  readonly fromMm: number
  readonly widthMm: number
}

export type RefusalReason = 'space' | 'front-zone'

export interface Refusal {
  readonly ok: false
  readonly reason: RefusalReason
  readonly missingMm: number | null
  readonly offer: RowOffer | null
}

export interface Placed {
  readonly ok: true
  readonly scene: SceneDesign
  readonly wallId: WallId | null
  readonly offer: RowOffer | null
}

export type PlacementResult = Placed | Refusal

export interface NewCabinet {
  readonly id: string
  readonly design: CabinetDesign
  readonly frontMaterialId: string | null
}

export interface PlacementTarget {
  readonly besideId: string | null
  readonly wallId: WallId | null
  readonly matchBelow: boolean
}

export interface WallDistance {
  readonly fromLeftMm: number
  readonly fromRightMm: number
}

export type WallSide = 'left' | 'right'

const REFUSED: Refusal = { ok: false, reason: 'space', missingMm: null, offer: null }

function placedIn(scene: SceneDesign, id: string): Placed {
  const cabinet = findPlacedCabinet(scene, id)
  return { ok: true, scene, wallId: cabinet === undefined ? null : wallOf(scene, cabinet), offer: null }
}

function throughGate(scene: SceneDesign, updated: PlacedCabinet): PlacementResult {
  const placed = tryPlaceWithoutOverlap(scene, updated)
  return placed === null ? REFUSED : placedIn(placed, updated.id)
}

function wallSegmentOf(scene: SceneDesign, placed: PlacedCabinet): WallSegment | null {
  const rect = placedCabinetRect(placed)
  return (
    roomWallSegments(scene.room).find(
      (wall) =>
        placed.rotationDeg === rotationFacingAwayFrom(wall) &&
        Math.abs(wallFlushDelta(wall, rect)) <= FLUSH_TOLERANCE_MM
    ) ?? null
  )
}

export function wallOf(scene: SceneDesign, placed: PlacedCabinet): WallId | null {
  return wallSegmentOf(scene, placed)?.id ?? null
}

export function placeNew(scene: SceneDesign, added: NewCabinet, target: PlacementTarget): PlacementResult {
  const beside = target.besideId === null ? undefined : findPlacedCabinet(scene, target.besideId)
  const spawn = spawnPlacement(
    beside === undefined ? scene : { ...scene, cabinets: [beside] },
    added.design
  )
  return throughGate(scene, {
    id: added.id,
    design: added.design,
    positionX: spawn.positionX,
    positionZ: spawn.positionZ,
    rotationDeg: spawn.rotationDeg,
    frontMaterialId: added.frontMaterialId
  })
}

export function acceptOffer(_scene: SceneDesign, _added: NewCabinet, _offer: RowOffer): PlacementResult {
  return REFUSED
}

export function resizeInRow(scene: SceneDesign, updated: PlacedCabinet): PlacementResult {
  return throughGate(scene, updated)
}

export function dragInRow(
  base: SceneDesign,
  id: string,
  attemptedX: number,
  attemptedZ: number
): SceneDesign | null {
  const dragged = findPlacedCabinet(base, id)
  if (dragged === undefined) {
    return null
  }
  const plinthMm = base.plinth.heightMm
  const others = base.cabinets.filter((cabinet) => cabinet.id !== id)
  const candidate: PlacedCabinet = {
    ...dragged,
    positionX: Math.round(attemptedX),
    positionZ: Math.round(attemptedZ)
  }
  const pose = resolveDragPose(candidate, others, base.room, plinthMm)
  const next: PlacedCabinet = {
    ...candidate,
    positionX: pose.positionX,
    positionZ: pose.positionZ,
    rotationDeg: pose.rotationDeg
  }
  if (
    cabinetOverlapsOthers(next, others, plinthMm) ||
    !roomContainsRect(base.room, placedCabinetRect(next))
  ) {
    return null
  }
  return { ...base, cabinets: base.cabinets.map((cabinet) => (cabinet.id === id ? next : cabinet)) }
}

export function distanceFromWall(scene: SceneDesign, id: string): WallDistance | null {
  const placed = findPlacedCabinet(scene, id)
  const wall = placed === undefined ? null : wallSegmentOf(scene, placed)
  if (placed === undefined || wall === null) {
    return null
  }
  const rect = placedCabinetRect(placed)
  const room = roomInteriorRect(scene.room)
  switch (wall.id) {
    case 'back':
      return { fromLeftMm: rect.minX - room.minX, fromRightMm: room.maxX - rect.maxX }
    case 'front':
      return { fromLeftMm: room.maxX - rect.maxX, fromRightMm: rect.minX - room.minX }
    case 'left':
      return { fromLeftMm: room.maxZ - rect.maxZ, fromRightMm: rect.minZ - room.minZ }
    case 'right':
      return { fromLeftMm: rect.minZ - room.minZ, fromRightMm: room.maxZ - rect.maxZ }
  }
}

export function setDistanceFromWall(
  scene: SceneDesign,
  id: string,
  side: WallSide,
  mm: number
): PlacementResult {
  const placed = findPlacedCabinet(scene, id)
  const distance = distanceFromWall(scene, id)
  const wall = placed === undefined ? null : wallOf(scene, placed)
  if (placed === undefined || distance === null || wall === null) {
    return REFUSED
  }
  const towardsRight = side === 'left' ? mm - distance.fromLeftMm : distance.fromRightMm - mm
  const sign = wall === 'back' || wall === 'right' ? 1 : -1
  const alongX = wall === 'back' || wall === 'front'
  return throughGate(scene, {
    ...placed,
    positionX: placed.positionX + (alongX ? sign * towardsRight : 0),
    positionZ: placed.positionZ + (alongX ? 0 : sign * towardsRight)
  })
}

export function resizeRoom(scene: SceneDesign, room: RoomDesign): PlacementResult {
  let next: SceneDesign = { ...scene, room: clampRoom(room), cabinets: [] }
  for (const cabinet of scene.cabinets) {
    const placed = tryPlaceWithoutOverlap(next, cabinet)
    if (placed === null) {
      return REFUSED
    }
    next = placed
  }
  return { ok: true, scene: next, wallId: null, offer: null }
}
