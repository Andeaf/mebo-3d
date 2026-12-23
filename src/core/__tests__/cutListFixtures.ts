import { readFileSync } from 'node:fs'
import { designFootprintSize, isPieceDesign, type CabinetDesign } from '@core/design'
import { parsePriceDatabase, type PriceDatabase } from '@core/materials'
import type { CutListLabels } from '@core/cutList/tables'
import { CUT_PARTS, type CutPart } from '@core/cutList/cutList'
import { createDefaultRoom } from '@core/room'
import type { SceneDesign } from '@core/scene'
import { createDefaultWorktopSettings } from '@core/worktop'

export const SHIPPED: PriceDatabase = parsePriceDatabase(
  JSON.parse(readFileSync('data/materials.json', 'utf-8'))
)

export function sceneInARow(
  designs: readonly CabinetDesign[],
  overrides: Partial<SceneDesign> = {}
): SceneDesign {
  let left = 0
  return {
    room: createDefaultRoom(),
    worktop: createDefaultWorktopSettings(),
    frontMaterialId: 'front-oak-18',
    plinth: { heightMm: 100, materialId: 'plinth-dark-18' },
    ...overrides,
    cabinets: designs.map((design, index) => {
      const { widthMm, depthMm } = designFootprintSize(design)
      const placed = {
        id: `cab-${index + 1}`,
        design,
        positionX: left + widthMm / 2,
        positionZ: depthMm / 2,
        rotationDeg: 0 as const,
        frontMaterialId: null, pieceId: isPieceDesign(design) ? `2026-12-23T08:00:00.000Z/cab-${index + 1}` : null
      }
      left += widthMm
      return placed
    })
  }
}

export const LABELS: CutListLabels = {
  partsPerCabinet: 'Onderdelen per kast',
  partsCombined: 'Onderdelen samengevoegd',
  worktops: 'Werkbladen',
  hardware: 'Beslag',
  cabinet: 'Kast',
  part: 'Onderdeel',
  quantity: 'Aantal',
  length: 'Lengte (mm)',
  width: 'Breedte (mm)',
  depth: 'Diepte (mm)',
  thickness: 'Dikte (mm)',
  material: 'Materiaal',
  edgeBand: 'Kantenband',
  name: 'Naam',
  unit: 'Eenheid',
  cutLength: 'Zaaglengte (mm)',
  alongLength: 'L',
  alongWidth: 'B',
  parts: Object.fromEntries(CUT_PARTS.map((part) => [part, part])) as Record<CutPart, string>,
  units: { m2: 'm²', m: 'm', piece: 'st' },
  kindName: (kind) => kind
}
