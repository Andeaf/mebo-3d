import {
  isRecord,
  visitDesign,
  CABINET_REGISTRY,
  type CatalogDesign
} from './catalog/registry'
import type { NumericLimit } from './cabinet'
import type { CabinetBuild } from './catalog/parts'
import {
  clampCustomPieceSpec,
  customPieceFootprintSize,
  customPieceVerticalExtent,
  generateCustomPiece,
  resizeEnvelope,
  validateCustomPieceSpec,
  withMountingHeight,
  CUSTOM_PIECE_KIND,
  type CustomPieceDesign
} from './customPiece'
import { commitPieceEdit } from './customPieceFit'
import { resizePiece } from './compartment/edit'
import { smallestPieceMm, validateCompartmentPieceSpec } from './compartment/check'
import {
  compartmentPieceFootprintSize,
  compartmentPieceVerticalExtent,
  generateCompartmentPiece
} from './compartment/generate'
import {
  COMPARTMENT_PIECE_KIND,
  COMPARTMENT_PIECE_LIMITS,
  type CompartmentPieceDesign,
  type CompartmentPieceSpec
} from './compartment/spec'
import type { HingeSide } from './panel'
import type { FootprintSize, VerticalExtentMm } from './footprint'
import { FRONT_ROLES } from './geometry/fronts'

export type CabinetDesign = CatalogDesign | CustomPieceDesign | CompartmentPieceDesign

export type DesignKind = CabinetDesign['kind']

export function isCustomPieceDesign(design: CabinetDesign): design is CustomPieceDesign {
  return design.kind === CUSTOM_PIECE_KIND
}

export function isCompartmentPieceDesign(design: CabinetDesign): design is CompartmentPieceDesign {
  return design.kind === COMPARTMENT_PIECE_KIND
}

export function compartmentPieceOf(spec: CompartmentPieceSpec): CompartmentPieceDesign {
  return { kind: COMPARTMENT_PIECE_KIND, spec }
}

export function designOwnName(design: CabinetDesign): string | null {
  const named = isCustomPieceDesign(design) || isCompartmentPieceDesign(design)
  return named && design.spec.name !== '' ? design.spec.name : null
}

export function isPieceDesign(design: CabinetDesign): design is CustomPieceDesign | CompartmentPieceDesign {
  return isCustomPieceDesign(design) || isCompartmentPieceDesign(design)
}

export function designDoorHinge(design: CabinetDesign): HingeSide | null {
  switch (design.kind) {
    case 'base-cabinet':
    case 'wall-cabinet':
    case 'tall-cabinet':
    case 'drawer-door-cabinet':
    case 'sink-cabinet':
      return design.params.doorCount === 1 ? design.params.doorHinge : null
    case 'fridge-column':
      return design.params.doorHinge
    default:
      return null
  }
}

export function designWithDoorHinge(design: CabinetDesign, doorHinge: HingeSide): CabinetDesign {
  switch (design.kind) {
    case 'base-cabinet':
      return { kind: design.kind, params: { ...design.params, doorHinge } }
    case 'wall-cabinet':
      return { kind: design.kind, params: { ...design.params, doorHinge } }
    case 'tall-cabinet':
      return { kind: design.kind, params: { ...design.params, doorHinge } }
    case 'drawer-door-cabinet':
      return { kind: design.kind, params: { ...design.params, doorHinge } }
    case 'sink-cabinet':
      return { kind: design.kind, params: { ...design.params, doorHinge } }
    case 'fridge-column':
      return { kind: design.kind, params: { ...design.params, doorHinge } }
    default:
      return design
  }
}

export function designMustHangOnWall(design: CabinetDesign): boolean {
  return isCompartmentPieceDesign(design) && design.spec.mountingHeightMm > 0
}

