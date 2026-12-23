import type { SceneDesign } from '@core/scene'

export const WHITE = 'melamine-white-18'

export const WHITE_WITHOUT_PLINTH: Pick<SceneDesign, 'frontMaterialId' | 'plinth'> = {
  frontMaterialId: WHITE,
  plinth: { heightMm: 0, materialId: WHITE }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : []
}

export function withoutSchema9Fields(document: Record<string, unknown>): void {
  delete document.quote
}

export function withoutSchema8Fields(document: Record<string, unknown>): void {
  withoutSchema9Fields(document)
  const scene = isRecord(document.scene) ? document.scene : {}
  for (const cabinet of records(scene.cabinets)) {
    delete cabinet.pieceId
    if (isRecord(cabinet.design) && isRecord(cabinet.design.params)) {
      delete cabinet.design.params.doorHinge
    }
  }
}

export function withoutSchema7Fields(document: Record<string, unknown>): void {
  withoutSchema8Fields(document)
  const scene = isRecord(document.scene) ? document.scene : {}
  for (const cabinet of records(scene.cabinets)) {
    const spec = isRecord(cabinet.design) && isRecord(cabinet.design.spec) ? cabinet.design.spec : {}
    records(spec.panels).forEach((panel) => delete panel.hardware)
  }
}

export function withoutSchema6Fields(document: Record<string, unknown>): void {
  withoutSchema7Fields(document)
  const scene = isRecord(document.scene) ? document.scene : {}
  for (const cabinet of records(scene.cabinets)) {
    const spec = isRecord(cabinet.design) && isRecord(cabinet.design.spec) ? cabinet.design.spec : {}
    delete spec.onPlinth
    for (const panel of records(spec.panels)) {
      delete panel.grain
      delete panel.hinge
    }
    records(spec.hardware).forEach((row) => delete row.lengthMm)
    for (const drawer of records(spec.drawers)) {
      delete drawer.insetMm
      delete drawer.roundSizes
      delete drawer.frontGrain
    }
  }
}

export function withoutSchema5Fields(document: Record<string, unknown>): void {
  withoutSchema6Fields(document)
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

export function withPlainPieceIds(scene: SceneDesign): SceneDesign {
  return {
    ...scene,
    cabinets: scene.cabinets.map((cabinet) => ({
      ...cabinet,
      pieceId: cabinet.pieceId?.replace(/\/[0-9a-f]{16}$/, '') ?? null
    }))
  }
}
