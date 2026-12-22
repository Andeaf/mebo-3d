import type { Material } from '@core/materials'
import { CARCASS_THICKNESS_MM, DOOR_THICKNESS_MM } from '@core/catalog/parts'

export type MaterialFilter = (material: Material) => boolean

const isBoardOf = (material: Material, thicknessMm: number): boolean =>
  material.category === 'board' && material.thicknessMm === thicknessMm

export const isCarcassBoard: MaterialFilter = (material) =>
  isBoardOf(material, CARCASS_THICKNESS_MM) && material.usage === undefined

export const isFrontBoard: MaterialFilter = (material) =>
  isBoardOf(material, DOOR_THICKNESS_MM) && material.usage !== 'plinth'

export const isPlinthBoard: MaterialFilter = (material) =>
  isBoardOf(material, CARCASS_THICKNESS_MM) && material.usage !== 'front'

export const isPanelBoard: MaterialFilter = (material) =>
  material.category === 'board' && material.usage !== 'plinth'

export const isEdgeBand: MaterialFilter = (material) => material.category === 'edgeband'

export const isWorktop: MaterialFilter = (material) => material.category === 'worktop'

export function shortMaterialName(material: Material): string {
  const short = material.name
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/^front\s+/i, '')
    .replace(/\s*werkblad/i, '')
    .replace(material.category === 'worktop' ? /$^/ : /\s*\d+(?:[.,]\d+)?\s*mm\b/i, '')
    .trim()
  return short === '' ? material.name : short[0].toUpperCase() + short.slice(1)
}
