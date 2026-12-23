import { createDefaultDesign } from '@core/catalog/registry'
import type { CabinetKind, CabinetParamsByKind } from '@core/catalog/registry'
import { createStarterSpec } from '@core/compartment/starters'
import { createEmptySettings, type CompanySettings, type FilledPricing } from '@core/companySettings'
import type { QuoteNames } from '@core/customerQuote/buildUp'
import { createEmptyQuote, type ProjectQuote } from '@core/customerQuote/types'
import { compartmentPieceOf, designFootprintSize, type CabinetDesign } from '@core/design'
import { parsePriceDatabase, type PriceDatabase } from '@core/materials'
import { createDefaultRoom } from '@core/room'
import type { PlacedCabinet, SceneDesign } from '@core/scene'
import { createDefaultWorktopSettings } from '@core/worktop'
import prices from './fixtures/quotePrices.json'

export const QUOTE_PRICES: PriceDatabase = parsePriceDatabase(prices)

export const EXAMPLE_PRICING: FilledPricing = {
  boardMarkup: 4000,
  worktopMarkup: 3000,
  hardwareMarkup: 2500,
  hourlyRateCents: 5000,
  preparationFeeCents: 30000,
  roundingCents: 1000,
  btwBasisPoints: 2100,
  validDays: 30
}

export const FILLED_SETTINGS: CompanySettings = {
  ...createEmptySettings(),
  company: {
    name: 'Voorbeeldbedrijf',
    address: 'Voorbeeldstraat 1\n0000 AA Voorbeeldstad',
    email: 'info@voorbeeld.example',
    phone: '000 000 0000',
    kvk: '00000000',
    btwNumber: 'NL000000000B00',
    iban: '',
    logo: null
  },
  pricing: EXAMPLE_PRICING,
  pricesCheckedAt: '2026-01-02T03:04:05.000Z'
}

export const TEST_NAMES: QuoteNames = {
  kinds: {
    'base-cabinet': 'Onderkast',
    'wall-cabinet': 'Bovenkast',
    'tall-cabinet': 'Kolomkast',
    'drawer-cabinet': 'Ladekast',
    'drawer-door-cabinet': 'Onderkast met lade',
    'sink-cabinet': 'Kast voor spoelbak',
    'oven-hob-cabinet': 'Kast voor oven en kookplaat',
    'dishwasher-space': 'Front voor vaatwasser',
    'fridge-column': 'Kast voor koelkast',
    'custom-piece': 'Maatwerkstuk',
    'compartment-piece': 'Maatwerkstuk'
  },
  worktop: 'Werkblad',
  plinth: 'Plint',
  installation: 'Montage',
  ownNames: new Map([['wardrobe', 'Kledingkast']])
}

const ROOM = createDefaultRoom()
const BACK = -ROOM.lengthMm / 2

export function designOf<K extends CabinetKind>(kind: K, params: Partial<CabinetParamsByKind[K]> = {}): CabinetDesign {
  const design = createDefaultDesign(kind)
  return { ...design, params: { ...design.params, ...params } } as CabinetDesign
}

export function atBack(number: number, design: CabinetDesign, leftMm: number): PlacedCabinet {
  const { widthMm, depthMm } = designFootprintSize(design)
  return {
    id: `cab-${number}`,
    design,
    positionX: leftMm + widthMm / 2,
    positionZ: BACK + depthMm / 2,
    rotationDeg: 0,
    frontMaterialId: null,
    pieceId: null
  }
}

export function kitchenScene(): SceneDesign {
  return {
    room: ROOM,
    worktop: createDefaultWorktopSettings(),
    frontMaterialId: 'front-sage-18',
    plinth: { heightMm: 100, materialId: 'plinth-dark-18' },
    cabinets: [
      atBack(1, designOf('drawer-cabinet', { widthMm: 600 }), -1300),
      atBack(2, designOf('sink-cabinet', { widthMm: 800 }), -700),
      atBack(3, designOf('dishwasher-space'), 100),
      atBack(4, designOf('base-cabinet', { widthMm: 600 }), 700),
      atBack(5, designOf('wall-cabinet', { widthMm: 600 }), -1300)
    ]
  }
}

export function kitchenQuote(): ProjectQuote {
  return {
    ...createEmptyQuote(),
    customer: { name: 'Testklant', address: 'Teststraat 2', email: 'klant@voorbeeld.example' },
    installation: { type: 'hours', hundredths: 600 },
    extras: [
      { id: 'extra-1', description: 'Vaatwasser', cents: 48000, withMarkup: true },
      { id: 'extra-2', description: 'Ledverlichting', cents: 12500, withMarkup: false }
    ],
    suppliedAppliances: ['dishwasher']
  }
}

export function wardrobeScene(): SceneDesign {
  return {
    ...kitchenScene(),
    frontMaterialId: 'melamine-white-18',
    cabinets: [
      {
        ...atBack(1, compartmentPieceOf(createStarterSpec('wardrobe', 'Wardrobe')), -900),
        pieceId: 'piece-1'
      }
    ]
  }
}
