import {
  clampToLimit,
  limitViolations,
  validateDoorHinge
} from '../cabinet'
import type { HingeSide } from '../panel'
import {
  backPanel,
  bottomPanel,
  boundingSizeWithFronts,
  boxBetween,
  doorHardware,
  fixedShelfPanel,
  hingesPerDoor,
  mergeHardware,
  overlayDoorRow,
  sidePanels,
  topPanel,
  CARCASS_THICKNESS_MM,
  FRONT_GAP_MM,
  FRONT_REVEAL_MM,
  type CabinetBuild
} from './parts'

// Provisional until the workshop confirms the sizes.
export const FRIDGE_COLUMN_LIMITS = {
  widthMm: { min: 600, max: 600 },
  heightMm: { min: 1900, max: 2400 },
  depthMm: { min: 560, max: 560 }
} as const
const FRIDGE_NICHE_HEIGHT_MM = 1780
const LOWER_FRONT_HEIGHT_MM = 700
const UPPER_FRONT_HEIGHT_MM = 1101
const FRIDGE_WIDTH_MM = 556
const FRIDGE_HEIGHT_MM = 1772
const FRIDGE_DEPTH_MM = 545

export interface FridgeColumnParams {
  readonly widthMm: number
  readonly heightMm: number
  readonly depthMm: number
  readonly doorHinge: HingeSide
  readonly carcassMaterialId: string
  readonly backMaterialId: string
  readonly edgeBandMaterialId: string
}

export function createDefaultFridgeColumnParams(): FridgeColumnParams {
  return {
    widthMm: 600,
    heightMm: 2100,
    depthMm: 560,
    doorHinge: 'left',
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
  return [
    ...limitViolations([
      ['widthMm', params.widthMm, limits.widthMm],
      ['heightMm', params.heightMm, limits.heightMm],
      ['depthMm', params.depthMm, limits.depthMm]
    ]),
    ...validateDoorHinge(params.doorHinge)
  ]
}

export function generateFridgeColumn(params: FridgeColumnParams): CabinetBuild {
  const errors = validateFridgeColumnParams(params)
  if (errors.length > 0) {
    throw new Error(`invalid fridge column params: ${errors.join('; ')}`)
  }
  const nicheBottomMm = CARCASS_THICKNESS_MM
  const upperBottomMm = FRONT_REVEAL_MM + LOWER_FRONT_HEIGHT_MM + FRONT_GAP_MM
  const topBottomMm = upperBottomMm + UPPER_FRONT_HEIGHT_MM + FRONT_GAP_MM
  const fronts = [
    { bottomMm: FRONT_REVEAL_MM, heightMm: LOWER_FRONT_HEIGHT_MM },
    { bottomMm: upperBottomMm, heightMm: UPPER_FRONT_HEIGHT_MM },
    { bottomMm: topBottomMm, heightMm: params.heightMm - FRONT_REVEAL_MM - topBottomMm }
  ]
  const centerX = params.widthMm / 2
  return {
    panels: [
      ...sidePanels(params),
      bottomPanel(params),
      topPanel(params),
      backPanel(params),
      fixedShelfPanel(params, nicheBottomMm + FRIDGE_NICHE_HEIGHT_MM + CARCASS_THICKNESS_MM / 2),
      ...fronts.flatMap((front, index) =>
        overlayDoorRow(params, 1, front.bottomMm, front.heightMm, index + 1)
      )
    ],
    hardware: mergeHardware(
      fronts.flatMap((front) => doorHardware(1, hingesPerDoor(front.heightMm)))
    ),
    boundingSizeMm: boundingSizeWithFronts(params, true),
    appliances: [
      {
        kind: 'fridge',
        on: 'carcass',
        box: boxBetween(
          {
            x: centerX - FRIDGE_WIDTH_MM / 2,
            y: nicheBottomMm,
            z: params.depthMm - FRIDGE_DEPTH_MM
          },
          {
            x: centerX + FRIDGE_WIDTH_MM / 2,
            y: nicheBottomMm + FRIDGE_HEIGHT_MM,
            z: params.depthMm
          }
        )
      }
    ]
  }
}
