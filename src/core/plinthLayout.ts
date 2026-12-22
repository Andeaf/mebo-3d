import type { FloorRect } from './footprint'
import type { SceneDesign } from './scene'

export interface PlinthStrip {
  readonly id: string
  readonly materialId: string
  readonly rect: FloorRect
  readonly heightMm: number
  readonly axis: 'x' | 'z'
  readonly lengthMm: number
  readonly memberIds: readonly string[]
}

export function computePlinths(_scene: SceneDesign): readonly PlinthStrip[] {
  return []
}
