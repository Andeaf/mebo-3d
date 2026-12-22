/**
 * `worktop` is its own category on purpose: the worktop picker offers only
 * worktop materials, the carcass pickers never offer a 38 mm top as a panel
 * board, the price panel gives worktops their own block, and — the seam for
 * the company's real prices — only the slab pricing honours a material's
 * `priceUnit` (the cutting-list engine prices every board line as m²), so a
 * per-metre worktop must never be reachable as a panel board.
 */
export type MaterialCategory = 'board' | 'edgeband' | 'hardware' | 'worktop'

export type MaterialUsage = 'front' | 'plinth'

export type MaterialTexture = 'wood'

export type PriceUnit = 'm2' | 'm' | 'piece'

export interface Material {
  readonly id: string
  readonly name: string
  readonly category: MaterialCategory
  readonly priceUnit: PriceUnit
  readonly pricePerUnitEur: number
  /** Boards, edge banding and worktops only. */
  readonly thicknessMm?: number
  /** Optional rendering hint (hex color); the core itself never renders. */
  readonly color?: string
  readonly usage?: MaterialUsage
  readonly example?: boolean
  readonly texture?: MaterialTexture
}

export interface PriceDatabase {
  readonly materials: readonly Material[]
}

export function findMaterial(db: PriceDatabase, id: string): Material | undefined {
  return db.materials.find((material) => material.id === id)
}

/** Every category, in the order the price panel lists them. */
export const MATERIAL_CATEGORIES: readonly MaterialCategory[] = [
  'board',
  'edgeband',
  'hardware',
  'worktop'
]
const MATERIAL_USAGES: readonly MaterialUsage[] = ['front', 'plinth']
const MATERIAL_TEXTURES: readonly MaterialTexture[] = ['wood']
const PRICE_UNITS: readonly PriceUnit[] = ['m2', 'm', 'piece']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseMaterial(raw: unknown, index: number): Material {
  if (!isRecord(raw)) {
    throw new Error(`materials[${index}] is not an object`)
  }
  const { id, name, category, priceUnit, pricePerUnitEur, thicknessMm, color, usage, example, texture } =
    raw
  if (typeof id !== 'string' || id.length === 0) {
    throw new Error(`materials[${index}].id must be a non-empty string`)
  }
  if (typeof name !== 'string' || name.length === 0) {
    throw new Error(`materials[${index}].name must be a non-empty string`)
  }
  if (typeof category !== 'string' || !MATERIAL_CATEGORIES.includes(category as MaterialCategory)) {
    throw new Error(`materials[${index}].category must be one of: ${MATERIAL_CATEGORIES.join(', ')}`)
  }
  if (typeof priceUnit !== 'string' || !PRICE_UNITS.includes(priceUnit as PriceUnit)) {
    throw new Error(`materials[${index}].priceUnit must be one of: ${PRICE_UNITS.join(', ')}`)
  }
  if (typeof pricePerUnitEur !== 'number' || !Number.isFinite(pricePerUnitEur) || pricePerUnitEur < 0) {
    throw new Error(`materials[${index}].pricePerUnitEur must be a non-negative number`)
  }
  if (thicknessMm !== undefined && (typeof thicknessMm !== 'number' || thicknessMm <= 0)) {
    throw new Error(`materials[${index}].thicknessMm must be a positive number when present`)
  }
  if (color !== undefined && typeof color !== 'string') {
    throw new Error(`materials[${index}].color must be a string when present`)
  }
  if (usage !== undefined && !MATERIAL_USAGES.includes(usage as MaterialUsage)) {
    throw new Error(`materials[${index}].usage must be one of: ${MATERIAL_USAGES.join(', ')}`)
  }
  if (example !== undefined && typeof example !== 'boolean') {
    throw new Error(`materials[${index}].example must be true or false when present`)
  }
  if (texture !== undefined && !MATERIAL_TEXTURES.includes(texture as MaterialTexture)) {
    throw new Error(`materials[${index}].texture must be one of: ${MATERIAL_TEXTURES.join(', ')}`)
  }
  return {
    id,
    name,
    category: category as MaterialCategory,
    priceUnit: priceUnit as PriceUnit,
    pricePerUnitEur,
    ...(thicknessMm !== undefined ? { thicknessMm } : {}),
    ...(color !== undefined ? { color } : {}),
    ...(usage !== undefined ? { usage: usage as MaterialUsage } : {}),
    ...(example !== undefined ? { example } : {}),
    ...(texture !== undefined ? { texture: texture as MaterialTexture } : {})
  }
}

/** Validates untrusted JSON (from data/materials.json) into a typed PriceDatabase. */
export function parsePriceDatabase(raw: unknown): PriceDatabase {
  if (!isRecord(raw) || !Array.isArray(raw.materials)) {
    throw new Error('price database must be an object with a "materials" array')
  }
  const materials = raw.materials.map((entry, index) => parseMaterial(entry, index))
  const seen = new Set<string>()
  for (const material of materials) {
    if (seen.has(material.id)) {
      throw new Error(`duplicate material id "${material.id}"`)
    }
    seen.add(material.id)
  }
  return { materials }
}
