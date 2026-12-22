import {
  backPanel,
  bottomPanel,
  innerWidthMm,
  sidePanels,
  topPanel,
  type CabinetBuild
} from '../catalog/parts'
import type { FootprintSize, VerticalExtentMm } from '../footprint'
import { validateCompartmentPieceSpec } from './check'
import type { CompartmentPieceSpec } from './spec'

export function generateCompartmentPiece(
  spec: CompartmentPieceSpec,
  _frontMaterialId: string
): CabinetBuild {
  const errors = validateCompartmentPieceSpec(spec)
  if (errors.length > 0) {
    throw new Error(`invalid compartment piece: ${errors.join('; ')}`)
  }
  return {
    panels: innerWidthMm(spec) > 0 ? [...sidePanels(spec), bottomPanel(spec), topPanel(spec), backPanel(spec)] : [],
    hardware: [],
    boundingSizeMm: { x: spec.widthMm, y: spec.heightMm, z: spec.depthMm }
  }
}

export function compartmentPieceFootprintSize(spec: CompartmentPieceSpec): FootprintSize {
  return { widthMm: spec.widthMm, depthMm: spec.depthMm }
}

export function compartmentPieceVerticalExtent(spec: CompartmentPieceSpec): VerticalExtentMm {
  return { bottomMm: spec.mountingHeightMm, topMm: spec.mountingHeightMm + spec.heightMm }
}
