import {
  clampToLimit,
  limitViolations
} from '../cabinet'
import {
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
  const lengthMm = params.heightMm - 2 * FRONT_REVEAL_MM
  const widthMm = params.widthMm - 2 * FRONT_REVEAL_MM
  return {
    panels: [
      {
        id: 'front-1',
        role: 'front',
        materialId: 'melamine-white-18',
        lengthMm,
        widthMm,
        thicknessMm: DOOR_THICKNESS_MM,
        edgeBanding: {
          materialId: params.edgeBandMaterialId,
          edges: ['length-1', 'length-2', 'width-1', 'width-2']
        },
        box: {
          center: {
            x: params.widthMm / 2,
            y: params.heightMm / 2,
            z: params.depthMm + DOOR_THICKNESS_MM / 2
          },
          size: { x: widthMm, y: lengthMm, z: DOOR_THICKNESS_MM }
        }
      }
    ],
    hardware: [{ materialId: HANDLE_MATERIAL_ID, quantity: 1 }],
    boundingSizeMm: { x: params.widthMm, y: params.heightMm, z: params.depthMm + DOOR_THICKNESS_MM }
  }
}
