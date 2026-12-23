import type { ApplianceVisual } from '../catalog/parts'
import { alongFront, quoteGroups, type CabinetGroup, type QuoteGroup } from '../customerQuote/order'
import { designFootprintSize, designMountingHeightMm, designStandsOnPlinth, generateCabinet } from '../design'
import {
  carcassBottomMm,
  frontFaceCoordinate,
  intervalsOverlapMm,
  placedVerticalInterval,
  OVERLAP_EPSILON_MM,
  type FloorRect
} from '../footprint'
import { describeFronts, FRONT_ROLES } from '../geometry/fronts'
import type { PanelRole } from '../panel'
import { computePlinths } from '../plinthLayout'
import { effectiveFrontMaterialId, type PlacedCabinet, type RotationDegrees, type SceneDesign } from '../scene'
import type { Box3 } from '../units'
import { WORKTOP_FALLBACK_THICKNESS_MM } from '../worktop'
import { computeWorktops } from '../worktopLayout'

export interface Rect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export type PartKind = 'cabinet' | 'board' | 'front' | 'appliance' | 'handle' | 'worktop' | 'plinth'

export interface DrawnPart {
  readonly kind: PartKind
  readonly rect: Rect
  readonly hinge: 'left' | 'right' | null
}

export interface NumberMark {
  readonly number: number
  readonly x: number
  readonly y: number
  readonly radius: number
}

export interface SizeMark {
  readonly mm: number
  readonly from: number
  readonly to: number
  readonly line: number
  readonly edge: number
  readonly text: Rect
}

export interface FrontView {
  readonly group: QuoteGroup
  readonly width: number
  readonly height: number
  readonly floor: number
  readonly parts: readonly DrawnPart[]
  readonly numbers: readonly NumberMark[]
  readonly widths: readonly SizeMark[]
  readonly totalWidth: SizeMark | null
  readonly totalHeight: SizeMark
  readonly onPlinth: boolean
}

export interface Paper {
  readonly maxWidth: number
  readonly maxHeight: number
}

interface Span {
  readonly from: number
  readonly to: number
}

interface SpaceRect {
  readonly left: number
  readonly right: number
  readonly bottom: number
  readonly top: number
}

interface SpacePart extends SpaceRect {
  readonly kind: PartKind
  readonly hinge: DrawnPart['hinge']
}

interface DrawnCabinet {
  readonly placed: PlacedCabinet
  readonly area: SpaceRect
  readonly hangs: boolean
  readonly parts: readonly SpacePart[]
}

export const SIZE_FONT = 2.3
export const NUMBER_FONT = 2.6
const DIGIT_WIDTH = 0.58
const TEXT_GAP = 0.6
const TEXT_ROW = 3
const LINE_GAP = 3
const TOTAL_GAP = 1.5
const HEIGHT_COLUMN = 8
const SIDE = 3
const LARGEST_SCALE = 0.05
const SAME_PLANE_MM = 100
const GAP_BETWEEN_FRONTS_MM = 4
const SAMPLES = 9
const MAX_SHIFTS = 12
const NOT_DRAWN: readonly PanelRole[] = [
  'back',
  'drawer-box-side',
  'drawer-box-front',
  'drawer-box-back',
  'drawer-box-bottom'
]

const frontZ = ({ center, size }: Box3): number => center.z + size.z / 2

function holds(box: Box3, x: number, y: number): boolean {
  return (
    Math.abs(x - box.center.x) <= box.size.x / 2 + GAP_BETWEEN_FRONTS_MM &&
    Math.abs(y - box.center.y) <= box.size.y / 2 + GAP_BETWEEN_FRONTS_MM
  )
}

function isVisible(box: Box3, fronts: readonly Box3[]): boolean {
  const before = fronts.filter((front) => frontZ(front) > frontZ(box))
  const at = (centre: number, size: number, index: number): number =>
    centre + size * ((index + 0.5) / SAMPLES - 0.5)
  return Array.from({ length: SAMPLES * SAMPLES }, (_, index) => index).some((index) => {
    const x = at(box.center.x, box.size.x, index % SAMPLES)
    const y = at(box.center.y, box.size.y, Math.floor(index / SAMPLES))
    return !before.some((front) => holds(front, x, y))
  })
}

