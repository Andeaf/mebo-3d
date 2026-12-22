import {
  clampToLimit,
  limitViolations
} from '../cabinet'
import {
  boxBetween,
  plainFrontPanel,
  DOOR_THICKNESS_MM,
  FRONT_REVEAL_MM,
  HANDLE_MATERIAL_ID,
  type CabinetBuild
} from './parts'

// Provisional until the workshop confirms the sizes.
export const DISHWASHER_SPACE_LIMITS = {
  widthMm: { min: 450, max: 600 },
  heightMm: { min: 700, max: 1000 },
  depthMm: { min: 550, max: 700 }
} as const
const DISHWASHER_DEPTH_MM = 545
const DISHWASHER_SIDE_CLEARANCE_MM = 1
const DISHWASHER_TOP_CLEARANCE_MM = 5

const FRONT_MATERIAL_ID = 'melamine-white-18'

export interface DishwasherSpaceParams {
  readonly widthMm: number
  readonly heightMm: number
  readonly depthMm: number
  readonly edgeBandMaterialId: string
}

export function createDefaultDishwasherSpaceParams(): DishwasherSpaceParams {
  return {
    widthMm: 600,
    heightMm: 720,
    depthMm: 560,
    edgeBandMaterialId: 'abs-edge'
  }
}

export function clampDishwasherSpaceParams(params: DishwasherSpaceParams): DishwasherSpaceParams {
  const limits = DISHWASHER_SPACE_LIMITS
  const widthMm = clampToLimit(params.widthMm, limits.widthMm)
  return {
    ...params,
    widthMm,
    heightMm: clampToLimit(params.heightMm, limits.heightMm),
    depthMm: clampToLimit(params.depthMm, limits.depthMm)
  }
}

export function validateDishwasherSpaceParams(params: DishwasherSpaceParams): string[] {
  const limits = DISHWASHER_SPACE_LIMITS
  return limitViolations([
    ['widthMm', params.widthMm, limits.widthMm],
    ['heightMm', params.heightMm, limits.heightMm],
    ['depthMm', params.depthMm, limits.depthMm]
  ])
}

export function generateDishwasherSpace(params: DishwasherSpaceParams): CabinetBuild {
  const errors = validateDishwasherSpaceParams(params)
  if (errors.length > 0) {
    throw new Error(`invalid dishwasher space params: ${errors.join('; ')}`)
  }
  return {
    panels: [
      plainFrontPanel(
        { ...params, frontMaterialId: FRONT_MATERIAL_ID },
        FRONT_REVEAL_MM,
        params.heightMm - 2 * FRONT_REVEAL_MM
      )
    ],
    hardware: [{ materialId: HANDLE_MATERIAL_ID, quantity: 1 }],
    boundingSizeMm: { x: params.widthMm, y: params.heightMm, z: params.depthMm + DOOR_THICKNESS_MM },
    appliances: [
      {
        kind: 'dishwasher',
        on: 'carcass',
        box: boxBetween(
          { x: DISHWASHER_SIDE_CLEARANCE_MM, y: 0, z: params.depthMm - DISHWASHER_DEPTH_MM },
          {
            x: params.widthMm - DISHWASHER_SIDE_CLEARANCE_MM,
            y: params.heightMm - DISHWASHER_TOP_CLEARANCE_MM,
            z: params.depthMm
          }
        )
      }
    ]
  }
}
