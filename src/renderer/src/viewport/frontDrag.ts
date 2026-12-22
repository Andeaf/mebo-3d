import { dragInRow } from '@core/placement'
import { findPlacedCabinet, type PlacedCabinet, type SceneDesign } from '@core/scene'
import { FLUSH_TOLERANCE_MM, tryPlaceWithoutOverlap } from '@core/snap'

export type FrontDragStep = 'drag' | 'place' | 'hold'

export interface FrontDragAttempt {
  readonly base: SceneDesign
  readonly current: SceneDesign
  readonly cabinetId: string
  readonly positionX: number
  readonly positionZ: number
  readonly dropped: boolean
}

function staysOnWall(start: PlacedCabinet, scene: SceneDesign): boolean {
  const moved = findPlacedCabinet(scene, start.id)
  if (moved === undefined || moved.rotationDeg !== start.rotationDeg) {
    return false
  }
  const alongX = start.rotationDeg === 0 || start.rotationDeg === 180
  const offWall = alongX ? moved.positionZ - start.positionZ : moved.positionX - start.positionX
  return Math.abs(offWall) <= FLUSH_TOLERANCE_MM
}

export function frontDragStep(attempt: FrontDragAttempt): FrontDragStep {
  const { base, current, cabinetId, positionX, positionZ, dropped } = attempt
  const start = findPlacedCabinet(base, cabinetId)
  if (start === undefined) {
    return 'hold'
  }
  const dragged = dragInRow(base, cabinetId, positionX, positionZ)
  if (dragged !== null && staysOnWall(start, dragged)) {
    return 'drag'
  }
  if (dragged === null && !dropped) {
    return 'hold'
  }
  const placed = tryPlaceWithoutOverlap(current, {
    ...start,
    positionX: Math.round(positionX),
    positionZ: Math.round(positionZ)
  })
  return placed !== null && staysOnWall(start, placed) ? 'place' : 'hold'
}
