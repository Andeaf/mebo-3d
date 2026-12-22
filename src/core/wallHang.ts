import { cabinetFootprintSize, placedCabinetRect, type FloorPosition } from './footprint'
import { roomWallSegments, type WallId } from './room'
import {
  alongWall,
  frameOfCabinet,
  isLegalAt,
  rectOnWall,
  standOnWall,
  wallFrame,
  withCabinets,
  type WallEnd,
  type WallFrame
} from './rowFrame'
import { cornerMm, freeStretches } from './rowSpace'
import { findPlacedCabinet, rotationStep, type PlacedCabinet, type SceneDesign } from './scene'
import { FLUSH_TOLERANCE_MM } from './snap'

const TIE_MM = 0.01

function hangOn(
  scene: SceneDesign,
  frame: WallFrame,
  cabinet: PlacedCabinet,
  at: FloorPosition
): PlacedCabinet | null {
  const { widthMm } = cabinetFootprintSize(cabinet.design)
  const current = findPlacedCabinet(scene, cabinet.id)
  const own =
    current !== undefined && frameOfCabinet(scene.room, current)?.wall.id === frame.wall.id
      ? rectOnWall(frame, placedCabinetRect(current))
      : null
  const cornerAt = (end: WallEnd): number => {
    const limitMm = cornerMm(scene, frame, end, cabinet, 'dead')
    const ownMm = own === null ? Infinity : end === 'start' ? own.fromMm : frame.lengthMm - own.toMm
    return ownMm < limitMm - FLUSH_TOLERANCE_MM ? 0 : limitMm
  }
  const desiredMm = Math.round(alongWall(frame, at) - widthMm / 2)
  const spots = freeStretches(scene, frame, cabinet, { frontZones: false, ownRow: true, cornerAt })
    .filter((stretch) => stretch.toMm - stretch.fromMm >= widthMm - TIE_MM)
    .map((stretch) => Math.max(stretch.fromMm, Math.min(stretch.toMm - widthMm, desiredMm)))
    .sort((a, b) => Math.abs(a - desiredMm) - Math.abs(b - desiredMm))
  for (const fromMm of spots) {
    const next = standOnWall(frame, cabinet, fromMm)
    if (isLegalAt(scene, next)) {
      return next
    }
  }
  return null
}

function withHung(scene: SceneDesign, hung: PlacedCabinet | null): SceneDesign | null {
  return hung === null ? null : withCabinets(scene, new Map([[hung.id, hung]]))
}

export function hangNearest(scene: SceneDesign, cabinet: PlacedCabinet): SceneDesign | null {
  const current = findPlacedCabinet(scene, cabinet.id)
  const ownWall = current === undefined ? null : (frameOfCabinet(scene.room, current)?.wall.id ?? null)
  const walls: readonly WallId[] = roomWallSegments(scene.room)
    .map((wall) => wall.id)
    .sort((a, b) => Number(b === ownWall) - Number(a === ownWall))
  let best: PlacedCabinet | null = null
  let bestMm = Infinity
  for (const wallId of walls) {
    const hung = hangOn(scene, wallFrame(scene.room, wallId), cabinet, cabinet)
    const awayMm =
      hung === null
        ? Infinity
        : Math.hypot(hung.positionX - cabinet.positionX, hung.positionZ - cabinet.positionZ)
    if (awayMm < bestMm - TIE_MM) {
      best = hung
      bestMm = awayMm
    }
  }
  return withHung(scene, best)
}

export function hangOnNextWall(
  scene: SceneDesign,
  current: PlacedCabinet,
  turned: PlacedCabinet
): SceneDesign | null {
  const frames = roomWallSegments(scene.room).map((wall) => wallFrame(scene.room, wall.id))
  const ownWall = frameOfCabinet(scene.room, current)?.wall.id
  let rotationDeg = turned.rotationDeg
  for (let turn = 0; turn < frames.length; turn += 1) {
    for (const frame of frames) {
      if (frame.rotationDeg !== rotationDeg || frame.wall.id === ownWall) {
        continue
      }
      const hung = hangOn(scene, frame, turned, turned)
      if (hung !== null) {
        return withHung(scene, hung)
      }
    }
    rotationDeg = rotationStep(rotationDeg)
  }
  return null
}

export function slideAlongWall(
  scene: SceneDesign,
  frame: WallFrame,
  placed: PlacedCabinet,
  target: FloorPosition
): SceneDesign | null {
  return Math.abs(alongWall(frame, target) - alongWall(frame, placed)) < TIE_MM
    ? scene
    : withHung(scene, hangOn(scene, frame, placed, target))
}
