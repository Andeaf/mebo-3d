import { clampToLimit, limitViolations } from './cabinet'

export interface PlinthSettings {
  readonly heightMm: number
  readonly materialId: string
}

// Provisional until the company's real list arrives.
export const PLINTH_LIMITS = {
  heightMm: { min: 0, max: 200 }
} as const
export const PLINTH_SETBACK_MM = 50
export const PLINTH_THICKNESS_MM = 18

export const DEFAULT_PLINTH_HEIGHT_MM = 100
export const DEFAULT_PLINTH_MATERIAL_ID = 'melamine-white-18'

export function createDefaultPlinthSettings(): PlinthSettings {
  return { heightMm: DEFAULT_PLINTH_HEIGHT_MM, materialId: DEFAULT_PLINTH_MATERIAL_ID }
}

export function clampPlinthSettings(settings: PlinthSettings): PlinthSettings {
  return {
    heightMm: clampToLimit(settings.heightMm, PLINTH_LIMITS.heightMm),
    materialId: settings.materialId
  }
}

export function validatePlinthSettings(settings: PlinthSettings): string[] {
  return limitViolations([['heightMm', settings.heightMm, PLINTH_LIMITS.heightMm]])
}