/** design → panels + hardware. The single source of truth for one cabinet. */
export function generateCabinet(design: CabinetDesign, frontMaterialId: string): CabinetBuild {
  if (isCustomPieceDesign(design)) {
    return generateCustomPiece(design.spec)
  }
  if (isCompartmentPieceDesign(design)) {
    return generateCompartmentPiece(design.spec, frontMaterialId)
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
  if (isCompartmentPieceDesign(design)) {
    return design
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
  if (isCompartmentPieceDesign(design)) {
    return validateCompartmentPieceSpec(design.spec)
  }
  return visitDesign(design, (definition, params) => definition.validateParams(params))
}

/** Carcass floor footprint (overlay fronts excluded on purpose). */
export function designFootprintSize(design: CabinetDesign): FootprintSize {
  if (isCustomPieceDesign(design)) {
    return customPieceFootprintSize(design.spec)
  }
  if (isCompartmentPieceDesign(design)) {
    return compartmentPieceFootprintSize(design.spec)
  }
  return visitDesign(design, (definition, params) => definition.footprintSize(params))
}

/** Vertical interval the carcass occupies above the floor, in mm. */
export function designVerticalExtent(design: CabinetDesign): VerticalExtentMm {
  if (isCustomPieceDesign(design)) {
    return customPieceVerticalExtent(design.spec)
  }
  if (isCompartmentPieceDesign(design)) {
    return compartmentPieceVerticalExtent(design.spec)
  }
  return visitDesign(design, (definition, params) => definition.verticalExtent(params))
}

/**
 * Does a worktop belong on this design? A per-kind fact of the registry; a
 * custom piece gets none in Phase 7 (no params to consult, so no visit).
 */
export function designWorktopEligible(design: CabinetDesign): boolean {
  if (isCustomPieceDesign(design) || isCompartmentPieceDesign(design)) {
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
  if (isCustomPieceDesign(design) || isCompartmentPieceDesign(design)) {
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
      ? { kind: CUSTOM_PIECE_KIND, spec: withMountingHeight(design.spec, mountingHeightMm) }
      : null
  }
  if (isCompartmentPieceDesign(design)) {
    const { max } = COMPARTMENT_PIECE_LIMITS.mountingHeightMm
    return design.spec.mountingHeightMm > 0
      ? compartmentPieceOf({
          ...design.spec,
          mountingHeightMm: Math.min(max, Math.max(1, Math.round(mountingHeightMm)))
        })
      : null
  }
  return visitDesign(design, (definition, params) =>
    definition.mounting === null
      ? null
      : definition.designOf(definition.mounting.withHeight(params, mountingHeightMm))
  )
}

export function designStandsOnPlinth(design: CabinetDesign): boolean {
  if (isCustomPieceDesign(design) || isCompartmentPieceDesign(design)) {
    return design.spec.onPlinth && design.spec.mountingHeightMm === 0
  }
  return CABINET_REGISTRY[design.kind].onPlinth
}

export function designWidthLimits(design: CabinetDesign): NumericLimit | null {
  if (isCompartmentPieceDesign(design)) {
    return { min: smallestPieceMm(design.spec, 'widthMm'), max: COMPARTMENT_PIECE_LIMITS.widthMm.max }
  }
  return isCustomPieceDesign(design) ? null : CABINET_REGISTRY[design.kind].widthLimits
}

export function designWithWidthMm(design: CatalogDesign, widthMm: number): CatalogDesign
export function designWithWidthMm(design: CabinetDesign, widthMm: number): CabinetDesign
export function designWithWidthMm(design: CabinetDesign, widthMm: number): CabinetDesign {
  if (isCustomPieceDesign(design)) {
    return { kind: CUSTOM_PIECE_KIND, spec: { ...design.spec, widthMm } }
  }
  if (isCompartmentPieceDesign(design)) {
    return compartmentPieceOf(resizePiece(design.spec, { widthMm }))
  }
  return visitDesign(design, (definition, params) => definition.designOf({ ...params, widthMm }))
}

export function designResizedToWidth(design: CabinetDesign, widthMm: number): CabinetDesign {
  return isCustomPieceDesign(design)
    ? {
        kind: CUSTOM_PIECE_KIND,
        spec: commitPieceEdit(design.spec, resizeEnvelope(design.spec, { widthMm }))
      }
    : designWithWidthMm(design, widthMm)
}
