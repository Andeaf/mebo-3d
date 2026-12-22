import {
  clampToLimit,
  limitViolations
} from '../cabinet'
import {
  backPanel,
  bottomPanel,
  boundingSizeWithFronts,
  boxBetween,
  fixedShelfPanel,
  plainFrontPanel,
  sidePanels,
  stretcherPanels,
  CARCASS_THICKNESS_MM,
  FRONT_GAP_MM,
  FRONT_REVEAL_MM,
  type CabinetBuild
} from './parts'

// Provisional until the workshop confirms the sizes.
export const OVEN_HOB_CABINET_LIMITS = {
  widthMm: { min: 600, max: 600 },
  heightMm: { min: 700, max: 1000 },
  depthMm: { min: 560, max: 700 }
} as const
const OVEN_NICHE_HEIGHT_MM = 590
const OVEN_FRONT_HEIGHT_MM = 595
const OVEN_FRONT_WIDTH_MM = 595
const OVEN_FRONT_THICKNESS_MM = 20
const HOB_WIDTH_MM = 580
const HOB_DEPTH_MM = 510
const HOB_HEIGHT_MM = 6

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
  const ovenBottomMm = params.heightMm - FRONT_REVEAL_MM - OVEN_FRONT_HEIGHT_MM
  const nicheBottomMm = params.heightMm - CARCASS_THICKNESS_MM - OVEN_NICHE_HEIGHT_MM
  const centerX = params.widthMm / 2
  const hobRearZ = (params.depthMm - HOB_DEPTH_MM) / 2
  return {
    panels: [
      ...sidePanels(params),
      bottomPanel(params),
      ...stretcherPanels(params),
      backPanel(params),
      fixedShelfPanel(params, nicheBottomMm - CARCASS_THICKNESS_MM / 2),
      plainFrontPanel(
        { ...params, frontMaterialId: params.carcassMaterialId },
        FRONT_REVEAL_MM,
        ovenBottomMm - FRONT_GAP_MM - FRONT_REVEAL_MM
      )
    ],
    hardware: [],
    boundingSizeMm: boundingSizeWithFronts(params, true),
    appliances: [
      {
        kind: 'oven',
        on: 'carcass',
        box: boxBetween(
          { x: centerX - OVEN_FRONT_WIDTH_MM / 2, y: ovenBottomMm, z: params.depthMm },
          {
            x: centerX + OVEN_FRONT_WIDTH_MM / 2,
            y: ovenBottomMm + OVEN_FRONT_HEIGHT_MM,
            z: params.depthMm + OVEN_FRONT_THICKNESS_MM
          }
        )
      },
      {
        kind: 'hob',
        on: 'worktop',
        box: boxBetween(
          { x: centerX - HOB_WIDTH_MM / 2, y: params.heightMm, z: hobRearZ },
          {
            x: centerX + HOB_WIDTH_MM / 2,
            y: params.heightMm + HOB_HEIGHT_MM,
            z: hobRearZ + HOB_DEPTH_MM
          }
        )
      }
    ]
  }
}
