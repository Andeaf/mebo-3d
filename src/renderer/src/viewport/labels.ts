import { designStandsOnPlinth, designVerticalExtent } from '@core/catalog/registry'
import { cabinetFootprintSize, frontDirection, placedCabinetRect, placedVerticalInterval } from '@core/footprint'
import type { WallId } from '@core/room'
import type { PlacedCabinet, SceneDesign } from '@core/scene'
import { connectedRuns } from '@core/snap'
import type { Vec3 } from '@core/units'
import type { ViewMode } from '@state/store'

export interface Point {
  readonly x: number
  readonly y: number
}

export interface WidthLabel {
  readonly key: string
  readonly cabinetId: string
  readonly widthMm: number
  readonly anchorMm: Vec3
  readonly push: Point
  readonly offsetPx: number
}

export interface RowTotal {
  readonly key: string
  readonly totalMm: number
  readonly fromMm: Vec3
  readonly toMm: Vec3
  readonly above: boolean
}

export interface LabelBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

const LABEL_GAP_PX = 3
const MAX_PUSHES = 6

function hangs(placed: PlacedCabinet): boolean {
  return !designStandsOnPlinth(placed.design) && designVerticalExtent(placed.design).bottomMm > 0
}

function frontCentre(placed: PlacedCabinet, y: number): Vec3 {
  const rect = placedCabinetRect(placed)
  const front = frontDirection(placed.rotationDeg)
  return {
    x: placed.positionX + (front.x * (rect.maxX - rect.minX)) / 2,
    y,
    z: placed.positionZ + (front.z * (rect.maxZ - rect.minZ)) / 2
  }
}

export function widthLabels(
  scene: SceneDesign,
  visible: readonly PlacedCabinet[],
  view: ViewMode,
  selectedId: string | null
): readonly WidthLabel[] {
  const shown = view === '3d' ? visible.filter((placed) => placed.id === selectedId) : visible
  return shown.map((placed) => {
    const { bottomMm, topMm } = placedVerticalInterval(placed, scene.plinth.heightMm)
    const label = {
      key: placed.id,
      cabinetId: placed.id,
      widthMm: cabinetFootprintSize(placed.design).widthMm
    }
    if (view === 'top') {
      const front = frontDirection(placed.rotationDeg)
      return hangs(placed)
        ? {
            ...label,
            anchorMm: { x: placed.positionX, y: topMm, z: placed.positionZ },
            push: { x: front.x, y: front.z },
            offsetPx: 0
          }
        : { ...label, anchorMm: frontCentre(placed, 0), push: { x: front.x, y: front.z }, offsetPx: 24 }
    }
    if (view === 'front' && hangs(placed)) {
      return { ...label, anchorMm: frontCentre(placed, topMm), push: { x: 0, y: -1 }, offsetPx: 18 }
    }
    return {
      ...label,
      anchorMm: frontCentre(placed, view === 'front' ? 0 : bottomMm),
      push: { x: 0, y: 1 },
      offsetPx: 20
    }
  })
}

export function rowTotals(scene: SceneDesign, visible: readonly PlacedCabinet[]): readonly RowTotal[] {
  const byId = new Map(visible.map((placed) => [placed.id, placed]))
  return connectedRuns({ ...scene, cabinets: visible })
    .filter((run) => run.memberIds.length > 1)
    .map((run) => {
      const members = run.memberIds.flatMap((id) => byId.get(id) ?? [])
      const above = members.every(hangs)
      const y = above
        ? Math.max(...members.map((placed) => placedVerticalInterval(placed, scene.plinth.heightMm).topMm))
        : 0
      const { minX, maxX, minZ, maxZ } = run.runRect
      const middle = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 }
      return {
        key: run.memberIds[0],
        totalMm: Math.round(run.totalWidthMm),
        fromMm: run.axis === 'x' ? { x: minX, y, z: middle.z } : { x: middle.x, y, z: minZ },
        toMm: run.axis === 'x' ? { x: maxX, y, z: middle.z } : { x: middle.x, y, z: maxZ },
        above
      }
    })
}

export function visibleOnWall(
  scene: SceneDesign,
  wallId: WallId,
  wallOf: (scene: SceneDesign, placed: PlacedCabinet) => WallId | null
): readonly PlacedCabinet[] {
  return scene.cabinets.filter((placed) => wallOf(scene, placed) === wallId)
}

function overlaps(a: LabelBox, b: LabelBox): boolean {
  return (
    Math.abs(a.x - b.x) < (a.width + b.width) / 2 + LABEL_GAP_PX &&
    Math.abs(a.y - b.y) < (a.height + b.height) / 2 + LABEL_GAP_PX
  )
}

export function spreadLabels(
  labels: readonly { readonly box: LabelBox; readonly push: Point }[]
): readonly LabelBox[] {
  const order = labels.map((_, index) => index).sort((a, b) => labels[a].box.x - labels[b].box.x)
  const placed = new Map<number, LabelBox>()
  for (const index of order) {
    const { box, push } = labels[index]
    let next = box
    for (let step = 0; step < MAX_PUSHES; step += 1) {
      if (![...placed.values()].some((other) => overlaps(next, other))) {
        break
      }
      next = {
        ...next,
        x: next.x + push.x * (box.width + LABEL_GAP_PX),
        y: next.y + push.y * (box.height + LABEL_GAP_PX)
      }
    }
    placed.set(index, next)
  }
  return labels.map(({ box }, index) => placed.get(index) ?? box)
}
