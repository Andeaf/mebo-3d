import { frontDirection } from '../footprint'
import { designMountingHeightMm } from '../design'
import { wallOf } from '../placement'
import { cabinetNumberOf, type PlacedCabinet, type SceneDesign } from '../scene'
import type { WallId } from '../room'

export type QuoteGroup =
  | { readonly type: 'wall'; readonly wallId: WallId }
  | { readonly type: 'free'; readonly rotationDeg: PlacedCabinet['rotationDeg'] }

export interface CabinetGroup {
  readonly group: QuoteGroup
  readonly cabinets: readonly PlacedCabinet[]
}

const WALLS: readonly WallId[] = ['left', 'back', 'right', 'front']
const ROTATIONS: readonly PlacedCabinet['rotationDeg'][] = [0, 90, 180, 270]

export function alongFront(placed: Pick<PlacedCabinet, 'rotationDeg' | 'positionX' | 'positionZ'>): number {
  const { x, z } = frontDirection(placed.rotationDeg)
  return placed.positionX * z - placed.positionZ * x
}

function hangs(placed: PlacedCabinet): boolean {
  return (designMountingHeightMm(placed.design) ?? 0) > 0
}

function inReadingOrder(cabinets: readonly PlacedCabinet[]): readonly PlacedCabinet[] {
  return [...cabinets].sort(
    (a, b) =>
      Number(hangs(a)) - Number(hangs(b)) ||
      alongFront(a) - alongFront(b) ||
      numberOf(a) - numberOf(b)
  )
}

export function numberOf(placed: PlacedCabinet): number {
  return cabinetNumberOf(placed.id) ?? 0
}

export function quoteGroups(scene: SceneDesign): readonly CabinetGroup[] {
  const wallOfEach = new Map(scene.cabinets.map((placed) => [placed.id, wallOf(scene, placed)]))
  const groups: readonly CabinetGroup[] = [
    ...WALLS.map((wallId) => ({
      group: { type: 'wall', wallId } as const,
      cabinets: inReadingOrder(scene.cabinets.filter(({ id }) => wallOfEach.get(id) === wallId))
    })),
    ...ROTATIONS.map((rotationDeg) => ({
      group: { type: 'free', rotationDeg } as const,
      cabinets: inReadingOrder(
        scene.cabinets.filter((placed) => wallOfEach.get(placed.id) === null && placed.rotationDeg === rotationDeg)
      )
    }))
  ]
  return groups.filter(({ cabinets }) => cabinets.length > 0)
}
