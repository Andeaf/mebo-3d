import { Vector3 } from 'three'
import { cabinetFootprintSize, placedCabinetRect, placedVerticalInterval, unionRect } from '@core/footprint'
import { wallOf } from '@core/placement'
import {
  roomInteriorRect,
  roomWallSegments,
  wallInteriorNormal,
  type RoomDesign,
  type WallId,
  type WallSegment
} from '@core/room'
import type { PlacedCabinet, SceneDesign } from '@core/scene'

export interface BoundsMm {
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
  readonly minZ: number
  readonly maxZ: number
}

export interface ViewSize {
  readonly width: number
  readonly height: number
}

export interface Insets {
  readonly top: number
  readonly bottom: number
  readonly side: number
}

export interface PerspectiveFrame {
  readonly position: Vector3
  readonly target: Vector3
}

export interface OrthographicFrame {
  readonly target: Vector3
  readonly pixelsPerMeter: number
}

const UP = new Vector3(0, 1, 0)
const TURN_RAD = 0.5
const TILT_RAD = 0.3
const KITCHEN_MARGIN_MM = 200
const CLOCKWISE: readonly WallId[] = ['back', 'right', 'front', 'left']

export function wallSegment(room: RoomDesign, id: WallId): WallSegment {
  const walls = roomWallSegments(room)
  return walls.find((wall) => wall.id === id) ?? walls[0]
}

export function wallNormal(room: RoomDesign, id: WallId): Vector3 {
  const { x, z } = wallInteriorNormal(wallSegment(room, id))
  return new Vector3(x, 0, z)
}

export function rightAlongWall(normal: Vector3): Vector3 {
  return UP.clone().cross(normal)
}

export function sceneBounds(scene: SceneDesign): BoundsMm {
  const rect = unionRect(scene.cabinets.map(placedCabinetRect))
  if (rect === null) {
    return roomBounds(scene.room)
  }
  const plinthMm = scene.plinth.heightMm
  return {
    minX: rect.minX - KITCHEN_MARGIN_MM,
    maxX: rect.maxX + KITCHEN_MARGIN_MM,
    minZ: rect.minZ,
    maxZ: rect.maxZ,
    minY: 0,
    maxY: Math.max(...scene.cabinets.map((placed) => placedVerticalInterval(placed, plinthMm).topMm))
  }
}

export function roomBounds(room: RoomDesign): BoundsMm {
  return { ...roomInteriorRect(room), minY: 0, maxY: room.wallHeightMm }
}

export interface ViewSide {
  readonly wall: WallId
  readonly side: 1 | -1
}

export function kitchenSide(scene: SceneDesign): ViewSide {
  const widths = new Map<WallId, number>()
  for (const placed of scene.cabinets) {
    const wall = wallOf(scene, placed)
    if (wall !== null) {
      widths.set(wall, (widths.get(wall) ?? 0) + cabinetFootprintSize(placed.design).widthMm)
    }
  }
  const widthOn = (id: WallId): number => widths.get(id) ?? 0
  const main = CLOCKWISE.reduce((best, id) => (widthOn(id) > widthOn(best) ? id : best))
  const index = CLOCKWISE.indexOf(main)
  const onRight = widthOn(CLOCKWISE[(index + 1) % 4])
  const onLeft = widthOn(CLOCKWISE[(index + 3) % 4])
  return { wall: main, side: onRight > onLeft ? -1 : 1 }
}

export function lookDirection(scene: SceneDesign): Vector3 {
  const { wall, side } = kitchenSide(scene)
  const normal = wallNormal(scene.room, wall)
  const right = rightAlongWall(normal)
  return normal
    .multiplyScalar(Math.cos(TURN_RAD) * Math.cos(TILT_RAD))
    .addScaledVector(right, side * Math.sin(TURN_RAD) * Math.cos(TILT_RAD))
    .addScaledVector(UP, Math.sin(TILT_RAD))
    .normalize()
}

export function pieceBounds(placed: PlacedCabinet, plinthMm: number): BoundsMm {
  const { bottomMm, topMm } = placedVerticalInterval(placed, plinthMm)
  return { ...placedCabinetRect(placed), minY: bottomMm, maxY: topMm }
}

const LEAST_TURN = Math.sin((15 * Math.PI) / 180)
const MOST_TILT = Math.sin((60 * Math.PI) / 180)
const BESIDE_MM = 60

function frontAndRight(placed: PlacedCabinet): { readonly front: Vector3; readonly right: Vector3 } {
  const angle = (placed.rotationDeg * Math.PI) / 180
  const front = new Vector3(Math.sin(angle), 0, Math.cos(angle))
  return { front, right: rightAlongWall(front) }
}

