import { createStarterSpec } from '@core/compartment/starters'
import { quoteOutcome } from '@core/customerQuote/outcome'
import type { ProjectQuote } from '@core/customerQuote/types'
import { newVersion } from '@core/customerQuote/versions'
import { compartmentPieceOf, designFootprintSize, generateCabinet, type CabinetDesign } from '@core/design'
import type { PriceDatabase } from '@core/materials'
import type { QuoteDocument } from '@core/quoteDocument/types'
import { effectiveFrontMaterialId, type PlacedCabinet, type SceneDesign } from '@core/scene'
import { designOf, FILLED_SETTINGS, kitchenQuote, kitchenScene, QUOTE_PRICES, TEST_NAMES } from './quoteFixtures'

export const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

type Wall = 'back' | 'left' | 'right'

export function atWall(
  scene: Pick<SceneDesign, 'room'>,
  wall: Wall,
  number: number,
  design: CabinetDesign,
  leftMm: number
): PlacedCabinet {
  const { widthMm, depthMm } = designFootprintSize(design)
  const along = leftMm + widthMm / 2
  const { room } = scene
  const pose = {
    back: { positionX: along - room.widthMm / 2, positionZ: -room.lengthMm / 2 + depthMm / 2, rotationDeg: 0 },
    left: { positionX: -room.widthMm / 2 + depthMm / 2, positionZ: room.lengthMm / 2 - along, rotationDeg: 90 },
    right: { positionX: room.widthMm / 2 - depthMm / 2, positionZ: -room.lengthMm / 2 + along, rotationDeg: 270 }
  } as const
  return { id: `cab-${number}`, design, frontMaterialId: null, pieceId: null, ...pose[wall] }
}

export function bigKitchenScene(): SceneDesign {
  const scene = { ...kitchenScene(), room: { widthMm: 10_000, lengthMm: 6000, wallHeightMm: 2600 } }
  const cabinets: PlacedCabinet[] = []
  const row = (wall: Wall, from: number, designs: readonly CabinetDesign[]): void => {
    let left = from
    for (const design of designs) {
      cabinets.push(atWall(scene, wall, cabinets.length + 1, design, left))
      left += designFootprintSize(design).widthMm
    }
  }
  const narrow = designOf('base-cabinet', { widthMm: 300, doorCount: 1 })
  row('back', 700, [
    ...Array.from({ length: 8 }, () => narrow),
    designOf('sink-cabinet', { widthMm: 800 }),
    designOf('oven-hob-cabinet'),
    designOf('drawer-cabinet', { widthMm: 600 }),
    designOf('drawer-door-cabinet', { widthMm: 900, doorCount: 2 }),
    designOf('fridge-column')
  ])
  row('back', 700, Array.from({ length: 9 }, () => designOf('wall-cabinet', { widthMm: 300, doorCount: 1 })))
  row('left', 0, [designOf('tall-cabinet', { widthMm: 600, doorCount: 1 }), ...Array.from({ length: 3 }, () => narrow)])
  row('right', 700, Array.from({ length: 4 }, () => designOf('base-cabinet', { widthMm: 900, doorCount: 2 })))
  return { ...scene, cabinets }
}

export function freeStandingScene(): SceneDesign {
  const scene = kitchenScene()
  const island = (number: number, z: number): PlacedCabinet => ({
    ...atWall(scene, 'back', number, designOf('base-cabinet', { widthMm: 600 }), 1000),
    positionZ: z
  })
  return { ...scene, cabinets: [island(1, -200), island(2, 700)] }
}

export function openPieceScene(): SceneDesign {
  const scene = kitchenScene()
  return {
    ...scene,
    cabinets: [atWall(scene, 'back', 1, compartmentPieceOf(createStarterSpec('wardrobe', 'Wardrobe')), 100)]
  }
}

interface Sample {
  readonly scene?: SceneDesign
  readonly prices?: PriceDatabase
  readonly quote?: Partial<ProjectQuote>
  readonly document?: Partial<QuoteDocument>
  readonly version?: Partial<QuoteDocument['quote']>
}

export const EXAMPLE_PRICES: PriceDatabase = {
  ...QUOTE_PRICES,
  materials: QUOTE_PRICES.materials.map((material) => ({
    ...material,
    name: `${material.name} (voorbeeldprijs)`,
    example: true
  }))
}

export function sampleDocument({ scene = kitchenScene(), prices = QUOTE_PRICES, quote = {}, document = {}, version = {} }: Sample = {}): QuoteDocument {
  const whole = { ...kitchenQuote(), title: 'Keuken voor het voorbeeldhuis', ...quote }
  const { customer } = quoteOutcome(scene, prices, whole, FILLED_SETTINGS, TEST_NAMES)
  if (customer === null) {
    throw new Error('no quote')
  }
  const { savedAt: _savedAt, designPrint: _designPrint, ...saved } = newVersion(whole, customer, scene, {
    number: '2026-014',
    date: '2026-12-23',
    validDays: 30,
    savedAt: '2026-12-23T10:00:00.000Z',
    concept: false
  })
  return {
    company: FILLED_SETTINGS.company,
    texts: { payment: 'Betaling in overleg.', delivery: 'Levering in overleg.', notIncluded: 'Stucwerk en schilderwerk.' },
    scene,
    picture: PIXEL,
    ...document,
    quote: { ...saved, ...version }
  }
}

export function materialIdsOf(scene: SceneDesign): readonly string[] {
  return [
    ...new Set([
      scene.frontMaterialId,
      scene.worktop.materialId,
      scene.plinth.materialId,
      ...scene.cabinets.flatMap((placed) => {
        const { panels, hardware } = generateCabinet(placed.design, effectiveFrontMaterialId(scene, placed))
        return [
          ...panels.flatMap(({ materialId, edgeBanding }) => [materialId, edgeBanding?.materialId ?? materialId]),
          ...hardware.map(({ materialId }) => materialId)
        ]
      })
    ])
  ]
}
