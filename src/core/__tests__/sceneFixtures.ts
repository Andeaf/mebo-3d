import type { SceneDesign } from '@core/scene'

export const WHITE = 'melamine-white-18'

export const WHITE_WITHOUT_PLINTH: Pick<SceneDesign, 'frontMaterialId' | 'plinth'> = {
  frontMaterialId: WHITE,
  plinth: { heightMm: 0, materialId: WHITE }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function withoutSchema5Fields(document: Record<string, unknown>): void {
  if (!isRecord(document.scene)) {
    return
  }
  const scene = document.scene
  delete scene.frontMaterialId
  delete scene.plinth
  if (isRecord(scene.worktop)) {
    scene.worktop.thicknessMm = 38
  }
  for (const cabinet of Array.isArray(scene.cabinets) ? scene.cabinets : []) {
    if (isRecord(cabinet)) {
      delete cabinet.frontMaterialId
    }
  }
}
