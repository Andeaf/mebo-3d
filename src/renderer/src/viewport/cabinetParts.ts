import type { ApplianceVisual, CabinetBuild } from '@core/catalog/parts'
import { drawerNumberOfPart } from '@core/catalog/drawer'
import { describeFronts, type FrontMotion } from '@core/geometry/fronts'
import { findMaterial, type PriceDatabase } from '@core/materials'
import type { Panel } from '@core/panel'
import type { Box3, Size3, Vec3 } from '@core/units'
import { FALLBACK_PANEL_COLOR } from './materialColor'

export interface Finish {
  readonly color: string
  readonly wood: boolean
  readonly metalness: number
  readonly roughness: number
}

export type PartMotion =
  | { readonly kind: 'turn'; readonly pivotX: number; readonly pivotZ: number; readonly angleRad: number }
  | { readonly kind: 'slide'; readonly distanceMm: number }

export interface Part {
  readonly box: Box3
  readonly finish: Finish
  readonly grain: 'x' | 'y' | 'z'
  readonly outlined: boolean
  readonly motion: PartMotion | null
}

export interface CabinetParts {
  readonly body: readonly Part[]
  readonly fronts: readonly Part[]
}

export const DOOR_OPEN_DEG = 100
const DRAWER_PULL_MIN_MM = 140
const DRAWER_PULL_STEP_MM = 110
const DRAWER_PULL_LEFT_INSIDE_MM = 60
const OAK_WORKTOP_ID = 'worktop-oak-40'

const STEEL: Finish = { color: '#8d9092', wood: false, metalness: 0.35, roughness: 0.35 }
const HANDLE: Finish = { color: '#55585a', wood: false, metalness: 0.3, roughness: 0.4 }
const GLASS: Finish = { color: '#16181a', wood: false, metalness: 0, roughness: 0.2 }
const BASIN: Finish = { color: '#4a4d4f', wood: false, metalness: 0.2, roughness: 0.45 }
const ENAMEL: Finish = { color: '#e9ecee', wood: false, metalness: 0, roughness: 0.4 }

export function finishOf(priceDb: PriceDatabase | null, materialId: string, fallback: string): Finish {
  const material = priceDb === null ? undefined : findMaterial(priceDb, materialId)
  return {
    color: material?.color ?? fallback,
    wood: material?.texture === 'wood' || materialId === OAK_WORKTOP_ID,
    metalness: 0,
    roughness: 0.7
  }
}

export function grainOf(size: Size3): Part['grain'] {
  if (size.y >= size.x && size.y >= size.z) {
    return 'y'
  }
  return size.x >= size.z ? 'x' : 'z'
}

export function drawerPullMm(rankFromTop: number, boxDepthMm: number): number {
  return Math.max(
    0,
    Math.min(boxDepthMm - DRAWER_PULL_LEFT_INSIDE_MM, DRAWER_PULL_MIN_MM + rankFromTop * DRAWER_PULL_STEP_MM)
  )
}

function doorMotion(motion: FrontMotion, box: Box3): PartMotion | null {
  if (motion !== 'hinge-left' && motion !== 'hinge-right') {
    return null
  }
  const side = motion === 'hinge-left' ? -1 : 1
  return {
    kind: 'turn',
    pivotX: box.center.x + (side * box.size.x) / 2,
    pivotZ: box.center.z - box.size.z / 2,
    angleRad: (side * DOOR_OPEN_DEG * Math.PI) / 180
  }
}

function drawerDepthMm(build: CabinetBuild, drawer: number | null): number {
  const parts = build.panels.filter(
    (panel) => panel.role === 'drawer-box-side' && drawerNumberOfPart(panel.id) === drawer
  )
  return parts.length === 0 ? 0 : Math.max(...parts.map((panel) => panel.box.size.z))
}

function motionsByPanel(build: CabinetBuild): ReadonlyMap<string, PartMotion | null> {
  const visuals = describeFronts(build)
  const panels = new Map(build.panels.map((panel) => [panel.id, panel]))
  const heights = [
    ...new Set(
      visuals
        .filter((visual) => visual.motion === 'slide')
        .map((visual) => Math.round(panels.get(visual.panelId)?.box.center.y ?? 0))
    )
  ].sort((a, b) => b - a)
  const motions = new Map<string, PartMotion | null>()
  for (const visual of visuals) {
    const front = panels.get(visual.panelId)
    if (front === undefined) {
      continue
    }
    if (visual.motion !== 'slide') {
      motions.set(front.id, doorMotion(visual.motion, front.box))
      continue
    }
    const drawer = drawerNumberOfPart(front.id)
    const rank = heights.indexOf(Math.round(front.box.center.y))
    const slide: PartMotion = { kind: 'slide', distanceMm: drawerPullMm(rank, drawerDepthMm(build, drawer)) }
    motions.set(front.id, slide)
    if (drawer !== null) {
      for (const panel of build.panels) {
        if (drawerNumberOfPart(panel.id) === drawer) {
          motions.set(panel.id, slide)
        }
      }
    }
  }
  return motions
}

export function panelPart(panel: Panel, priceDb: PriceDatabase | null, motion: PartMotion | null = null): Part {
  return {
    box: panel.box,
    finish: finishOf(priceDb, panel.materialId, FALLBACK_PANEL_COLOR),
    grain: grainOf(panel.box.size),
    outlined: true,
    motion
  }
}

