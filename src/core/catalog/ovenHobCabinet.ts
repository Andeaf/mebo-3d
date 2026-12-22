import {
  clampToLimit,
  limitViolations
} from '../cabinet'
import {
  backPanel,
  bottomPanel,
  boundingSizeWithFronts,
  sidePanels,
  stretcherPanels,
  type CabinetBuild
} from './parts'

// Provisional until the workshop confirms the sizes.
export const OVEN_HOB_CABINET_LIMITS = {
  widthMm: { min: 600, max: 600 },
  heightMm: { min: 700, max: 1000 },
  depthMm: { min: 560, max: 700 }
} as const

export interface OvenHobCabinetParams {
  readonly widthMm: number
  readonly heightMm: number
  readonly depthMm: number
  readonly carcassMaterialId: string
  readonly backMaterialId: string
  readonly edgeBandMaterialId: string
}

export function createDefaultOvenHobCabinetParams(): OvenHobCabinetParams {
  return {
    widthMm: 600,
    heightMm: 720,
    depthMm: 560,
    carcassMaterialId: 'melamine-white-18',
    backMaterialId: 'hdf-back-3',
    edgeBandMaterialId: 'abs-edge'
  }
}

export function clampOvenHobCabinetParams(params: OvenHobCabinetParams): OvenHobCabinetParams {
  const limits = OVEN_HOB_CABINET_LIMITS
  const widthMm = clampToLimit(params.widthMm, limits.widthMm)
  return {
    ...params,
    widthMm,
    heightMm: clampToLimit(params.heightMm, limits.heightMm),
    depthMm: clampToLimit(params.depthMm, limits.depthMm)
  }
}

export function validateOvenHobCabinetParams(params: OvenHobCabinetParams): string[] {
  const limits = OVEN_HOB_CABINET_LIMITS
  return limitViolations([
    ['widthMm', params.widthMm, limits.widthMm],
    ['heightMm', params.heightMm, limits.heightMm],
    ['depthMm', params.depthMm, limits.depthMm]
  ])
}

export function generateOvenHobCabinet(params: OvenHobCabinetParams): CabinetBuild {
  const errors = validateOvenHobCabinetParams(params)
  if (errors.length > 0) {
    throw new Error(`invalid oven and hob cabinet params: ${errors.join('; ')}`)
  }
  return {
    panels: [
      ...sidePanels(params),
      bottomPanel(params),
      ...stretcherPanels(params),
      backPanel(params)
    ],
    hardware: [],
    boundingSizeMm: boundingSizeWithFronts(params, false)
  }
}
