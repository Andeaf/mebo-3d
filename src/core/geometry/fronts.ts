import type { CabinetBuild } from '../catalog/parts'
import type { PanelRole } from '../panel'
import type { Box3 } from '../units'

export type FrontMotion = 'hinge-left' | 'hinge-right' | 'slide' | 'fixed'

export interface FrontVisual {
  readonly panelId: string
  readonly motion: FrontMotion
  readonly handle: Box3 | null
}

export const FRONT_ROLES: readonly PanelRole[] = ['door', 'front', 'drawer-front']

export function describeFronts(build: CabinetBuild): readonly FrontVisual[] {
  return build.panels
    .filter((panel) => FRONT_ROLES.includes(panel.role))
    .map((panel) => ({ panelId: panel.id, motion: 'fixed', handle: null }))
}