function hasNeighbour(scene: SceneDesign, placed: PlacedCabinet, towards: Vector3): boolean {
  const own = pieceBounds(placed, scene.plinth.heightMm)
  return scene.cabinets.some((other) => {
    const bounds = pieceBounds(other, scene.plinth.heightMm)
    const [dx, dz] = [towards.x * BESIDE_MM, towards.z * BESIDE_MM]
    return (
      other.id !== placed.id &&
      bounds.minX < own.maxX + dx - 1 &&
      bounds.maxX > own.minX + dx + 1 &&
      bounds.minZ < own.maxZ + dz - 1 &&
      bounds.maxZ > own.minZ + dz + 1 &&
      bounds.minY < own.maxY - 1 &&
      bounds.maxY > own.minY + 1
    )
  })
}

export function showsDepth(placed: PlacedCabinet, direction: Vector3): boolean {
  const towards = direction.clone().normalize()
  const { front, right } = frontAndRight(placed)
  return (
    Math.abs(towards.dot(right)) >= LEAST_TURN &&
    Math.abs(towards.dot(front)) >= LEAST_TURN &&
    Math.abs(towards.y) <= MOST_TILT
  )
}

export function obliqueDirection(scene: SceneDesign, placed: PlacedCabinet, from: Vector3): Vector3 {
  const { front, right } = frontAndRight(placed)
  const nearest = from.dot(right) < 0 ? -1 : 1
  const blocked = (side: 1 | -1): boolean => hasNeighbour(scene, placed, right.clone().multiplyScalar(side))
  const side = blocked(nearest) && !blocked(nearest === 1 ? -1 : 1) ? -nearest : nearest
  return front
    .multiplyScalar(Math.cos(TURN_RAD) * Math.cos(TILT_RAD))
    .addScaledVector(right, side * Math.sin(TURN_RAD) * Math.cos(TILT_RAD))
    .addScaledVector(UP, Math.sin(TILT_RAD))
    .normalize()
}

function cornersOf(bounds: BoundsMm): Vector3[] {
  return [bounds.minX, bounds.maxX].flatMap((x) =>
    [bounds.minY, bounds.maxY].flatMap((y) =>
      [bounds.minZ, bounds.maxZ].map((z) => new Vector3(x / 1000, y / 1000, z / 1000))
    )
  )
}

const FIT_STEPS = 6
const MIN_DISTANCE_M = 0.8

export function perspectiveFrame(
  bounds: BoundsMm,
  direction: Vector3,
  fovDeg: number,
  size: ViewSize,
  insets: Insets
): PerspectiveFrame {
  const toCamera = direction.clone().normalize()
  const right = UP.clone().cross(toCamera).normalize()
  const up = toCamera.clone().cross(right)
  const tanY = Math.tan((fovDeg * Math.PI) / 360)
  const tanX = (tanY * size.width) / size.height
  const usableX = Math.max(0.2, 1 - (2 * insets.side) / size.width)
  const usableY = Math.max(0.2, 1 - (insets.top + insets.bottom) / size.height)
  const centreY = (insets.bottom - insets.top) / size.height
  const corners = cornersOf(bounds)
  const target = corners.reduce((sum, corner) => sum.add(corner), new Vector3()).divideScalar(corners.length)
  let distance = MIN_DISTANCE_M
  for (let step = 0; step < FIT_STEPS; step += 1) {
    const seen = corners.map((corner) => {
      const offset = corner.clone().sub(target)
      return { x: offset.dot(right), y: offset.dot(up), near: offset.dot(toCamera) }
    })
    distance = Math.max(
      MIN_DISTANCE_M,
      ...seen.map(({ x, near }) => near + Math.abs(x) / (tanX * usableX)),
      ...seen.map(({ y, near }) => {
        const free = y >= 0 ? usableY + centreY : usableY - centreY
        return near + Math.abs(y) / (tanY * Math.max(0.1, free))
      })
    )
    const screenX = seen.map(({ x, near }) => x / ((distance - near) * tanX))
    const screenY = seen.map(({ y, near }) => y / ((distance - near) * tanY))
    const middleX = (Math.min(...screenX) + Math.max(...screenX)) / 2
    const middleY = (Math.min(...screenY) + Math.max(...screenY)) / 2
    target.addScaledVector(right, middleX * distance * tanX)
    target.addScaledVector(up, (middleY - centreY) * distance * tanY)
  }
  return { position: target.clone().addScaledVector(toCamera, distance), target }
}

export function orthographicFrame(
  widthMm: number,
  heightMm: number,
  centre: Vector3,
  screenUp: Vector3,
  size: ViewSize,
  insets: Insets
): OrthographicFrame {
  const usableWidth = Math.max(100, size.width - 2 * insets.side)
  const usableHeight = Math.max(100, size.height - insets.top - insets.bottom)
  const pixelsPerMeter = Math.min(usableWidth / (widthMm / 1000), usableHeight / (heightMm / 1000))
  const lift = (insets.bottom - insets.top) / 2 / pixelsPerMeter
  return { target: centre.clone().addScaledVector(screenUp, -lift), pixelsPerMeter }
}
