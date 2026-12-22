import { designMustHangOnWall, designWorktopEligible } from './design'
import { cabinetFootprintSize, cabinetOverlapsOthers, placedCabinetRect } from './footprint'
import { roomContainsRect, roomWallSegments, type WallId } from './room'
import {
  alongWall,
  frameOfCabinet,
  isHanging,
  offWall,
  rectOnWall,
  standOnWall,
  wallFrame,
  withCabinets,
  type WallEnd,
  type WallFrame
} from './rowFrame'
import {
  barriersFor,
  centreOf,
  endOf,
  latestEnd,
  meetsAt,
  mirrored,
  pushLeft,
  pushRight,
  rowItems,
  rowMembers,
  ruleAt,
  touchingAfter,
  withinBounds,
  FIT_EPSILON_MM,
  type Meets,
  type RowItem
} from './rowPush'
import { cornerMm, type Stretch } from './rowSpace'
import { findPlacedCabinet, type PlacedCabinet, type SceneDesign } from './scene'
import { resolveDragPose, SNAP_DISTANCE_MM } from './snap'
import { hangNearest } from './wallHang'

export const OTHER_WALL_CLOSER_MM = 300
export const LEAVES_WALL_MM = 500

interface Pointer {
  readonly positionX: number
  readonly positionZ: number
}

function targetFrame(base: SceneDesign, own: WallFrame, depthMm: number, pointer: Pointer): WallFrame | null {
  const distanceTo = (frame: WallFrame): number => Math.max(0, offWall(frame, pointer))
  const pulledMm = offWall(own, pointer) - depthMm / 2
  let target = own
  if (pulledMm > SNAP_DISTANCE_MM) {
    for (const wall of roomWallSegments(base.room)) {
      const frame = wallFrame(base.room, wall.id)
      const closer = distanceTo(own) - distanceTo(frame)
      if (closer > OTHER_WALL_CLOSER_MM && distanceTo(frame) < distanceTo(target)) {
        target = frame
      }
    }
  }
  return distanceTo(target) - depthMm / 2 > LEAVES_WALL_MM ? null : target
}

function unitEdges(scene: SceneDesign, wallId: WallId): readonly number[] {
  return scene.cabinets
    .filter((cabinet) => designWorktopEligible(cabinet.design))
    .flatMap((cabinet) => {
      const frame = frameOfCabinet(scene.room, cabinet)
      if (frame === null || frame.wall.id !== wallId) {
        return []
      }
      const rect = rectOnWall(frame, placedCabinetRect(cabinet))
      return [rect.fromMm, rect.toMm]
    })
}

function snapped(
  desiredMm: number,
  widthMm: number,
  slot: { readonly fromMm: number; readonly toMm: number },
  edges: readonly number[]
): number {
  const lastMm = slot.toMm - widthMm
  let best = Math.min(lastMm, Math.max(slot.fromMm, desiredMm))
  let distance = Infinity
  const targets = [slot.fromMm, lastMm, ...edges, ...edges.map((edge) => edge - widthMm)]
  for (const target of targets) {
    const away = Math.abs(target - desiredMm)
    if (away <= SNAP_DISTANCE_MM && away < distance && target >= slot.fromMm && target <= lastMm) {
      best = target
      distance = away
    }
  }
  return best
}

interface Row {
  readonly base: SceneDesign
  readonly frame: WallFrame
  readonly dragged: PlacedCabinet
  readonly fromCentre: number | null
  readonly others: readonly RowItem[]
  readonly barriers: readonly Stretch[]
  readonly minMm: number
  readonly maxMm: number
  readonly edges: readonly number[]
  readonly meets: Meets
}

function rowWithout(
  base: SceneDesign,
  frame: WallFrame,
  dragged: PlacedCabinet,
  fromCentre: number | null
): Row {
  const rest: SceneDesign = {
    ...base,
    cabinets: base.cabinets.filter((cabinet) => cabinet.id !== dragged.id)
  }
  const members = rowMembers(rest, frame, isHanging(dragged))
  const level = members.filter((member) => isHanging(member) === isHanging(dragged))
  const cornerAt = (end: WallEnd): number => {
    const rule = ruleAt(rest, frame, end, fromCentre === null ? level : [...level, dragged])
    return cornerMm(rest, frame, end, dragged, rule === 'none' ? 'none' : 'dead')
  }
  return {
    base,
    frame,
    dragged,
    fromCentre,
    others: rowItems(rest, frame, members),
    barriers: barriersFor(rest, frame, dragged, new Set(members.map((member) => member.id))),
    minMm: cornerAt('start'),
    maxMm: frame.lengthMm - cornerAt('end'),
    edges: isHanging(dragged) ? unitEdges(rest, frame.wall.id) : [],
    meets: meetsAt(base.plinth.heightMm)
  }
}

