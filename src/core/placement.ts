import type { CabinetDesign } from './cabinet'
import { clampDesign, designWidthLimits, designWithWidthMm, designWorktopEligible } from './design'
import { cabinetFootprintSize, frontDirection, placedCabinetRect, OVERLAP_EPSILON_MM } from './footprint'
import { clampRoom, type RoomDesign, type WallId } from './room'
import { dragCabinet } from './rowDrag'
import {
  frameOfCabinet,
  isHanging,
  isLegalAt,
  rectOnWall,
  shareHeight,
  standOnWall,
  wallFrame,
  withCabinets,
  worldFromMm,
  type WallFrame,
  type WallRect
} from './rowFrame'
import {
  endOf,
  latestEnd,
  meetsAt,
  mirrored,
  pushLeft,
  pushRight,
  rowItems,
  rowMembers,
  touchingAfter,
  withinBounds,
  FIT_EPSILON_MM,
  type Meets,
  type RowItem
} from './rowPush'
import { fitIntoRoom } from './rowRoom'
import { cornerIsTight, freeStretches, inFrontOfEachOther, stretchLength, type Stretch } from './rowSpace'
import { findPlacedCabinet, type PlacedCabinet, type SceneDesign } from './scene'
import { tryPlaceWithoutOverlap, FLUSH_TOLERANCE_MM } from './snap'

export interface RowOffer {
  readonly wallId: WallId
  readonly fromMm: number
  readonly widthMm: number
}

export type RefusalReason = 'space' | 'front-zone' | 'corner'

export interface Refusal {
  readonly ok: false
  readonly reason: RefusalReason
  readonly missingMm: number | null
  readonly offer: RowOffer | null
  readonly wallId: WallId | null
}