function solid(finish: Finish, min: Vec3, max: Vec3, outlined = false): Part {
  const size: Size3 = { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z }
  return {
    box: {
      center: { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 },
      size
    },
    finish,
    grain: grainOf(size),
    outlined,
    motion: null
  }
}

function corners(box: Box3, liftMm: number): { readonly min: Vec3; readonly max: Vec3 } {
  const { center, size } = box
  return {
    min: { x: center.x - size.x / 2, y: center.y - size.y / 2 + liftMm, z: center.z - size.z / 2 },
    max: { x: center.x + size.x / 2, y: center.y + size.y / 2 + liftMm, z: center.z + size.z / 2 }
  }
}

const SINK_RIM_MM = 4
const SINK_BORDER_MM = 24
const TAP_MM = 26
const OVEN_PANEL_MM = 80
const OVEN_HANDLE_MM = 14

function fridgeParts(min: Vec3, max: Vec3): Part[] {
  const wall = 30
  const shelves = 4
  const height = max.y - min.y
  return [
    solid(ENAMEL, min, { ...max, z: min.z + wall }),
    solid(ENAMEL, { ...min, z: min.z + wall }, { ...max, x: min.x + wall }, true),
    solid(ENAMEL, { ...min, x: max.x - wall, z: min.z + wall }, max, true),
    solid(ENAMEL, { x: min.x + wall, y: min.y, z: min.z + wall }, { x: max.x - wall, y: min.y + wall, z: max.z }),
    solid(ENAMEL, { x: min.x + wall, y: max.y - wall, z: min.z + wall }, { x: max.x - wall, y: max.y, z: max.z }),
    ...Array.from({ length: shelves }, (_, index) => {
      const y = min.y + ((index + 1) * height) / (shelves + 1)
      return solid(
        STEEL,
        { x: min.x + wall, y, z: min.z + wall },
        { x: max.x - wall, y: y + 8, z: max.z - 60 }
      )
    })
  ]
}

export function applianceParts(appliance: ApplianceVisual, worktopLiftMm: number): Part[] {
  const { min, max } = corners(appliance.box, appliance.on === 'worktop' ? worktopLiftMm : 0)
  switch (appliance.kind) {
    case 'sink': {
      const top = min.y + SINK_RIM_MM
      return [
        solid(STEEL, min, { ...max, y: top }, true),
        solid(
          BASIN,
          { x: min.x + SINK_BORDER_MM, y: min.y, z: min.z + SINK_BORDER_MM },
          { x: max.x - SINK_BORDER_MM, y: top + 1, z: max.z - SINK_BORDER_MM }
        )
      ]
    }
    case 'tap': {
      const x = (min.x + max.x) / 2 - TAP_MM / 2
      return [
        solid(HANDLE, { x, y: min.y, z: min.z }, { x: x + TAP_MM, y: max.y, z: min.z + TAP_MM }),
        solid(
          HANDLE,
          { x: x + 3, y: max.y - TAP_MM, z: min.z + TAP_MM },
          { x: x + TAP_MM - 3, y: max.y, z: max.z }
        )
      ]
    }
    case 'hob':
      return [solid(GLASS, min, max)]
    case 'oven': {
      const handleY = max.y - OVEN_PANEL_MM - 45
      return [
        solid(GLASS, min, { ...max, y: max.y - OVEN_PANEL_MM }),
        solid(STEEL, { ...min, y: max.y - OVEN_PANEL_MM }, max),
        solid(
          STEEL,
          { x: min.x + 50, y: handleY, z: max.z + 18 },
          { x: max.x - 50, y: handleY + OVEN_HANDLE_MM, z: max.z + 18 + OVEN_HANDLE_MM }
        )
      ]
    }
    case 'fridge':
      return fridgeParts(min, max)
    case 'dishwasher':
      return [
        solid(ENAMEL, min, { ...max, y: max.y - 60 }, true),
        solid(STEEL, { ...min, y: max.y - 60 }, max)
      ]
  }
}

export function handleParts(
  build: CabinetBuild,
  motionOf: (panelId: string) => PartMotion | null = () => null
): Part[] {
  return describeFronts(build).flatMap(({ panelId, handle }) =>
    handle === null
      ? []
      : [{ box: handle, finish: HANDLE, grain: 'x' as const, outlined: false, motion: motionOf(panelId) }]
  )
}

export function cabinetParts(
  build: CabinetBuild,
  priceDb: PriceDatabase | null,
  doorsOpen: boolean,
  worktopLiftMm: number
): CabinetParts {
  const motions = motionsByPanel(build)
  const motionOf = (panelId: string): PartMotion | null => (doorsOpen ? (motions.get(panelId) ?? null) : null)
  return {
    body: [
      ...build.panels.filter((panel) => !motions.has(panel.id)).map((panel) => panelPart(panel, priceDb)),
      ...(build.appliances ?? []).flatMap((appliance) => applianceParts(appliance, worktopLiftMm))
    ],
    fronts: [
      ...build.panels
        .filter((panel) => motions.has(panel.id))
        .map((panel) => panelPart(panel, priceDb, motionOf(panel.id))),
      ...handleParts(build, motionOf)
    ]
  }
}