function insertAt(row: Row, passedTo: number, desiredMm: number): SceneDesign | null {
  const { base, frame, dragged, fromCentre, others, meets } = row
  const { widthMm } = cabinetFootprintSize(dragged.design)
  const id = dragged.id
  const isBefore = (centre: number): boolean =>
    centre < passedTo || (centre === passedTo && fromCentre !== null && fromCentre > centre)

  let { minMm, maxMm } = row
  for (const barrier of row.barriers) {
    if (isBefore(centreOf(barrier))) {
      minMm = Math.max(minMm, barrier.toMm)
    } else {
      maxMm = Math.min(maxMm, barrier.fromMm)
    }
  }

  const itemAt = (fromMm: number): RowItem => ({
    cabinet: dragged,
    fromMm,
    widthMm,
    nearMm: 0,
    minMm,
    maxMm
  })
  let settled = others
  if (fromCentre !== null && passedTo !== fromCentre) {
    const rightwards = passedTo > fromCentre
    const own = itemAt(fromCentre - widthMm / 2)
    const inOrder = [...others, own].sort((a, b) => a.fromMm + endOf(a) - b.fromMm - endOf(b))
    const chain = rightwards
      ? touchingAfter(inOrder, id, meets, passedTo)
      : touchingAfter(mirrored(inOrder, frame.lengthMm), id, meets, frame.lengthMm - passedTo)
    const shiftMm = rightwards ? -widthMm : widthMm
    const closed = others.map((item) =>
      chain.has(item.cabinet.id) ? { ...item, fromMm: item.fromMm + shiftMm } : item
    )
    settled = rightwards ? pushLeft(closed, chain, meets) : pushRight(closed, chain, meets)
  }

  const index = others.filter((item) => isBefore(item.fromMm + item.widthMm / 2)).length
  const withDragged = (fromMm: number): readonly RowItem[] => [
    ...settled.slice(0, index),
    itemAt(fromMm),
    ...settled.slice(index)
  ]
  const probe = itemAt(desiredMm)
  let slotFrom = minMm
  let slotTo = maxMm
  settled.forEach((item, position) => {
    if (!meets(probe, item)) {
      return
    }
    if (position < index) {
      slotFrom = Math.max(slotFrom, endOf(item))
    } else {
      slotTo = Math.min(slotTo, item.fromMm)
    }
  })

  let fromMm: number
  if (slotTo - slotFrom >= widthMm - FIT_EPSILON_MM) {
    fromMm = snapped(desiredMm, widthMm, { fromMm: slotFrom, toMm: slotTo }, row.edges)
  } else {
    const placed = withDragged(slotFrom)
    const lastMm = latestEnd(placed, id, meets) - widthMm
    const firstMm = frame.lengthMm - latestEnd(mirrored(placed, frame.lengthMm), id, meets)
    if (lastMm < firstMm - FIT_EPSILON_MM) {
      return null
    }
    fromMm = Math.max(firstMm, Math.min(lastMm, slotFrom))
  }

  const pushing = new Set([id])
  const items = pushLeft(pushRight(withDragged(fromMm), pushing, meets), pushing, meets)
  if (!withinBounds(items)) {
    return null
  }
  const before = new Map(others.map((item) => [item.cabinet.id, item.fromMm]))
  const changed = new Map<string, PlacedCabinet>()
  for (const item of items) {
    if (item.fromMm !== before.get(item.cabinet.id)) {
      changed.set(item.cabinet.id, standOnWall(frame, item.cabinet, item.fromMm, item.nearMm))
    }
  }
  return withCabinets(base, changed)
}

function dragAlong(
  base: SceneDesign,
  frame: WallFrame,
  dragged: PlacedCabinet,
  pointer: Pointer,
  sameWall: boolean
): SceneDesign | null {
  const { widthMm } = cabinetFootprintSize(dragged.design)
  const centre = alongWall(frame, pointer)
  const desiredMm = Math.round(centre - widthMm / 2)
  if (!sameWall) {
    return insertAt(rowWithout(base, frame, dragged, null), centre, desiredMm)
  }
  const rect = rectOnWall(frame, placedCabinetRect(dragged))
  const start = centreOf(rect)
  const row = rowWithout(base, frame, dragged, start)
  const centres = [
    ...row.others.map((item) => item.fromMm + item.widthMm / 2),
    ...row.barriers.map((barrier) => centreOf(barrier))
  ]
  const between = [...new Set(centres)]
    .filter((other) => (centre > start ? other > start && other < centre : other < start && other > centre))
    .sort((a, b) => (centre > start ? b - a : a - b))
  for (const passedTo of [centre, ...between, start]) {
    const next = insertAt(row, passedTo, desiredMm)
    if (next !== null) {
      return next
    }
  }
  return base
}

function dragFreely(base: SceneDesign, dragged: PlacedCabinet, pointer: Pointer): SceneDesign | null {
  const plinthMm = base.plinth.heightMm
  const others = base.cabinets.filter((cabinet) => cabinet.id !== dragged.id)
  const candidate: PlacedCabinet = {
    ...dragged,
    positionX: Math.round(pointer.positionX),
    positionZ: Math.round(pointer.positionZ)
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
  return { ...base, cabinets: base.cabinets.map((cabinet) => (cabinet.id === dragged.id ? next : cabinet)) }
}

export function dragCabinet(base: SceneDesign, id: string, pointer: Pointer): SceneDesign | null {
  const dragged = findPlacedCabinet(base, id)
  if (dragged === undefined) {
    return null
  }
  if (
    Math.abs(pointer.positionX - dragged.positionX) < 1 &&
    Math.abs(pointer.positionZ - dragged.positionZ) < 1
  ) {
    return base
  }
  const own = frameOfCabinet(base.room, dragged)
  const mustHang = designMustHangOnWall(dragged.design)
  if (own === null) {
    return mustHang
      ? hangNearest(base, { ...dragged, ...pointer })
      : dragFreely(base, dragged, pointer)
  }
  const target = targetFrame(base, own, cabinetFootprintSize(dragged.design).depthMm, pointer)
  if (target === null && !mustHang) {
    return dragFreely(base, dragged, pointer)
  }
  if (target !== null && target.wall.id !== own.wall.id) {
    const moved = dragAlong(base, target, dragged, pointer, false)
    if (moved !== null) {
      return moved
    }
  }
  return dragAlong(base, own, dragged, pointer, true)
}
