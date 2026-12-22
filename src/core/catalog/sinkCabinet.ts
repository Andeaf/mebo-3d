import {
  clampDoorCountForWidth,
  clampToLimit,
  limitViolations,
  validateDoorCountForWidth
} from '../cabinet'
import {
  backPanel,
  bottomPanel,
  boundingSizeWithFronts,
  doorHardware,
  hingesPerDoor,
  overlayDoorPanels,
  sidePanels,
  stretcherPanels,
  FRONT_REVEAL_MM,
  type CabinetBuild
} from './parts'

// Provisional until the workshop confirms the sizes.
export const SINK_CABINET_LIMITS = {
  widthMm: { min: 500, max: 1200 },
  heightMm: { min: 400, max: 1000 },
  depthMm: { min: 500, max: 700 }
} as const

export type SinkDoorCount = 1 | 2

export const SINK_DOOR_COUNTS: readonly SinkDoorCount[] = [1, 2]

export interface SinkCabinetParams {
  readonly widthMm: number
  readonly heightMm: number
  readonly depthMm: number
  readonly doorCount: SinkDoorCount
  readonly carcassMaterialId: string
  readonly backMaterialId: string
  readonly edgeBandMaterialId: string
}

export function createDefaultSinkCabinetParams(): SinkCabinetParams {
  return {
    widthMm: 800,
    heightMm: 720,
    depthMm: 560,
    doorCount: 2,
    carcassMaterialId: 'melamine-white-18',
    backMaterialId: 'hdf-back-3',
    edgeBandMaterialId: 'abs-edge'
  }
}

export function clampSinkCabinetParams(params: SinkCabinetParams): SinkCabinetParams {
  const limits = SINK_CABINET_LIMITS
  const widthMm = clampToLimit(params.widthMm, limits.widthMm)
  return {
    ...params,
    widthMm,
    heightMm: clampToLimit(params.heightMm, limits.heightMm),
    depthMm: clampToLimit(params.depthMm, limits.depthMm),
    doorCount: clampDoorCountForWidth(widthMm, params.doorCount) === 1 ? 1 : 2
  }
}

export function validateSinkCabinetParams(params: SinkCabinetParams): string[] {
  const limits = SINK_CABINET_LIMITS
  const errors = limitViolations([
    ['widthMm', params.widthMm, limits.widthMm],
    ['heightMm', params.heightMm, limits.heightMm],
    ['depthMm', params.depthMm, limits.depthMm]
  ])
  if (!SINK_DOOR_COUNTS.includes(params.doorCount)) {
    return [...errors, `doorCount must be one of ${SINK_DOOR_COUNTS.join(', ')} (got ${params.doorCount})`]
  }
  return [...errors, ...validateDoorCountForWidth(params.widthMm, params.doorCount)]
}

export function generateSinkCabinet(params: SinkCabinetParams): CabinetBuild {
  const errors = validateSinkCabinetParams(params)
  if (errors.length > 0) {
    throw new Error(`invalid sink cabinet params: ${errors.join('; ')}`)
  }
  return {
    panels: [
      ...sidePanels(params),
      bottomPanel(params),
      ...stretcherPanels(params),
      backPanel(params),
      ...overlayDoorPanels(params, params.doorCount)
    ],
    hardware: doorHardware(params.doorCount, hingesPerDoor(params.heightMm - 2 * FRONT_REVEAL_MM)),
    boundingSizeMm: boundingSizeWithFronts(params, true)
  }
}
