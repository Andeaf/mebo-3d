import { designMustHangOnWall } from './design'
import { placedCabinetRect } from './footprint'
import type { RoomDesign, WallId } from './room'
import {
  frameOfCabinet,
  isHanging,
  isLegalAt,
  rectOnWall,
  standOnWall,
  wallFrame,
  type WallFrame
} from './rowFrame'
import {
  barriersFor,
  centreOf,
  endOf,
  meetsAt,
  mirrored,
  rowMembers,
  ruleAt,
  FIT_EPSILON_MM,
  type Meets,
  type RowItem
} from './rowPush'
import { cornerMm, type CornerRule } from './rowSpace'
import type { PlacedCabinet, SceneDesign } from './scene'
import { tryPlaceWithoutOverlap } from './snap'
import { hangNearest } from './wallHang'

const WALL_ORDER: readonly WallId[] = ['back', 'left', 'right', 'front']

export type RoomFit =
  | { readonly ok: true; readonly scene: SceneDesign }
  | { readonly ok: false; readonly wallId: WallId | null; readonly missingMm: number }

function squeeze(items: readonly RowItem[], meets: Meets): { items: readonly RowItem[]; missingMm: number } {
  const backwards: RowItem[] = []
  for (const item of [...items].reverse()) {
    let toMm = Math.min(endOf(item), item.maxMm)
    for (const after of backwards) {
      if (meets(item, after)) {
        toMm = Math.min(toMm, after.fromMm)
      }
    }
    backwards.push({ ...item, fromMm: toMm - item.widthMm })
  }
  const forwards: RowItem[] = []
  let missingMm = 0
  for (const item of backwards.reverse()) {
    let fromMm = Math.max(item.fromMm, item.minMm)
    for (const before of forwards) {
      if (meets(before, item)) {
        fromMm = Math.max(fromMm, endOf(before))
      }
    }
    const placed = { ...item, fromMm }
    missingMm = Math.max(missingMm, endOf(placed) - item.maxMm)
    forwards.push(placed)
  }
  return { items: forwards, missingMm }
}

function fitWall(
  old: SceneDesign,
  done: SceneDesign,
  oldFrame: WallFrame,
  frame: WallFrame,
  members: readonly PlacedCabinet[],
  relaxed: boolean
): { items: readonly RowItem[]; missingMm: number } {
  const fromEnd = frame.wall.id === 'left'
  const growthMm = fromEnd ? frame.lengthMm - oldFrame.lengthMm : 0
  const levels = [true, false].map((hanging) => members.filter((member) => isHanging(member) === hanging))
  const rule = (end: 'start' | 'end', hanging: boolean): CornerRule =>
    relaxed ? 'none' : ruleAt(old, oldFrame, end, levels[hanging ? 0 : 1])
  const items = members
    .map((cabinet): RowItem => {
      const rect = rectOnWall(oldFrame, placedCabinetRect(cabinet))
      const fromMm = rect.fromMm + growthMm
      const widthMm = rect.toMm - rect.fromMm
      const hanging = isHanging(cabinet)
      let minMm = cornerMm(old, oldFrame, 'start', cabinet, rule('start', hanging))
      let maxMm = frame.lengthMm - cornerMm(old, oldFrame, 'end', cabinet, rule('end', hanging))
      for (const barrier of barriersFor(done, frame, cabinet, new Set())) {
        if (centreOf(barrier) < frame.lengthMm / 2) {
          minMm = Math.max(minMm, barrier.toMm)
        } else {
          maxMm = Math.min(maxMm, barrier.fromMm)
        }
      }
      return { cabinet, fromMm, widthMm, nearMm: 0, minMm, maxMm }
    })
    .sort((a, b) => a.fromMm + endOf(a) - b.fromMm - endOf(b))
  const meets = meetsAt(old.plinth.heightMm)
  if (!fromEnd) {
    return squeeze(items, meets)
  }
  const fitted = squeeze(mirrored(items, frame.lengthMm), meets)
  return { items: mirrored(fitted.items, frame.lengthMm), missingMm: fitted.missingMm }
}

export function fitIntoRoom(scene: SceneDesign, room: RoomDesign): RoomFit {
  if (room.widthMm === scene.room.widthMm && room.lengthMm === scene.room.lengthMm) {
    return { ok: true, scene: { ...scene, room } }
  }
  const placed = new Map<string, PlacedCabinet>()
  const sceneSoFar = (): SceneDesign => ({ ...scene, room, cabinets: [...placed.values()] })
  for (const wallId of WALL_ORDER) {
    const oldFrame = wallFrame(scene.room, wallId)
    const frame = wallFrame(room, wallId)
    const members = rowMembers(scene, oldFrame, false)
    if (members.length === 0) {
      continue
    }
    const done = sceneSoFar()
    const strict = fitWall(scene, done, oldFrame, frame, members, false)
    const fitted =
      strict.missingMm <= FIT_EPSILON_MM ? strict : fitWall(scene, done, oldFrame, frame, members, true)
    if (fitted.missingMm > FIT_EPSILON_MM) {
      return { ok: false, wallId, missingMm: Math.ceil(fitted.missingMm - FIT_EPSILON_MM) }
    }
    for (const item of fitted.items) {
      const next = standOnWall(frame, item.cabinet, item.fromMm)
      if (!isLegalAt(sceneSoFar(), next)) {
        return { ok: false, wallId: null, missingMm: 0 }
      }
      placed.set(next.id, next)
    }
  }
  for (const cabinet of scene.cabinets) {
    if (frameOfCabinet(scene.room, cabinet) !== null) {
      continue
    }
    const current = sceneSoFar()
    const place = designMustHangOnWall(cabinet.design) ? hangNearest : tryPlaceWithoutOverlap
    const kept = isLegalAt(current, cabinet) ? cabinet : place(current, cabinet)
    if (kept === null) {
      return { ok: false, wallId: null, missingMm: 0 }
    }
    const next = 'cabinets' in kept ? kept.cabinets.find((other) => other.id === cabinet.id) : kept
    if (next !== undefined) {
      placed.set(next.id, next)
    }
  }
  return {
    ok: true,
    scene: {
      ...scene,
      room,
      cabinets: scene.cabinets.map((cabinet) => placed.get(cabinet.id) ?? cabinet)
    }
  }
}
