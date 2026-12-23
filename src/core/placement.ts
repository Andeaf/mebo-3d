import type { CabinetDesign } from './cabinet'
import {
  clampDesign,
  designMustHangOnWall,
  designWidthLimits,
  designWithWidthMm,
  designWorktopEligible,
  sameDesign,
  validateDesign
} from './design'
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
  type WallEnd,
  type WallFrame,
  type WallRect
} from './rowFrame'
import {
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
import { DEAD_CORNER_CLEARANCE_MM } from './geometry/cornerJoint'
import { fitIntoRoom } from './rowRoom'
import {
  cornerIsTight,
  cornerMm,
  freeStretches,
  inFrontOfEachOther,
  stretchLength,
  wallBeside,
  type Stretch
} from './rowSpace'
import { findPlacedCabinet, type PlacedCabinet, type SceneDesign } from './scene'
import { tryPlaceWithoutOverlap, FLUSH_TOLERANCE_MM } from './snap'
import { hangNearest, hangOnNextWall, slideAlongWall } from './wallHang'

export interface RowOffer {
  readonly wallId: WallId
  readonly fromMm: number
  readonly widthMm: number
}

export type RefusalReason = 'space' | 'front-zone' | 'corner' | 'no-wall'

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
  readonly pieceId: string | null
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

function refusedAtCorner(frame: WallFrame, end: WallEnd, missingMm: number): Refusal {
  return { ...refusedFor(missingMm), reason: 'corner', wallId: wallBeside(frame.wall.id, end) }
}

function placedIn(scene: SceneDesign, id: string): Placed {
  const cabinet = findPlacedCabinet(scene, id)
  return { ok: true, scene, wallId: cabinet === undefined ? null : wallOf(scene, cabinet), offer: null }
}

export function placeFree(scene: SceneDesign, updated: PlacedCabinet): SceneDesign | null {
  if (!designMustHangOnWall(updated.design)) {
    return tryPlaceWithoutOverlap(scene, updated)
  }
  const current = findPlacedCabinet(scene, updated.id)
  return current === undefined || current.rotationDeg === updated.rotationDeg
    ? hangNearest(scene, updated)
    : hangOnNextWall(scene, current, updated)
}

export function nudgeCabinet(
  scene: SceneDesign,
  placed: PlacedCabinet,
  deltaX: number,
  deltaZ: number
): SceneDesign | null {
  const target = {
    ...placed,
    positionX: placed.positionX + deltaX,
    positionZ: placed.positionZ + deltaZ
  }
  const frame = designMustHangOnWall(placed.design) ? frameOfCabinet(scene.room, placed) : null
  return frame === null ? placeFree(scene, target) : slideAlongWall(scene, frame, placed, target)
}

function designAtWidth(design: CabinetDesign, widthMm: number): CabinetDesign | null {
  const next = clampDesign(designWithWidthMm(design, widthMm))
  return validateDesign(next).length === 0 ? next : null
}

interface UnitsBelow {
  readonly cabinet: PlacedCabinet
  readonly wallId: WallId
  readonly firstId: string
  readonly lastId: string
}

function alignedOverUnits(scene: SceneDesign): readonly UnitsBelow[] {
  return WALLS_WITH_UNITS.flatMap((wallId) => {
    const frame = wallFrame(scene.room, wallId)
    const members = rowMembers(scene, frame, false)
    const rectOf = (cabinet: PlacedCabinet): WallRect => rectOnWall(frame, placedCabinetRect(cabinet))
    const units = members
      .filter((cabinet) => designWorktopEligible(cabinet.design))
      .map((cabinet) => ({ id: cabinet.id, ...rectOf(cabinet) }))
    return members.filter(isHanging).flatMap((cabinet) => {
      const rect = rectOf(cabinet)
      const first = units.find((unit) => Math.abs(unit.fromMm - rect.fromMm) <= FLUSH_TOLERANCE_MM)
      const last = units.find((unit) => Math.abs(unit.toMm - rect.toMm) <= FLUSH_TOLERANCE_MM)
      return first === undefined || last === undefined
        ? []
        : [{ cabinet, wallId, firstId: first.id, lastId: last.id }]
    })
  })
}

interface Misaligned {
  readonly cabinet: PlacedCabinet
  readonly fromMm: number
  readonly widthMm: number
}

function misalignedIn(next: SceneDesign, wallId: WallId, above: UnitsBelow): Misaligned | null {
  const frame = wallFrame(next.room, wallId)
  const onSameWall = (id: string): PlacedCabinet | null => {
    const cabinet = findPlacedCabinet(next, id)
    return cabinet !== undefined && wallOf(next, cabinet) === wallId ? cabinet : null
  }
  const cabinet = onSameWall(above.cabinet.id)
  const first = onSameWall(above.firstId)
  const last = onSameWall(above.lastId)
  if (
    cabinet === null ||
    first === null ||
    last === null ||
    !sameDesign(cabinet.design, above.cabinet.design)
  ) {
    return null
  }
  const own = rectOnWall(frame, placedCabinetRect(cabinet))
  const { fromMm } = rectOnWall(frame, placedCabinetRect(first))
  const { toMm } = rectOnWall(frame, placedCabinetRect(last))
  const aligned =
    Math.abs(own.fromMm - fromMm) <= FLUSH_TOLERANCE_MM && Math.abs(own.toMm - toMm) <= FLUSH_TOLERANCE_MM
  return aligned || toMm <= fromMm ? null : { cabinet, fromMm, widthMm: toMm - fromMm }
}

function linedUpRow(
  scene: SceneDesign,
  frame: WallFrame,
  wanted: readonly Misaligned[]
): readonly PlacedCabinet[] | null {
  const targets = new Map(wanted.map((item) => [item.cabinet.id, item]))
  const items: RowItem[] = []
  for (const item of rowItems(scene, frame, rowMembers(scene, frame, true))) {
    const target = targets.get(item.cabinet.id)
    if (target === undefined) {
      continue
    }
    const { fromMm, widthMm } = target
    const design =
      Math.abs(widthMm - item.widthMm) <= FIT_EPSILON_MM
        ? item.cabinet.design
        : designWidthLimits(item.cabinet.design) === null
          ? null
          : designAtWidth(item.cabinet.design, widthMm)
    const cabinet = design === null ? null : { ...item.cabinet, design }
    if (cabinet === null || Math.abs(widthOf(cabinet) - widthMm) > FIT_EPSILON_MM) {
      return null
    }
    items.push({ ...item, cabinet, fromMm, widthMm })
  }
  return withinBounds(items)
    ? items.map((item) => standOnWall(frame, item.cabinet, item.fromMm, item.nearMm))
    : null
}

export function lineUpAfter(base: SceneDesign, next: SceneDesign): LineUp | null {
  const aligned = alignedOverUnits(base)
  const changed = new Map<string, PlacedCabinet>()
  let count = 0
  let possible = true
  for (const wallId of WALLS_WITH_UNITS) {
    const wanted = aligned
      .filter((above) => above.wallId === wallId)
      .map((above) => misalignedIn(next, wallId, above))
      .filter((item) => item !== null)
    if (wanted.length === 0) {
      continue
    }
    count += wanted.length
    const row = linedUpRow(next, wallFrame(next.room, wallId), wanted)
    possible = possible && row !== null
    row?.forEach((cabinet) => changed.set(cabinet.id, cabinet))
  }
  return count === 0 ? null : { count, base, scene: possible ? withCabinets(next, changed) : null }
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
  const order: readonly WallId[] = designMustHangOnWall(candidate.design)
    ? ['back', ...sides, 'front']
    : ['back', ...sides]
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
    if (designMustHangOnWall(candidate.design)) {
      return null
    }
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
          : designAtWidth(candidate.design, unit.toMm - unit.fromMm)
      if (design === null) {
        continue
      }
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
    const possible = widthMm >= limits.min && widthMm <= limits.max && widthMm < widthOf(candidate)
    return possible && designAtWidth(candidate.design, widthMm) !== null ? widthMm : null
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

interface CornerShortage {
  readonly end: WallEnd
  readonly missingMm: number
}

function shortAtCorner(
  scene: SceneDesign,
  candidate: PlacedCabinet,
  frame: WallFrame
): CornerShortage | null {
  const widthMm = widthOf(candidate)
  const free = freeStretches(scene, frame, candidate)
  const cornerAt = (end: WallEnd): number => cornerMm(scene, frame, end, candidate, 'dead', 0)
  let best: CornerShortage | null = null
  for (const loose of freeStretches(scene, frame, candidate, {
    frontZones: true,
    ownRow: true,
    clearanceMm: 0
  })) {
    if (stretchLength(loose) < widthMm - FIT_EPSILON_MM) {
      continue
    }
    for (const kept of free) {
      const before = kept.fromMm - loose.fromMm
      const after = loose.toMm - kept.toMm
      const heldAt = (keptMm: number, end: WallEnd, edgeMm: number): boolean =>
        keptMm <= FIT_EPSILON_MM ||
        (keptMm <= DEAD_CORNER_CLEARANCE_MM + FIT_EPSILON_MM &&
          Math.abs(edgeMm - cornerAt(end)) <= FIT_EPSILON_MM)
      if (
        before < -FIT_EPSILON_MM ||
        after < -FIT_EPSILON_MM ||
        !heldAt(before, 'start', loose.fromMm) ||
        !heldAt(after, 'end', frame.lengthMm - loose.toMm)
      ) {
        continue
      }
      const missingMm = widthMm - stretchLength(kept)
      if (best === null || missingMm < best.missingMm) {
        best = { end: after > FIT_EPSILON_MM ? 'end' : 'start', missingMm }
      }
    }
  }
  return best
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
  let corner: Refusal | null = null
  for (const frame of frames) {
    const short = shortAtCorner(scene, candidate, frame)
    if (short !== null && short.missingMm <= missingMm) {
      missingMm = short.missingMm
      corner = refusedAtCorner(frame, short.end, short.missingMm)
    }
  }
  if (corner !== null) {
    return corner
  }
  if (missingMm !== Infinity) {
    return refusedFor(missingMm)
  }
  return designMustHangOnWall(candidate.design) ? { ...REFUSED, reason: 'no-wall' } : REFUSED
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

export function placeOnAnotherWall(scene: SceneDesign, updated: PlacedCabinet): Placed | null {
  const current = findPlacedCabinet(scene, updated.id)
  const own = current === undefined ? null : wallOf(scene, current)
  if (own === null) {
    return null
  }
  const without = {
    ...scene,
    cabinets: scene.cabinets.filter((cabinet) => cabinet.id !== updated.id)
  }
  for (const wallId of new Set([...wallsToTry(without, updated, null), 'front' as const])) {
    const next =
      wallId === own ? null : firstFree(without, wallFrame(scene.room, wallId), updated)
    if (next !== null) {
      return {
        ok: true,
        scene: {
          ...scene,
          cabinets: scene.cabinets.map((cabinet) => (cabinet.id === updated.id ? next : cabinet))
        },
        wallId,
        offer: null
      }
    }
  }
  return null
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
  meets: Meets
): readonly (readonly RowItem[])[] {
  const own = items.find((item) => item.cabinet.id === id)
  if (own === undefined) {
    return []
  }
  const freedMm = own.widthMm - widthMm
  const right = touchingAfter(items, id, meets)
  const inPlace = items.map((item) => (item.cabinet.id === id ? { ...item, widthMm } : item))
  const closedUp = inPlace.map((item) =>
    right.has(item.cabinet.id) ? { ...item, fromMm: item.fromMm - freedMm } : item
  )
  return [pushLeft(closedUp, right, meets), inPlace]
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
  const members = rowMembers(asBefore, frame, isHanging(updated))
  const items = rowItems(asBefore, frame, members)
  if (!withinBounds(items)) {
    return REFUSED
  }

  if (extraMm <= 0) {
    const options =
      extraMm === 0 ? [items] : narrowed(items, id, widthMm, meets)
    for (const option of options) {
      const result = rowResult(scene, frame, option, updated)
      if (result !== null) {
        return result
      }
    }
    return REFUSED
  }

  const freeRightIn = (row: readonly RowItem[]): number =>
    Math.max(0, latestEnd(row, id, meets) - oldRect.toMm)
  const freeLeftIn = (row: readonly RowItem[]): number =>
    Math.max(0, latestEnd(mirrored(row, frame.lengthMm), id, meets) - (frame.lengthMm - oldRect.fromMm))
  const freeRight = freeRightIn(items)
  const freeLeft = freeLeftIn(items)
  const widened = (row: readonly RowItem[], byMm: number): readonly RowItem[] =>
    pushRight(
      row.map((item) =>
        item.cabinet.id === id ? { ...item, widthMm: item.widthMm + byMm } : item
      ),
      new Set([id]),
      meets
    )
  const missingMm = extraMm - freeRight - freeLeft
  if (missingMm <= FIT_EPSILON_MM) {
    const toRight = extraMm <= freeRight + FIT_EPSILON_MM ? extraMm : freeRight
    const pushedRight = widened(items, toRight)
    const pushed =
      toRight === extraMm
        ? pushedRight
        : mirrored(widened(mirrored(pushedRight, frame.lengthMm), extraMm - toRight), frame.lengthMm)
    return rowResult(scene, frame, pushed, updated) ?? REFUSED
  }
  const loose = rowItems(asBefore, frame, members, 0)
  const looseRight = freeRightIn(loose)
  if (extraMm <= looseRight + freeLeftIn(loose) + FIT_EPSILON_MM) {
    return refusedAtCorner(frame, looseRight > freeRight + FIT_EPSILON_MM ? 'end' : 'start', missingMm)
  }
  return refusedFor(missingMm)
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
  const members = rowMembers(scene, frame, isHanging(placed))
  const row = rowItems(scene, frame, members)
  const rect = rectOnWall(frame, placedCabinetRect(placed))
  const widthMm = widthOf(placed)
  const fromMm = side === 'left' ? mm : frame.lengthMm - mm - widthMm
  const rightwards = fromMm >= rect.fromMm
  const inOrder = (items: readonly RowItem[]): readonly RowItem[] =>
    rightwards ? items : mirrored(items, frame.lengthMm)
  const items = inOrder(row)
  const targetEnd = rightwards ? fromMm + widthMm : frame.lengthMm - fromMm
  const missingMm = targetEnd - latestEnd(items, id, meets)
  if (missingMm > FIT_EPSILON_MM) {
    const loose = inOrder(rowItems(scene, frame, members, 0))
    if (targetEnd <= latestEnd(loose, id, meets) + FIT_EPSILON_MM) {
      return refusedAtCorner(frame, rightwards ? 'end' : 'start', missingMm)
    }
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