export interface LineUp {
  readonly count: number
  readonly base: SceneDesign
  readonly scene: SceneDesign | null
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

const REFUSED: Refusal = { ok: false, reason: 'space', missingMm: null, offer: null, wallId: null }
const WALLS_WITH_UNITS: readonly WallId[] = ['back', 'left', 'right', 'front']

function refusedFor(missingMm: number): Refusal {
  const whole = Math.ceil(missingMm - FIT_EPSILON_MM)
  return { ...REFUSED, missingMm: whole > 0 ? whole : null }
}

function placedIn(scene: SceneDesign, id: string): Placed {
  const cabinet = findPlacedCabinet(scene, id)
  return { ok: true, scene, wallId: cabinet === undefined ? null : wallOf(scene, cabinet), offer: null }
}

export function placeFree(scene: SceneDesign, updated: PlacedCabinet): SceneDesign | null {
  return tryPlaceWithoutOverlap(scene, updated)
}

export function lineUpAfter(_base: SceneDesign, _next: SceneDesign): LineUp | null {
  return null
}

function throughGate(scene: SceneDesign, updated: PlacedCabinet): PlacementResult {
  const placed = placeFree(scene, updated)
  return placed === null ? REFUSED : placedIn(placed, updated.id)
}

export function wallOf(scene: SceneDesign, placed: PlacedCabinet): WallId | null {
  return frameOfCabinet(scene.room, placed)?.wall.id ?? null
}

function widthOf(cabinet: PlacedCabinet): number {
  return cabinetFootprintSize(cabinet.design).widthMm
}

function wallsToTry(scene: SceneDesign, candidate: PlacedCabinet, shown: WallId | null): readonly WallId[] {
  const tight = (wallId: WallId, end: 'start' | 'end'): boolean =>
    cornerIsTight(scene, wallFrame(scene.room, wallId), end, candidate)
  const sides: readonly WallId[] =
    tight('right', 'start') && !tight('left', 'end') ? ['right', 'left'] : ['left', 'right']
  const order: readonly WallId[] = ['back', ...sides]
  return shown === null ? order : [shown, ...order.filter((wallId) => wallId !== shown)]
}

function fitsFrom(stretches: readonly Stretch[], fromMm: number, widthMm: number): boolean {
  return stretches.some(
    (stretch) =>
      fromMm >= stretch.fromMm - FIT_EPSILON_MM && fromMm + widthMm <= stretch.toMm + FIT_EPSILON_MM
  )
}

function startIn(frame: WallFrame, stretch: Stretch, widthMm: number): number {
  return frame.wall.id === 'left' ? stretch.toMm - widthMm : stretch.fromMm
}

function firstFree(scene: SceneDesign, frame: WallFrame, candidate: PlacedCabinet): PlacedCabinet | null {
  const widthMm = widthOf(candidate)
  const fitting = freeStretches(scene, frame, candidate).filter(
    (stretch) => stretchLength(stretch) >= widthMm - FIT_EPSILON_MM
  )
  const stretch = frame.wall.id === 'left' ? fitting[fitting.length - 1] : fitting[0]
  return stretch === undefined
    ? null
    : standOnWall(frame, candidate, startIn(frame, stretch, widthMm))
}

function besideFreeStanding(
  scene: SceneDesign,
  beside: PlacedCabinet,
  candidate: PlacedCabinet
): PlacedCabinet | null {
  const front = frontDirection(beside.rotationDeg)
  const besideSize = cabinetFootprintSize(beside.design)
  const size = cabinetFootprintSize(candidate.design)
  const along = (besideSize.widthMm + size.widthMm) / 2
  const forward = (besideSize.depthMm - size.depthMm) / 2
  for (const side of [1, -1]) {
    const next: PlacedCabinet = {
      ...candidate,
      positionX: beside.positionX + side * front.z * along + front.x * forward,
      positionZ: beside.positionZ - side * front.x * along + front.z * forward,
      rotationDeg: beside.rotationDeg
    }
    if (isLegalAt(scene, next) && !scene.cabinets.some((other) => inFrontOfEachOther(next, other))) {
      return next
    }
  }
  return null
}

function besideSelected(
  scene: SceneDesign,
  beside: PlacedCabinet,
  candidate: PlacedCabinet
): PlacedCabinet | null {
  const frame = frameOfCabinet(scene.room, beside)
  if (frame === null) {
    return besideFreeStanding(scene, beside, candidate)
  }
  const widthMm = widthOf(candidate)
  const rect = rectOnWall(frame, placedCabinetRect(beside))
  const stretches = freeStretches(scene, frame, candidate)
  const fromMm = [rect.toMm, rect.fromMm - widthMm].find((from) => fitsFrom(stretches, from, widthMm))
  return fromMm === undefined ? null : standOnWall(frame, candidate, fromMm)
}

function aboveUncoveredUnit(
  scene: SceneDesign,
  candidate: PlacedCabinet,
  shown: WallId | null
): PlacedCabinet | null {
  const walls = shown === null ? WALLS_WITH_UNITS : [shown, ...WALLS_WITH_UNITS.filter((id) => id !== shown)]
  const limits = designWidthLimits(candidate.design)
  for (const wallId of walls) {
    const frame = wallFrame(scene.room, wallId)
    const members = rowMembers(scene, frame, false)
    const rectOf = (cabinet: PlacedCabinet): WallRect => rectOnWall(frame, placedCabinetRect(cabinet))
    const hanging = members.filter(isHanging).map(rectOf)
    const units = members
      .filter((cabinet) => designWorktopEligible(cabinet.design))
      .map(rectOf)
      .sort((a, b) => a.fromMm - b.fromMm)
    for (const unit of units) {
      if (
        hanging.some(
          (rect) => Math.min(rect.toMm, unit.toMm) - Math.max(rect.fromMm, unit.fromMm) > OVERLAP_EPSILON_MM
        )
      ) {
        continue
      }
      const design =
        limits === null
          ? candidate.design
          : clampDesign(designWithWidthMm(candidate.design, unit.toMm - unit.fromMm))
      const next = standOnWall(frame, { ...candidate, design }, unit.fromMm)
      const blocked = scene.cabinets.some(
        (other) =>
          wallOf(scene, other) !== wallId &&
          shareHeight(other, next, scene.plinth.heightMm) &&
          inFrontOfEachOther(next, other)
      )
      if (!blocked && isLegalAt(scene, next)) {
        return next
      }
    }
  }
  return null
}

function remainderOffer(
  scene: SceneDesign,
  candidate: PlacedCabinet,
  frame: WallFrame,
  beside: PlacedCabinet | null
): RowOffer | null {
  const limits = designWidthLimits(candidate.design)
  if (limits === null || limits.min === limits.max) {
    return null
  }
  const usable = (lengthMm: number): number | null => {
    const widthMm = Math.floor(lengthMm + FIT_EPSILON_MM)
    return widthMm >= limits.min && widthMm <= limits.max && widthMm < widthOf(candidate) ? widthMm : null
  }
  const offerAt = (fromMm: number, widthMm: number): RowOffer => ({
    wallId: frame.wall.id,
    fromMm: worldFromMm(frame, fromMm, widthMm),
    widthMm
  })
  const stretches = freeStretches(scene, frame, candidate)
  if (beside !== null) {
    const rect = rectOnWall(frame, placedCabinetRect(beside))
    const right = stretches.find((stretch) => fitsFrom([stretch], rect.toMm, 0))
    const rightMm = right === undefined ? null : usable(right.toMm - rect.toMm)
    if (rightMm !== null) {
      return offerAt(rect.toMm, rightMm)
    }
    const left = stretches.find((stretch) => fitsFrom([stretch], rect.fromMm, 0))
    const leftMm = left === undefined ? null : usable(rect.fromMm - left.fromMm)
    return leftMm === null ? null : offerAt(rect.fromMm - leftMm, leftMm)
  }
  const longest = stretches.reduce<Stretch | null>(
    (best, stretch) => (best === null || stretchLength(stretch) > stretchLength(best) ? stretch : best),
    null
  )
  const widthMm = longest === null ? null : usable(stretchLength(longest))
  return longest === null || widthMm === null ? null : offerAt(startIn(frame, longest, widthMm), widthMm)
}

function noPlace(scene: SceneDesign, candidate: PlacedCabinet, walls: readonly WallId[]): Refusal {
  const widthMm = widthOf(candidate)
  const fits = (stretch: Stretch): boolean => stretchLength(stretch) >= widthMm - FIT_EPSILON_MM
  const frames = walls.map((wallId) => wallFrame(scene.room, wallId))
  if (
    frames.some((frame) =>
      freeStretches(scene, frame, candidate, { frontZones: false, ownRow: true }).some(fits)
    )
  ) {
    return { ...REFUSED, reason: 'front-zone' }
  }
  let missingMm = Infinity
  for (const frame of frames) {
    const free = freeStretches(scene, frame, candidate)
    for (const span of freeStretches(scene, frame, candidate, { frontZones: true, ownRow: false }).filter(fits)) {
      const longest = free
        .filter((stretch) => stretch.fromMm >= span.fromMm && stretch.toMm <= span.toMm)
        .reduce((best, stretch) => Math.max(best, stretchLength(stretch)), 0)
      missingMm = Math.min(missingMm, widthMm - longest)
    }
  }
  return missingMm === Infinity ? REFUSED : refusedFor(missingMm)
}

export function placeNew(scene: SceneDesign, added: NewCabinet, target: PlacementTarget): PlacementResult {
  const candidate: PlacedCabinet = { ...added, positionX: 0, positionZ: 0, rotationDeg: 0 }
  const selected = target.besideId === null ? undefined : findPlacedCabinet(scene, target.besideId)
  const landed = (cabinet: PlacedCabinet, offer: RowOffer | null): Placed => ({
    ok: true,
    scene: { ...scene, cabinets: [...scene.cabinets, cabinet] },
    wallId: wallOf(scene, cabinet),
    offer
  })

  const matching = target.matchBelow && isHanging(candidate)
  const above = matching ? aboveUncoveredUnit(scene, candidate, target.wallId) : null
  if (above !== null) {
    return landed(above, null)
  }
  const beside =
    selected !== undefined && !matching && isHanging(selected) === isHanging(candidate) ? selected : null
  const flush = beside === null ? null : besideSelected(scene, beside, candidate)
  if (flush !== null) {
    return landed(flush, null)
  }

  const ownFrame = selected === undefined ? null : frameOfCabinet(scene.room, selected)
  const meant = ownFrame ?? wallFrame(scene.room, target.wallId ?? 'back')
  const offer = remainderOffer(scene, candidate, meant, ownFrame === null ? null : beside)
  const walls = wallsToTry(scene, candidate, target.wallId)
  for (const wallId of walls) {
    const next = firstFree(scene, wallFrame(scene.room, wallId), candidate)
    if (next !== null) {
      return landed(next, wallId === meant.wall.id ? null : offer)
    }
  }
  return { ...noPlace(scene, candidate, walls), offer }
}

export function acceptOffer(scene: SceneDesign, added: NewCabinet, offer: RowOffer): PlacementResult {
  const candidate: PlacedCabinet = { ...added, positionX: 0, positionZ: 0, rotationDeg: 0 }
  const frame = wallFrame(scene.room, offer.wallId)
  const widthMm = widthOf(candidate)
  const fromMm = frame.reversed
    ? frame.wall.toMm - offer.fromMm - widthMm
    : offer.fromMm - frame.wall.fromMm
  const next = standOnWall(frame, candidate, fromMm)
  if (!fitsFrom(freeStretches(scene, frame, candidate), fromMm, widthMm) || !isLegalAt(scene, next)) {
    return REFUSED
  }
  return {
    ok: true,
    scene: { ...scene, cabinets: [...scene.cabinets, next] },
    wallId: offer.wallId,
    offer: null
  }
}

function rowResult(
  scene: SceneDesign,
  frame: WallFrame,
  items: readonly RowItem[],
  updated: PlacedCabinet
): PlacementResult | null {
  if (!withinBounds(items)) {
    return null
  }
  const changed = new Map<string, PlacedCabinet>()
  for (const item of items) {
    const own = item.cabinet.id === updated.id
    const before = findPlacedCabinet(scene, item.cabinet.id)
    const fromMm =
      before === undefined ? null : rectOnWall(frame, placedCabinetRect(before)).fromMm
    if (own || item.fromMm !== fromMm) {
      changed.set(
        item.cabinet.id,
        standOnWall(frame, own ? updated : item.cabinet, item.fromMm, item.nearMm)
      )
    }
  }
  const next = withCabinets(scene, changed)
  return next === null ? null : placedIn(next, updated.id)
}

function narrowed(
  items: readonly RowItem[],
  id: string,
  widthMm: number,
  lengthMm: number,
  meets: Meets
): readonly (readonly RowItem[])[] {
  const own = items.find((item) => item.cabinet.id === id)
  if (own === undefined) {
    return []
  }
  const freedMm = own.widthMm - widthMm
  const right = touchingAfter(items, id, meets)
  const heldAtEnd = items.some(
    (item) =>
      (item.cabinet.id === id || right.has(item.cabinet.id)) &&
      endOf(item) >= item.maxMm - FLUSH_TOLERANCE_MM
  )
  const inPlace = items.map((item) => (item.cabinet.id === id ? { ...item, widthMm } : item))
  const shifted = (ids: ReadonlySet<string>, byMm: number, ownFromMm: number): readonly RowItem[] =>
    items.map((item) =>
      item.cabinet.id === id
        ? { ...item, fromMm: ownFromMm, widthMm }
        : ids.has(item.cabinet.id)
          ? { ...item, fromMm: item.fromMm + byMm }
          : item
    )
  if (!heldAtEnd) {
    return [pushLeft(shifted(right, -freedMm, own.fromMm), right, meets), inPlace]
  }
  const left = touchingAfter(mirrored(items, lengthMm), id, meets)
  return [
    pushRight(shifted(left, freedMm, own.fromMm + freedMm), left, meets),
    shifted(new Set(), 0, own.fromMm + freedMm),
    inPlace
  ]
}

export function resizeInRow(scene: SceneDesign, updated: PlacedCabinet): PlacementResult {
  const current = findPlacedCabinet(scene, updated.id)
  const frame = current === undefined ? null : frameOfCabinet(scene.room, current)
  if (current === undefined || frame === null) {
    return throughGate(scene, updated)
  }
  const id = updated.id
  const meets = meetsAt(scene.plinth.heightMm)
  const oldRect = rectOnWall(frame, placedCabinetRect(current))
  const widthMm = widthOf(updated)
  const oldWidthMm = oldRect.toMm - oldRect.fromMm
  const extraMm = widthMm - oldWidthMm
  const atOldWidth = standOnWall(
    frame,
    { ...updated, design: designWithWidthMm(updated.design, oldWidthMm) },
    oldRect.fromMm,
    oldRect.nearMm
  )
  const asBefore: SceneDesign = {
    ...scene,
    cabinets: scene.cabinets.map((cabinet) => (cabinet.id === id ? atOldWidth : cabinet))
  }
  const items = rowItems(asBefore, frame, rowMembers(asBefore, frame, isHanging(updated)))
  if (!withinBounds(items)) {
    return REFUSED
  }

  if (extraMm <= 0) {
    const options =
      extraMm === 0 ? [items] : narrowed(items, id, widthMm, frame.lengthMm, meets)
    for (const option of options) {
      const result = rowResult(scene, frame, option, updated)
      if (result !== null) {
        return result
      }
    }
    return REFUSED
  }

  const pushing = new Set([id])
  const freeRight = Math.max(0, latestEnd(items, id, meets) - oldRect.toMm)
  const flipped = mirrored(items, frame.lengthMm)
  const freeLeft = Math.max(0, latestEnd(flipped, id, meets) - (frame.lengthMm - oldRect.fromMm))
  const widened = (row: readonly RowItem[]): readonly RowItem[] =>
    pushRight(
      row.map((item) => (item.cabinet.id === id ? { ...item, widthMm } : item)),
      pushing,
      meets
    )
  if (extraMm <= freeRight + FIT_EPSILON_MM) {
    return rowResult(scene, frame, widened(items), updated) ?? REFUSED
  }
  if (extraMm <= freeLeft + FIT_EPSILON_MM) {
    return rowResult(scene, frame, mirrored(widened(flipped), frame.lengthMm), updated) ?? REFUSED
  }
  return refusedFor(extraMm - Math.max(freeRight, freeLeft))
}

export function dragInRow(
  base: SceneDesign,
  id: string,
  attemptedX: number,
  attemptedZ: number
): SceneDesign | null {
  return dragCabinet(base, id, { positionX: attemptedX, positionZ: attemptedZ })
}

export function distanceFromWall(scene: SceneDesign, id: string): WallDistance | null {
  const placed = findPlacedCabinet(scene, id)
  const frame = placed === undefined ? null : frameOfCabinet(scene.room, placed)
  if (placed === undefined || frame === null) {
    return null
  }
  const rect = rectOnWall(frame, placedCabinetRect(placed))
  return { fromLeftMm: rect.fromMm, fromRightMm: frame.lengthMm - rect.toMm }
}

export function setDistanceFromWall(
  scene: SceneDesign,
  id: string,
  side: WallSide,
  mm: number
): PlacementResult {
  const placed = findPlacedCabinet(scene, id)
  const frame = placed === undefined ? null : frameOfCabinet(scene.room, placed)
  if (placed === undefined || frame === null) {
    return REFUSED
  }
  const meets = meetsAt(scene.plinth.heightMm)
  const row = rowItems(scene, frame, rowMembers(scene, frame, isHanging(placed)))
  const rect = rectOnWall(frame, placedCabinetRect(placed))
  const widthMm = widthOf(placed)
  const fromMm = side === 'left' ? mm : frame.lengthMm - mm - widthMm
  const rightwards = fromMm >= rect.fromMm
  const items = rightwards ? row : mirrored(row, frame.lengthMm)
  const targetEnd = rightwards ? fromMm + widthMm : frame.lengthMm - fromMm
  const missingMm = targetEnd - latestEnd(items, id, meets)
  if (missingMm > FIT_EPSILON_MM) {
    const measuredFromFarEnd = rightwards === (side === 'left')
    const after = items.slice(items.findIndex((item) => item.cabinet.id === id) + 1)
    const neighboursMm = after.reduce((sum, item) => sum + item.widthMm, 0)
    return measuredFromFarEnd || missingMm <= neighboursMm ? refusedFor(missingMm) : REFUSED
  }
  const moved = pushRight(
    items.map((item) => (item.cabinet.id === id ? { ...item, fromMm: targetEnd - widthMm } : item)),
    new Set([id]),
    meets
  )
  return (
    rowResult(scene, frame, rightwards ? moved : mirrored(moved, frame.lengthMm), placed) ?? REFUSED
  )
}

export function resizeRoom(scene: SceneDesign, room: RoomDesign): PlacementResult {
  const next = clampRoom(room)
  const fitted = fitIntoRoom(scene, next)
  if (fitted.ok) {
    return { ok: true, scene: fitted.scene, wallId: null, offer: null }
  }
  if (fitted.wallId === null) {
    return REFUSED
  }
  const along = fitted.wallId === 'back' || fitted.wallId === 'front' ? 'widthMm' : 'lengthMm'
  const wider = fitIntoRoom(scene, { ...next, [along]: next[along] + fitted.missingMm })
  return wider.ok ? refusedFor(fitted.missingMm) : REFUSED
}
