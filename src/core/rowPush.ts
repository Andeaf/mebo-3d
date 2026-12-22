import {
  cabinetFootprintSize,
  intervalsOverlapMm,
  placedCabinetRect,
  placedVerticalInterval,
  OVERLAP_EPSILON_MM,
  type VerticalExtentMm
} from './footprint'
import { frameOfCabinet, isHanging, rectOnWall, shareHeight, type WallEnd, type WallFrame } from './rowFrame'
import { DEAD_CORNER_CLEARANCE_MM } from './geometry/cornerJoint'
import { cornerMm, type CornerRule, type Stretch } from './rowSpace'
import type { PlacedCabinet, SceneDesign } from './scene'
import { FLUSH_TOLERANCE_MM } from './snap'

export interface RowItem {
  readonly cabinet: PlacedCabinet
  readonly fromMm: number
  readonly widthMm: number
  readonly nearMm: number
  readonly minMm: number
  readonly maxMm: number
}

export type Meets = (a: RowItem, b: RowItem) => boolean

export const FIT_EPSILON_MM = 0.01

export function endOf(item: RowItem): number {
  return item.fromMm + item.widthMm
}

export function centreOf(span: { readonly fromMm: number; readonly toMm: number }): number {
  return (span.fromMm + span.toMm) / 2
}

export function meetsAt(plinthMm: number): Meets {
  const heights = new Map<PlacedCabinet, VerticalExtentMm>()
  const heightOf = (cabinet: PlacedCabinet): VerticalExtentMm => {
    const height = heights.get(cabinet) ?? placedVerticalInterval(cabinet, plinthMm)
    heights.set(cabinet, height)
    return height
  }
  return (a, b) => intervalsOverlapMm(heightOf(a.cabinet), heightOf(b.cabinet))
}

export function rowMembers(scene: SceneDesign, frame: WallFrame, hanging: boolean): readonly PlacedCabinet[] {
  return scene.cabinets.filter(
    (cabinet) =>
      (!hanging || isHanging(cabinet)) && frameOfCabinet(scene.room, cabinet)?.wall.id === frame.wall.id
  )
}

export function barriersFor(
  scene: SceneDesign,
  frame: WallFrame,
  cabinet: PlacedCabinet,
  movable: ReadonlySet<string>
): readonly Stretch[] {
  const { depthMm } = cabinetFootprintSize(cabinet.design)
  return scene.cabinets
    .filter(
      (other) =>
        other.id !== cabinet.id &&
        !movable.has(other.id) &&
        shareHeight(other, cabinet, scene.plinth.heightMm)
    )
    .map((other) => rectOnWall(frame, placedCabinetRect(other)))
    .filter(
      (rect) => Math.min(rect.farMm, depthMm) - Math.max(rect.nearMm, 0) > OVERLAP_EPSILON_MM
    )
}

export function ruleAt(
  scene: SceneDesign,
  frame: WallFrame,
  end: WallEnd,
  members: readonly PlacedCabinet[]
): CornerRule {
  const respects = (rule: CornerRule): boolean =>
    members.every((member) => {
      const rect = rectOnWall(frame, placedCabinetRect(member))
      const room = end === 'start' ? rect.fromMm : frame.lengthMm - rect.toMm
      return room >= cornerMm(scene, frame, end, member, rule) - FLUSH_TOLERANCE_MM
    })
  return respects('full') ? 'full' : respects('dead') ? 'dead' : 'none'
}

