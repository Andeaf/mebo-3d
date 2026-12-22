import type { CustomPieceSpec } from '../customPiece'
import type { CompartmentPieceSpec } from './spec'

export type ConversionProblem = { readonly code: 'panels' | 'drawers'; readonly max: number; readonly has: number }
export type Conversion =
  | { readonly ok: true; readonly spec: CustomPieceSpec }
  | { readonly ok: false; readonly problem: ConversionProblem }

export function convertToLoosePanels(_spec: CompartmentPieceSpec, _frontMaterialId: string): Conversion {
  return { ok: false, problem: { code: 'panels', max: 0, has: 0 } }
}
