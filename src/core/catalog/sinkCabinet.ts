import {
  clampDoorCountForWidth,
  clampToLimit,
  limitViolations,
  validateDoorCountForWidth,
  validateDoorHinge
} from '../cabinet'
import type { HingeSide } from '../panel'
import {
  backPanel,
  bottomPanel,
  boundingSizeWithFronts,
  boxBetween,
  doorHardware,
  hingesPerDoor,
  overlayDoorPanels,
  sidePanels,
  stretcherPanels,
  FRONT_REVEAL_MM,
  type ApplianceVisual,
  type CabinetBuild
} from './parts'

// Provisional until the workshop confirms the sizes.
export const SINK_CABINET_LIMITS = {
  widthMm: { min: 500, max: 1200 },
  heightMm: { min: 400, max: 1000 },
  depthMm: { min: 500, max: 700 }
} as const
const SINK_MAX_WIDTH_MM = 560
const SINK_SIDE_MARGIN_MM = 60
const SINK_DEPTH_MM = 380
const SINK_FRONT_MARGIN_MM = 60
const SINK_RIM_HEIGHT_MM = 6
const TAP_BEHIND_SINK_MM = 30
const TAP_THICKNESS_MM = 24
const TAP_HEIGHT_MM = 280
const TAP_SPOUT_LENGTH_MM = 180

export type SinkDoorCount = 1 | 2

export const SINK_DOOR_COUNTS: readonly SinkDoorCount[] = [1, 2]

export interface SinkCabinetParams {
  readonly widthMm: number
  readonly heightMm: number
  readonly depthMm: number
  readonly doorCount: SinkDoorCount
  readonly doorHinge: HingeSide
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
    doorHinge: 'left',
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
  return [
    ...errors,
    ...validateDoorCountForWidth(params.widthMm, params.doorCount),
    ...validateDoorHinge(params.doorHinge)
  ]
}

function sinkAndTap(params: SinkCabinetParams): ApplianceVisual[] {
  const centerX = params.widthMm / 2
  const top = params.heightMm
  const halfSink = Math.min(SINK_MAX_WIDTH_MM, params.widthMm - 2 * SINK_SIDE_MARGIN_MM) / 2
  const sinkFrontZ = params.depthMm - SINK_FRONT_MARGIN_MM
  const sinkRearZ = sinkFrontZ - SINK_DEPTH_MM
  const halfTap = TAP_THICKNESS_MM / 2
  const tapZ = sinkRearZ - TAP_BEHIND_SINK_MM
  const spoutBottom = top + TAP_HEIGHT_MM - TAP_THICKNESS_MM
  return [
    {
      kind: 'sink',
      on: 'worktop',
      box: boxBetween(
        { x: centerX - halfSink, y: top, z: sinkRearZ },
        { x: centerX + halfSink, y: top + SINK_RIM_HEIGHT_MM, z: sinkFrontZ }
      )
    },
    {
      kind: 'tap',
      on: 'worktop',
      box: boxBetween(
        { x: centerX - halfTap, y: top, z: tapZ - halfTap },
        { x: centerX + halfTap, y: spoutBottom, z: tapZ + halfTap }
      )
    },
    {
      kind: 'tap',
      on: 'worktop',
      box: boxBetween(
        { x: centerX - halfTap, y: spoutBottom, z: tapZ - halfTap },
        {
          x: centerX + halfTap,
          y: top + TAP_HEIGHT_MM,
          z: tapZ - halfTap + TAP_SPOUT_LENGTH_MM
        }
      )
    }
  ]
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
    boundingSizeMm: boundingSizeWithFronts(params, true),
    appliances: sinkAndTap(params)
  }
}