export function rowItems(
  scene: SceneDesign,
  frame: WallFrame,
  members: readonly PlacedCabinet[],
  clearanceMm = DEAD_CORNER_CLEARANCE_MM
): readonly RowItem[] {
  const movable = new Set(members.map((member) => member.id))
  const rules = [true, false].map((hanging) => {
    const level = members.filter((member) => isHanging(member) === hanging)
    return { start: ruleAt(scene, frame, 'start', level), end: ruleAt(scene, frame, 'end', level) }
  })
  return members
    .map((cabinet) => {
      const rect = rectOnWall(frame, placedCabinetRect(cabinet))
      const rule = rules[isHanging(cabinet) ? 0 : 1]
      let minMm = cornerMm(scene, frame, 'start', cabinet, rule.start, clearanceMm)
      let maxMm = frame.lengthMm - cornerMm(scene, frame, 'end', cabinet, rule.end, clearanceMm)
      for (const barrier of barriersFor(scene, frame, cabinet, movable)) {
        if (centreOf(barrier) < centreOf(rect)) {
          minMm = Math.max(minMm, barrier.toMm)
        } else {
          maxMm = Math.min(maxMm, barrier.fromMm)
        }
      }
      const slack = FLUSH_TOLERANCE_MM
      return {
        cabinet,
        fromMm: rect.fromMm,
        widthMm: rect.toMm - rect.fromMm,
        nearMm: rect.nearMm,
        minMm: Math.abs(minMm - rect.fromMm) <= slack ? Math.min(minMm, rect.fromMm) : minMm,
        maxMm: Math.abs(maxMm - rect.toMm) <= slack ? Math.max(maxMm, rect.toMm) : maxMm
      }
    })
    .sort((a, b) => a.fromMm + endOf(a) - b.fromMm - endOf(b))
}

export function mirrored(items: readonly RowItem[], lengthMm: number): readonly RowItem[] {
  return items
    .map((item) => ({
      ...item,
      fromMm: lengthMm - endOf(item),
      minMm: lengthMm - item.maxMm,
      maxMm: lengthMm - item.minMm
    }))
    .reverse()
}

export function latestEnd(items: readonly RowItem[], id: string, meets: Meets): number {
  const latest = new Map<string, number>()
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]
    let end = item.maxMm
    for (let after = index + 1; after < items.length; after += 1) {
      const next = items[after]
      if (meets(item, next)) {
        end = Math.min(end, (latest.get(next.cabinet.id) ?? next.maxMm) - next.widthMm)
      }
    }
    if (item.cabinet.id === id) {
      return end
    }
    latest.set(item.cabinet.id, end)
  }
  return -Infinity
}

export function pushRight(
  items: readonly RowItem[],
  pushing: ReadonlySet<string>,
  meets: Meets
): readonly RowItem[] {
  const moved = new Set(pushing)
  const result: RowItem[] = []
  for (const item of items) {
    let fromMm = item.fromMm
    if (!pushing.has(item.cabinet.id)) {
      for (const before of result) {
        if (moved.has(before.cabinet.id) && meets(before, item)) {
          fromMm = Math.max(fromMm, endOf(before))
        }
      }
      if (fromMm > item.fromMm) {
        moved.add(item.cabinet.id)
      }
    }
    result.push(fromMm === item.fromMm ? item : { ...item, fromMm })
  }
  return result
}

export function pushLeft(
  items: readonly RowItem[],
  pushing: ReadonlySet<string>,
  meets: Meets
): readonly RowItem[] {
  return mirrored(pushRight(mirrored(items, 0), pushing, meets), 0)
}

export function withinBounds(items: readonly RowItem[]): boolean {
  return items.every(
    (item) => item.fromMm >= item.minMm - FIT_EPSILON_MM && endOf(item) <= item.maxMm + FIT_EPSILON_MM
  )
}

export function touchingAfter(
  items: readonly RowItem[],
  id: string,
  meets: Meets,
  upToCentre = Infinity
): ReadonlySet<string> {
  const start = items.findIndex((item) => item.cabinet.id === id)
  const chain: RowItem[] = start === -1 ? [] : [items[start]]
  const ids = new Set<string>()
  for (const item of items.slice(start + 1)) {
    if (
      isHanging(item.cabinet) === isHanging(chain[0].cabinet) &&
      item.fromMm + item.widthMm / 2 < upToCentre &&
      chain.some(
        (member) => meets(member, item) && Math.abs(item.fromMm - endOf(member)) <= FLUSH_TOLERANCE_MM
      )
    ) {
      chain.push(item)
      ids.add(item.cabinet.id)
    }
  }
  return ids
}
