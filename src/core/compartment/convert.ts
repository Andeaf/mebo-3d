import { DRAWER_SLIDE_MATERIAL_ID } from '../catalog/drawer'
import { doorHardware, hingesPerDoor, HANDLE_MATERIAL_ID, type CabinetBuild } from '../catalog/parts'
import {
  axesOf,
  clampCustomPieceSpec,
  CUSTOM_PANEL_ROLES,
  MAX_DRAWERS_PER_PIECE,
  MAX_PANELS_PER_PIECE,
  type CustomDrawerSpec,
  type CustomHardwareRow,
  type CustomPanelRole,
  type CustomPanelSpec,
  type CustomPieceSpec,
  type PanelOrientation
} from '../customPiece'
import { panelGrainAxis, turnGrain, type Panel } from '../panel'
import type { Vec3 } from '../units'
import { generateCompartmentPiece } from './generate'
import { INNER_DRAWER_SETBACK_MM, type CompartmentPieceSpec } from './spec'

export type ConversionProblem = { readonly code: 'panels' | 'drawers'; readonly max: number; readonly has: number }
export type Conversion =
  | { readonly ok: true; readonly spec: CustomPieceSpec }
  | { readonly ok: false; readonly problem: ConversionProblem }

const ORIENTATION: Readonly<Record<CustomPanelRole, PanelOrientation>> = {
  'side-left': 'yz',
  'side-right': 'yz',
  divider: 'yz',
  top: 'xz',
  bottom: 'xz',
  shelf: 'xz',
  'fixed-shelf': 'xz',
  back: 'xy',
  front: 'xy',
  door: 'xy'
}

function cornerOf({ box: { center, size } }: Panel): Vec3 {
  return { x: center.x - size.x / 2, y: center.y - size.y / 2, z: center.z - size.z / 2 }
}

function hardwareOf(panel: Panel): readonly CustomHardwareRow[] {
  return panel.role === 'door'
    ? doorHardware(1, hingesPerDoor(panel.box.size.y)).map((item) => ({ ...item, lengthMm: null }))
    : []
}

function loosePanels(panels: readonly Panel[]): readonly CustomPanelSpec[] {
  return panels.flatMap((panel) => {
    const role = CUSTOM_PANEL_ROLES.find((candidate) => candidate === panel.role)
    return role === undefined ? [] : [{ panel, role }]
  }).map(({ panel, role }, index) => {
    const orientation = ORIENTATION[role]
    const along = axesOf(orientation).length
    const turned = panelGrainAxis(panel) !== along
    const { lengthMm, widthMm, edgeBanding } = turned ? turnGrain(panel, along) : panel
    return {
      id: `panel-${index + 1}`,
      role,
      materialId: panel.materialId,
      lengthMm,
      widthMm,
      thicknessMm: panel.thicknessMm,
      edgeBanding,
      grain: turned ? 'width' : 'length',
      hinge: panel.hinge ?? null,
      hardware: hardwareOf(panel),
      orientation,
      originMm: cornerOf(panel)
    }
  })
}

function looseDrawers(spec: CompartmentPieceSpec, panels: readonly Panel[]): readonly CustomDrawerSpec[] {
  return panels
    .filter((panel) => panel.role === 'drawer-front')
    .map((front, index) => {
      const { x, y } = cornerOf(front)
      return {
        id: `drawer-${index + 1}`,
        originMm: { x, y },
        widthMm: front.box.size.x,
        heightMm: front.box.size.y,
        insetMm: front.noHandle === true ? INNER_DRAWER_SETBACK_MM : 0,
        roundSizes: true,
        frontGrain: spec.frontGrain,
        frontMaterialId: front.materialId,
        boxMaterialId: spec.carcassMaterialId,
        bottomMaterialId: spec.backMaterialId,
        edgeBandMaterialId: spec.edgeBandMaterialId
      }
    })
}

function looseHardware(
  build: CabinetBuild,
  panels: readonly CustomPanelSpec[],
  drawers: readonly CustomDrawerSpec[]
): readonly CustomHardwareRow[] {
  const owned = new Map([
    [DRAWER_SLIDE_MATERIAL_ID, drawers.length],
    [HANDLE_MATERIAL_ID, drawers.filter((drawer) => drawer.insetMm === 0).length]
  ])
  for (const { materialId, quantity } of panels.flatMap((panel) => panel.hardware)) {
    owned.set(materialId, (owned.get(materialId) ?? 0) + quantity)
  }
  return build.hardware
    .map(({ materialId, quantity, lengthMm }) => ({
      materialId,
      quantity: quantity - (owned.get(materialId) ?? 0),
      lengthMm: lengthMm ?? null
    }))
    .filter((row) => row.quantity > 0)
}

export function convertToLoosePanels(spec: CompartmentPieceSpec, frontMaterialId: string): Conversion {
  const build = generateCompartmentPiece(spec, frontMaterialId)
  const panels = loosePanels(build.panels)
  const drawers = looseDrawers(spec, build.panels)
  if (panels.length > MAX_PANELS_PER_PIECE) {
    return { ok: false, problem: { code: 'panels', max: MAX_PANELS_PER_PIECE, has: panels.length } }
  }
  if (drawers.length > MAX_DRAWERS_PER_PIECE) {
    return { ok: false, problem: { code: 'drawers', max: MAX_DRAWERS_PER_PIECE, has: drawers.length } }
  }
  return {
    ok: true,
    spec: clampCustomPieceSpec({
      name: spec.name,
      widthMm: spec.widthMm,
      heightMm: spec.heightMm,
      depthMm: spec.depthMm,
      mountingHeightMm: spec.mountingHeightMm,
      onPlinth: spec.onPlinth,
      panels,
      drawers,
      hardware: looseHardware(build, panels, drawers)
    })
  }
}
