import { HANDLE_MATERIAL_ID, type CabinetBuild } from '../catalog/parts'
import { BRACKET_MATERIAL_ID } from '../catalog/wallCabinet'
import type { Panel, PanelRole } from '../panel'
import type { Box3 } from '../units'

export type FrontMotion = 'hinge-left' | 'hinge-right' | 'slide' | 'fixed'

export interface FrontVisual {
  readonly panelId: string
  readonly motion: FrontMotion
  readonly handle: Box3 | null
}

export const FRONT_ROLES: readonly PanelRole[] = ['door', 'front', 'drawer-front']

// Provisional until the company's real list arrives.
const HANDLE_LENGTH_MM = 160
const HANDLE_BAR_MM = 12
const HANDLE_PROJECTION_MM = 28
const HANDLE_EDGE_INSET_MM = 40
const HANDLE_REACH_HEIGHT_MM = 1050

interface Span {
  readonly from: number
  readonly to: number
}

function spanOf(panel: Panel, axis: 'x' | 'y' | 'z'): Span {
  const half = panel.box.size[axis] / 2
  return { from: panel.box.center[axis] - half, to: panel.box.center[axis] + half }
}

function overlaps(a: Span, b: Span): boolean {
  return Math.min(a.to, b.to) - Math.max(a.from, b.from) > 0
}

function handleLengthMm(availableMm: number): number {
  return Math.min(HANDLE_LENGTH_MM, availableMm / 2)
}

function insetMm(availableMm: number, handleMm: number): number {
  return Math.min(HANDLE_EDGE_INSET_MM + handleMm / 2, availableMm / 2)
}

function handleOn(panel: Panel, x: number, y: number, width: number, height: number): Box3 {
  return {
    center: { x, y, z: spanOf(panel, 'z').to + HANDLE_PROJECTION_MM / 2 },
    size: { x: width, y: height, z: HANDLE_PROJECTION_MM }
  }
}

function horizontalHandle(panel: Panel): Box3 {
  const height = Math.min(HANDLE_BAR_MM, panel.box.size.y / 2)
  return handleOn(
    panel,
    panel.box.center.x,
    spanOf(panel, 'y').to - insetMm(panel.box.size.y, height),
    handleLengthMm(panel.box.size.x),
    height
  )
}

function doorHandle(panel: Panel, motion: 'hinge-left' | 'hinge-right', hangs: boolean): Box3 {
  const xs = spanOf(panel, 'x')
  const ys = spanOf(panel, 'y')
  const width = Math.min(HANDLE_BAR_MM, panel.box.size.x / 2)
  const height = handleLengthMm(panel.box.size.y)
  const insetX = insetMm(panel.box.size.x, width)
  const insetY = insetMm(panel.box.size.y, height)
  const lowest = ys.from + insetY
  const highest = ys.to - insetY
  const y = hangs ? lowest : Math.max(lowest, Math.min(highest, HANDLE_REACH_HEIGHT_MM))
  return handleOn(panel, motion === 'hinge-left' ? xs.to - insetX : xs.from + insetX, y, width, height)
}

function doorMotion(door: Panel, doors: readonly Panel[]): 'hinge-left' | 'hinge-right' {
  if (door.hinge !== undefined) {
    return door.hinge === 'left' ? 'hinge-left' : 'hinge-right'
  }
  const hasLeftNeighbour = doors.some(
    (other) =>
      other.box.center.x < door.box.center.x && overlaps(spanOf(other, 'y'), spanOf(door, 'y'))
  )
  return hasLeftNeighbour ? 'hinge-right' : 'hinge-left'
}

function facesForward(panel: Panel): boolean {
  const { x, y, z } = panel.box.size
  return z <= x && z <= y
}

export function describeFronts(build: CabinetBuild): readonly FrontVisual[] {
  const fronts = build.panels.filter((panel) => FRONT_ROLES.includes(panel.role))
  const doors = fronts.filter((panel) => panel.role === 'door')
  const hangs = build.hardware.some((item) => item.materialId === BRACKET_MATERIAL_ID)
  const priced = build.hardware
    .filter((item) => item.materialId === HANDLE_MATERIAL_ID)
    .reduce((total, item) => total + item.quantity, 0)
  let forPlainFronts = priced - fronts.filter((panel) => panel.role !== 'front' && panel.noHandle !== true).length

  return fronts.map((panel): FrontVisual => {
    if (panel.role === 'drawer-front') {
      return { panelId: panel.id, motion: 'slide', handle: panel.noHandle === true ? null : horizontalHandle(panel) }
    }
    if (panel.role === 'door') {
      const motion = doorMotion(panel, doors)
      return { panelId: panel.id, motion, handle: doorHandle(panel, motion, hangs) }
    }
    if (forPlainFronts < 1 || !facesForward(panel)) {
      return { panelId: panel.id, motion: 'fixed', handle: null }
    }
    forPlainFronts -= 1
    return { panelId: panel.id, motion: 'fixed', handle: horizontalHandle(panel) }
  })
}