function drawnCabinet(scene: SceneDesign, placed: PlacedCabinet): DrawnCabinet {
  const build = generateCabinet(placed.design, effectiveFrontMaterialId(scene, placed))
  const { widthMm } = designFootprintSize(placed.design)
  const { topMm } = placedVerticalInterval(placed, scene.plinth.heightMm)
  const left = alongFront(placed) - widthMm / 2
  const bottom = carcassBottomMm(placed, scene.plinth.heightMm)
  const area: SpaceRect = { left, right: left + widthMm, bottom, top: topMm }
  const inSpace = ({ center, size }: Box3): SpaceRect => ({
    left: left + center.x - size.x / 2,
    right: left + center.x + size.x / 2,
    bottom: bottom + center.y - size.y / 2,
    top: bottom + center.y + size.y / 2
  })
  const visuals = new Map(describeFronts(build).map((front) => [front.panelId, front]))
  const panels = build.panels.filter(({ role }) => !NOT_DRAWN.includes(role))
  const fronts = panels.filter(({ role }) => FRONT_ROLES.includes(role)).map(({ box }) => box)
  const appliances = (build.appliances ?? []).filter((appliance: ApplianceVisual) => appliance.on === 'carcass')
  const boards = [
    ...panels.map(({ id, role, box }) => {
      const visual = visuals.get(id)
      const motion = visual?.motion
      return {
        kind: FRONT_ROLES.includes(role) ? ('front' as const) : ('board' as const),
        box,
        hinge: motion === 'hinge-left' ? ('left' as const) : motion === 'hinge-right' ? ('right' as const) : null,
        handle: visual?.handle ?? null
      }
    }),
    ...(build.rails ?? []).map((box) => ({ kind: 'board' as const, box, hinge: null, handle: null })),
    ...appliances.map(({ box }) => ({ kind: 'appliance' as const, box, hinge: null, handle: null }))
  ]
    .filter(({ box }) => isVisible(box, fronts))
    .sort((a, b) => frontZ(a.box) - frontZ(b.box))
  return {
    placed,
    area,
    hangs: (designMountingHeightMm(placed.design) ?? 0) > 0,
    parts: [
      { kind: 'cabinet', hinge: null, ...area },
      ...boards.flatMap(({ kind, box, hinge, handle }): SpacePart[] => [
        { kind, hinge, ...inSpace(box) },
        ...(handle === null ? [] : [{ kind: 'handle' as const, hinge: null, ...inSpace(handle) }])
      ])
    ]
  }
}

function hidesOther(scene: SceneDesign, a: PlacedCabinet, b: PlacedCabinet): boolean {
  const half = (placed: PlacedCabinet): number => designFootprintSize(placed.design).widthMm / 2
  return (
    half(a) + half(b) - Math.abs(alongFront(a) - alongFront(b)) > OVERLAP_EPSILON_MM &&
    intervalsOverlapMm(
      placedVerticalInterval(a, scene.plinth.heightMm),
      placedVerticalInterval(b, scene.plinth.heightMm)
    )
  )
}

function onePlaneEach(scene: SceneDesign, { group, cabinets }: CabinetGroup): readonly CabinetGroup[] {
  if (group.type === 'wall') {
    return [{ group, cabinets }]
  }
  const planes: PlacedCabinet[][] = []
  for (const placed of cabinets) {
    const plane = planes.find(
      (others) =>
        Math.abs(frontFaceCoordinate(others[0]) - frontFaceCoordinate(placed)) <= SAME_PLANE_MM &&
        !others.some((other) => hidesOther(scene, other, placed))
    )
    if (plane === undefined) {
      planes.push([placed])
    } else {
      plane.push(placed)
    }
  }
  return planes.map((members) => ({ group, cabinets: members }))
}

function spanOf(rect: FloorRect, rotationDeg: RotationDegrees): Span {
  const a = alongFront({ rotationDeg, positionX: rect.minX, positionZ: rect.minZ })
  const b = alongFront({ rotationDeg, positionX: rect.maxX, positionZ: rect.maxZ })
  return { from: Math.min(a, b), to: Math.max(a, b) }
}

