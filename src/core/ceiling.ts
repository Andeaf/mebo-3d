import { placedVerticalInterval } from './footprint'
import type { PlacedCabinet, SceneDesign } from './scene'

export interface AboveCeiling {
  readonly placed: PlacedCabinet
  readonly topMm: number
}

export function cabinetsAboveCeiling(scene: SceneDesign): readonly AboveCeiling[] {
  return scene.cabinets
    .map((placed) => ({ placed, topMm: placedVerticalInterval(placed, scene.plinth.heightMm).topMm }))
    .filter(({ topMm }) => topMm > scene.room.wallHeightMm)
}
