import {
  clampToLimit,
  limitViolations
} from '../cabinet'
import {
  backPanel,
  bottomPanel,
  boundingSizeWithFronts,
  sidePanels,
  topPanel,
  type CabinetBuild
} from './parts'

// Provisional until the workshop confirms the sizes.
export const FRIDGE_COLUMN_LIMITS = {
  widthMm: { min: 600, max: 600 },
  heightMm: { min: 1900, max: 2400 },
  depthMm: { min: 560, max: 560 }
} as const

export interface FridgeColumnParams {
  readonly widthMm: number
  readonly heightMm: number
  readonly depthMm: number
  readonly carcassMaterialId: string
  readonly backMaterialId: string
  readonly edgeBandMaterialId: string
}

export function createDefaultFridgeColumnParams(): FridgeColumnParams {
  return {
    widthMm: 600,
    heightMm: 2100,
    depthMm: 560,
    carcassMaterialId: 'melamine-white-18',
    backMaterialId: 'hdf-back-3',
    edgeBandMaterialId: 'abs-edge'
  }
}

export function clampFridgeColumnParams(params: FridgeColumnParams): FridgeColumnParams {
  const limits = FRIDGE_COLUMN_LIMITS
  const widthMm = clampToLimit(params.widthMm, limits.widthMm)
  return {
    ...params,
    widthMm,
    heightMm: clampToLimit(params.heightMm, limits.heightMm),
    depthMm: clampToLimit(params.depthMm, limits.depthMm)
  }
}

export function validateFridgeColumnParams(params: FridgeColumnParams): string[] {
  const limits = FRIDGE_COLUMN_LIMITS
  return limitViolations([
    ['widthMm', params.widthMm, limits.widthMm],
    ['heightMm', params.heightMm, limits.heightMm],
    ['depthMm', params.depthMm, limits.depthMm]
  ])
}

export function generateFridgeColumn(params: FridgeColumnParams): CabinetBuild {
  const errors = validateFridgeColumnParams(params)
  if (errors.length > 0) {
    throw new Error(`invalid fridge column params: ${errors.join('; ')}`)
  }
  return {
    panels: [
      ...sidePanels(params),
      bottomPanel(params),
      topPanel(params),
      backPanel(params)
    ],
    hardware: [],
    boundingSizeMm: boundingSizeWithFronts(params, false)
  }
}