function rowParts(scene: SceneDesign, cabinets: readonly PlacedCabinet[]): readonly SpacePart[] {
  const { rotationDeg } = cabinets[0]
  const axis = rotationDeg === 0 || rotationDeg === 180 ? 'x' : 'z'
  const ids = new Set(cabinets.map(({ id }) => id))
  const isOwn = (strip: { readonly axis: 'x' | 'z'; readonly memberIds: readonly string[] }): boolean =>
    strip.axis === axis && strip.memberIds.some((id) => ids.has(id))
  const part = (kind: PartKind, rect: FloorRect, bottom: number, top: number): SpacePart => {
    const { from, to } = spanOf(rect, rotationDeg)
    return { kind, hinge: null, left: from, right: to, bottom, top }
  }
  return [
    ...computePlinths(scene)
      .filter(isOwn)
      .map(({ rect, heightMm }) => part('plinth', rect, 0, heightMm)),
    ...computeWorktops(scene, WORKTOP_FALLBACK_THICKNESS_MM)
      .filter(isOwn)
      .map(({ rect, bottomMm, topMm }) => part('worktop', rect, bottomMm, topMm))
  ]
}

const textWidth = (mm: number): number => String(Math.round(mm)).length * DIGIT_WIDTH * SIZE_FONT

interface RowedLabel {
  readonly mm: number
  readonly from: number
  readonly to: number
  readonly row: number
}

function inRows(labels: readonly (Span & { readonly mm: number })[]): readonly RowedLabel[] {
  const rows: Span[][] = []
  return labels.map((label) => {
    const middle = (label.from + label.to) / 2
    const half = (textWidth(label.mm) + TEXT_GAP) / 2
    const own: Span = { from: middle - half, to: middle + half }
    const free = rows.findIndex((row) => row.every((other) => own.from >= other.to || own.to <= other.from))
    const row = free === -1 ? rows.length : free
    rows[row] = [...(rows[row] ?? []), own]
    return { ...label, row }
  })
}

function sizeMark({ mm, from, to, row }: RowedLabel, line: number, edge: number, away: 1 | -1): SizeMark {
  const width = textWidth(mm)
  const top = away === 1 ? line + 0.4 + row * TEXT_ROW : line - 0.4 - (row + 1) * TEXT_ROW
  return { mm, from, to, line, edge, text: { x: (from + to - width) / 2, y: top, width, height: TEXT_ROW } }
}

function touches(a: NumberMark, b: NumberMark): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) < a.radius + b.radius
}

