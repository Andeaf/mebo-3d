import {
  isRecord,
  visitDesign,
  CABINET_REGISTRY,
  type CabinetKind,
  type CatalogDesign
} from './catalog/registry'
import type { NumericLimit } from './cabinet'
import type { CabinetBuild } from './catalog/parts'
import {
  clampCustomPieceSpec,
  customPieceFootprintSize,
  customPieceVerticalExtent,
  generateCustomPiece,
  validateCustomPieceSpec,
  CUSTOM_PIECE_KIND,
  type CustomPieceDesign
} from './customPiece'
import type { FootprintSize, VerticalExtentMm } from './footprint'
import { FRONT_ROLES } from './geometry/fronts'

/** Any design the scene can hold: a catalog kind or a custom piece. */
export type CabinetDesign = CatalogDesign | CustomPieceDesign

/** Every `design.kind` value, catalog kinds and the custom piece (for labels). */
export type DesignKind = CabinetKind | typeof CUSTOM_PIECE_KIND

export function isCustomPieceDesign(design: CabinetDesign): design is CustomPieceDesign {
  return design.kind === CUSTOM_PIECE_KIND
}

/** design → panels + hardware. The single source of truth for one cabinet. */
export function generateCabinet(design: CabinetDesign, frontMaterialId: string): CabinetBuild {
  if (isCustomPieceDesign(design)) {
    return generateCustomPiece(design.spec)
  }
  const build = visitDesign(design, (definition, params) => definition.generate(params))
  return {
    ...build,
    panels: build.panels.map((panel) =>
      FRONT_ROLES.includes(panel.role) ? { ...panel, materialId: frontMaterialId } : panel
    )
  }
}

/** Plain-data equality: primitives by value, arrays element by element, records by key set and value. */
function sameData(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true
  }
  if (Array.isArray(a)) {
    return (
      Array.isArray(b) && a.length === b.length && a.every((item, index) => sameData(item, b[index]))
    )
  }
  if (isRecord(a)) {
    if (!isRecord(b)) {
      return false
    }
    const keys = Object.keys(a)
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && sameData(a[key], b[key]))
    )
  }
  return false
}

/**
 * Two designs are the same design when their VALUES are equal, whatever
 * their references. Every edit builds a new design object (the clamp alone
 * does), so identity cannot tell an edit that changed nothing — the active
 * door count clicked again, "on the floor" for a piece already standing —
 * from a real one; this can. Generic over both families: a design is plain
 * data (scalar params, or a spec of records and arrays).
 */
export function sameDesign(a: CabinetDesign, b: CabinetDesign): boolean {
  return sameData(a, b)
}

/** Forces the design's values into their allowed ranges (used on every edit). */
export function clampDesign(design: CatalogDesign): CatalogDesign
export function clampDesign(design: CustomPieceDesign): CustomPieceDesign
export function clampDesign(design: CabinetDesign): CabinetDesign
export function clampDesign(design: CabinetDesign): CabinetDesign {
  if (isCustomPieceDesign(design)) {
    return { kind: CUSTOM_PIECE_KIND, spec: clampCustomPieceSpec(design.spec) }
  }
  return visitDesign(design, (definition, params) =>
    definition.designOf(definition.clampParams(params))
  )
}

/** Returns a list of violations (empty when the design is valid). */
export function validateDesign(design: CabinetDesign): string[] {
  if (isCustomPieceDesign(design)) {
    return validateCustomPieceSpec(design.spec)
  }
  return visitDesign(design, (definition, params) => definition.validateParams(params))
}

/** Carcass floor footprint (overlay fronts excluded on purpose). */
export function designFootprintSize(design: CabinetDesign): FootprintSize {
  if (isCustomPieceDesign(design)) {
    return customPieceFootprintSize(design.spec)
  }
  return visitDesign(design, (definition, params) => definition.footprintSize(params))
}

/** Vertical interval the carcass occupies above the floor, in mm. */
export function designVerticalExtent(design: CabinetDesign): VerticalExtentMm {
  if (isCustomPieceDesign(design)) {
    return customPieceVerticalExtent(design.spec)
  }
  return visitDesign(design, (definition, params) => definition.verticalExtent(params))
}

/**
 * Does a worktop belong on this design? A per-kind fact of the registry; a
 * custom piece gets none in Phase 7 (no params to consult, so no visit).
 */
export function designWorktopEligible(design: CabinetDesign): boolean {
  if (isCustomPieceDesign(design)) {
    return false
  }
  return CABINET_REGISTRY[design.kind].worktopEligible
}

/**
 * The height a hanging design's bottom sits at, or null when it does not
 * hang: a floor kind, or a custom piece standing on the floor (its
 * `mountingHeightMm` is 0). The vertical arrow exists exactly when this is
 * not null.
 */
export function designMountingHeightMm(design: CabinetDesign): number | null {
  if (isCustomPieceDesign(design)) {
    return design.spec.mountingHeightMm > 0 ? design.spec.mountingHeightMm : null
  }
  return visitDesign(design, (definition, params) =>
    definition.mounting === null ? null : definition.mounting.heightOf(params)
  )
}

/**
 * The same design hung at another height (unclamped — `clampDesign` runs
 * afterwards as for any edit), or null when it does not hang.
 */
export function designWithMountingHeightMm(
  design: CabinetDesign,
  mountingHeightMm: number
): CabinetDesign | null {
  if (isCustomPieceDesign(design)) {
    return design.spec.mountingHeightMm > 0
      ? { kind: CUSTOM_PIECE_KIND, spec: { ...design.spec, mountingHeightMm } }
      : null
  }
  return visitDesign(design, (definition, params) =>
    definition.mounting === null
      ? null
      : definition.designOf(definition.mounting.withHeight(params, mountingHeightMm))
  )
}

export function designStandsOnPlinth(design: CabinetDesign): boolean {
  return !isCustomPieceDesign(design) && CABINET_REGISTRY[design.kind].onPlinth
}

export function designWidthLimits(design: CabinetDesign): NumericLimit | null {
  return isCustomPieceDesign(design) ? null : CABINET_REGISTRY[design.kind].widthLimits
}

export function designWithWidthMm(design: CatalogDesign, widthMm: number): CatalogDesign
export function designWithWidthMm(design: CabinetDesign, widthMm: number): CabinetDesign
export function designWithWidthMm(design: CabinetDesign, widthMm: number): CabinetDesign {
  if (isCustomPieceDesign(design)) {
    return { kind: CUSTOM_PIECE_KIND, spec: { ...design.spec, widthMm } }
  }
  return visitDesign(design, (definition, params) => definition.designOf({ ...params, widthMm }))
}