function numberMarks(spots: readonly { readonly number: number; readonly rect: Rect }[]): readonly NumberMark[] {
  const placed: NumberMark[] = []
  for (const { number, rect } of spots) {
    const radius = 1.2 + 0.5 * String(number).length
    const middle = { number, radius, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    const candidates = Array.from({ length: MAX_SHIFTS * 2 + 1 }, (_, index) => ({
      ...middle,
      y: middle.y + (index % 2 === 0 ? 1 : -1) * Math.ceil(index / 2) * radius * 2.1
    }))
    const free = candidates.filter((mark) => !placed.some((other) => touches(mark, other)))
    const inside = free.find(({ y }) => y - radius >= rect.y && y + radius <= rect.y + rect.height)
    placed.push(inside ?? free[0] ?? middle)
  }
  return placed
}

interface Measured extends CabinetGroup {
  readonly drawn: readonly DrawnCabinet[]
  readonly rows: readonly SpacePart[]
  readonly left: number
  readonly right: number
  readonly top: number
}

function measure(scene: SceneDesign, { group, cabinets }: CabinetGroup): Measured {
  const drawn = cabinets.map((placed) => drawnCabinet(scene, placed))
  const rows = rowParts(scene, cabinets)
  const all = [...drawn.map(({ area }) => area), ...rows]
  return {
    group,
    cabinets,
    drawn,
    rows,
    left: Math.min(...all.map((part) => part.left)),
    right: Math.max(...all.map((part) => part.right)),
    top: Math.max(...all.map((part) => part.top))
  }
}

function fittingScale({ drawn, left, right, top }: Measured, { maxWidth, maxHeight }: Paper): number {
  const above = drawn.some(({ hangs }) => hangs) ? LINE_GAP + TEXT_ROW + 1 : 1
  const below = LINE_GAP + TOTAL_GAP + 2 * TEXT_ROW + 1
  return Math.min(
    LARGEST_SCALE,
    (maxWidth - HEIGHT_COLUMN - SIDE) / (right - left),
    (maxHeight - above - below) / top
  )
}

function layOut(
  scene: SceneDesign,
  { group, cabinets, drawn, rows, left, right, top }: Measured,
  numberOfLine: ReadonlyMap<string, number>,
  scale: number
): FrontView {
  const areas = drawn.map(({ area }) => area)
  const own: SpaceRect = {
    left: Math.min(...areas.map(({ left }) => left)),
    right: Math.max(...areas.map(({ right }) => right)),
    bottom: 0,
    top: Math.max(...areas.map(({ top }) => top))
  }
  const across = (mm: number): number => HEIGHT_COLUMN + (mm - left) * scale
  const labelsOf = (hangs: boolean): readonly RowedLabel[] =>
    inRows(
      drawn
        .filter((cabinet) => cabinet.hangs === hangs)
        .map(({ area }) => ({ mm: area.right - area.left, from: across(area.left), to: across(area.right) }))
        .sort((a, b) => a.from - b.from)
    )
  const depthOf = (labels: readonly RowedLabel[]): number =>
    labels.length === 0 ? 0 : LINE_GAP + (Math.max(...labels.map(({ row }) => row)) + 1) * TEXT_ROW
  const upper = labelsOf(true)
  const lower = labelsOf(false)
  const topLine = depthOf(upper) + 1
  const down = (mm: number): number => topLine + (top - mm) * scale
  const floor = down(0)
  const totalLine = floor + depthOf(lower) + TOTAL_GAP
  const onPaper = (part: SpaceRect): Rect => ({
    x: across(part.left),
    y: down(part.top),
    width: (part.right - part.left) * scale,
    height: (part.top - part.bottom) * scale
  })
  const drawnPart = (part: SpacePart): DrawnPart => ({ kind: part.kind, hinge: part.hinge, rect: onPaper(part) })
  const heightWidth = textWidth(own.top)
  const heightLine = HEIGHT_COLUMN - LINE_GAP
  return {
    group,
    width: across(right) + SIDE,
    height: drawn.length === 1 && lower.length > 0 ? totalLine : totalLine + TEXT_ROW + 1,
    floor,
    parts: [...rows, ...drawn.flatMap(({ parts }) => parts)].map(drawnPart),
    numbers: numberMarks(
      drawn.flatMap(({ placed, area }) => {
        const number = numberOfLine.get(placed.id)
        return number === undefined ? [] : [{ number, rect: onPaper(area) }]
      })
    ),
    widths: [
      ...upper.map((label) => sizeMark(label, topLine - 1 - LINE_GAP + 1.5, topLine, -1)),
      ...lower.map((label) => sizeMark(label, floor + LINE_GAP - 1.5, floor, 1))
    ],
    totalWidth:
      drawn.length === 1
        ? null
        : sizeMark(
            { mm: own.right - own.left, from: across(own.left), to: across(own.right), row: 0 },
            totalLine,
            totalLine,
            1
          ),
    totalHeight: {
      mm: own.top,
      from: down(own.top),
      to: floor,
      line: heightLine,
      edge: across(own.left),
      text: {
        x: heightLine - 0.4 - TEXT_ROW,
        y: (down(own.top) + floor - heightWidth) / 2,
        width: TEXT_ROW,
        height: heightWidth
      }
    },
    onPlinth: scene.plinth.heightMm > 0 && cabinets.some(({ design }) => designStandsOnPlinth(design))
  }
}

export function frontViews(
  scene: SceneDesign,
  lines: readonly { readonly key: string }[],
  paperFor: (views: number) => Paper
): readonly FrontView[] {
  const numberOfLine = new Map(lines.map(({ key }, index) => [key, index + 1]))
  const groups = quoteGroups(scene).flatMap((group) => onePlaneEach(scene, group))
  const measured = groups.map((group) => measure(scene, group))
  const paper = paperFor(groups.length)
  const scale = Math.min(...measured.map((view) => fittingScale(view, paper)))
  return measured.map((view) => layOut(scene, view, numberOfLine, scale))
}
