import type { ApplianceKind } from '../catalog/parts'
import type { FilledPricing } from '../companySettings'
import {
  designFootprintSize,
  designOwnName,
  designVerticalExtent,
  generateCabinet,
  type DesignKind
} from '../design'
import { findMaterial, type PriceDatabase } from '../materials'
import type { PanelRole } from '../panel'
import { effectiveFrontMaterialId, type PlacedCabinet, type SceneDesign } from '../scene'
import { quoteForScene, type SceneQuote } from '../scenePricing'
import { centsOf, divide, divideInProportion, roundToStep, share, withMarkup } from './cents'
import { numberOf, quoteGroups } from './order'
import type { CustomerAmounts, NotIncluded, ProjectQuote } from './types'

export interface QuoteNames {
  readonly kinds: Readonly<Record<DesignKind, string>>
  readonly worktop: string
  readonly plinth: string
  readonly installation: string
  readonly ownNames: ReadonlyMap<string, string>
}

export interface CostCents {
  readonly board: number
  readonly hardware: number
  readonly worktop: number
}

export interface BuildUpLine {
  readonly key: string
  readonly kind: 'cabinet' | 'worktop' | 'plinth' | 'installation' | 'extra'
  readonly cabinetId: string | null
  readonly name: string
  readonly size: string
  readonly material: string
  readonly cost: CostCents | null
  readonly costCents: number
  readonly markedUpCents: number
  readonly feeCents: number
  readonly exactCents: number
  readonly customerCents: number
}

export interface BuildUpQuote {
  readonly lines: readonly BuildUpLine[]
  readonly notIncluded: readonly NotIncluded[]
  readonly costCents: number
  readonly markupCents: number
  readonly extrasMarkupCents: number
  readonly feeCents: number
  readonly roundingCents: number
  readonly exclCents: number
  readonly btwBasisPoints: number
  readonly btwCents: number
  readonly inclCents: number
}

export interface UnknownMaterial {
  readonly materialId: string
  readonly cabinetNames: readonly string[]
}

export type BuildUpResult =
  | { readonly status: 'ready'; readonly buildUp: BuildUpQuote; readonly exampleMaterials: readonly string[] }
  | { readonly status: 'no-cabinets' }
  | { readonly status: 'unknown-materials'; readonly materials: readonly UnknownMaterial[] }

interface Furniture {
  readonly key: string
  readonly kind: 'cabinet' | 'worktop' | 'plinth'
  readonly cabinetId: string | null
  readonly name: string
  readonly size: string
  readonly material: string
  readonly exact: CostCents
}

const APPLIANCES: readonly ApplianceKind[] = ['sink', 'tap', 'oven', 'hob', 'fridge', 'dishwasher']
const FRONT_ROLES: readonly PanelRole[] = ['door', 'front', 'drawer-front']
const EXAMPLE_MARK = /\s*\((?:voorbeeldprijs|example price|preț (?:de )?exemplu|exemplu)\)/gi
const PARTS = ['board', 'hardware', 'worktop'] as const

export function customerMaterialName(name: string): string {
  return name.replace(EXAMPLE_MARK, '').trim()
}

export function quoteNameOf(placed: Pick<PlacedCabinet, 'design'>, names: QuoteNames): string {
  const own = designOwnName(placed.design)?.trim() ?? ''
  return own === '' ? names.kinds[placed.design.kind] : (names.ownNames.get(own.toLowerCase()) ?? own)
}

function materialNames(db: PriceDatabase, ids: readonly string[]): string {
  const known = [...new Set(ids)].map((id) => customerMaterialName(findMaterial(db, id)?.name ?? ''))
  return [...new Set(known)].filter((name) => name !== '').join(', ')
}

const sizeText = (...sizes: readonly number[]): string => sizes.map(Math.round).join(' × ')

function cabinetFurniture(
  scene: SceneDesign,
  db: PriceDatabase,
  quote: SceneQuote,
  names: QuoteNames
): readonly Furniture[] {
  const quotes = new Map(quote.cabinets.map((entry) => [entry.cabinetId, entry.quote]))
  return quoteGroups(scene)
    .flatMap(({ cabinets }) => cabinets)
    .map((placed) => {
      const subtotals = quotes.get(placed.id)?.subtotalsEur
      const footprint = designFootprintSize(placed.design)
      const { bottomMm, topMm } = designVerticalExtent(placed.design)
      const { panels } = generateCabinet(placed.design, effectiveFrontMaterialId(scene, placed))
      const fronts = panels.filter(({ role }) => FRONT_ROLES.includes(role))
      const onlyFronts = panels.length > 0 && fronts.length === panels.length
      return {
        key: placed.id,
        kind: 'cabinet',
        cabinetId: placed.id,
        name: quoteNameOf(placed, names),
        size: sizeText(footprint.widthMm, topMm - bottomMm, ...(onlyFronts ? [] : [footprint.depthMm])),
        material: materialNames(db, fronts.map(({ materialId }) => materialId)),
        exact: {
          board: (subtotals?.board ?? 0) + (subtotals?.edgeband ?? 0),
          hardware: subtotals?.hardware ?? 0,
          worktop: subtotals?.worktop ?? 0
        }
      }
    })
}

function rowFurniture(db: PriceDatabase, quote: SceneQuote, names: QuoteNames): readonly Furniture[] {
  const { worktops, plinths } = quote
  const rows: Furniture[] = []
  if (worktops.length > 0) {
    rows.push({
      key: 'worktop',
      kind: 'worktop',
      cabinetId: null,
      name: names.worktop,
      size: worktops.map(({ lengthMm, depthMm }) => sizeText(lengthMm, depthMm)).join(' + '),
      material: materialNames(db, worktops.map(({ materialId }) => materialId)),
      exact: { board: 0, hardware: 0, worktop: worktops.reduce((sum, { totalEur }) => sum + totalEur, 0) }
    })
  }
  if (plinths.length > 0) {
    rows.push({
      key: 'plinth',
      kind: 'plinth',
      cabinetId: null,
      name: names.plinth,
      size: sizeText(plinths.reduce((sum, { lengthMm }) => sum + lengthMm, 0), plinths[0].heightMm),
      material: materialNames(db, plinths.map(({ materialId }) => materialId)),
      exact: { board: quote.plinthSubtotalEur, hardware: 0, worktop: 0 }
    })
  }
  return rows
}

function inCabinetOrder(scene: SceneDesign, furniture: readonly Furniture[]): readonly Furniture[] {
  const numbers = new Map(scene.cabinets.map((placed) => [placed.id, numberOf(placed)]))
  const place = ({ key, kind }: Furniture): number =>
    kind === 'cabinet' ? (numbers.get(key) ?? 0) : Number.MAX_SAFE_INTEGER - (kind === 'worktop' ? 1 : 0)
  return [...furniture].sort((a, b) => place(a) - place(b))
}

function pricedFurniture(
  furniture: readonly Furniture[],
  totalEur: number,
  pricing: FilledPricing
): ReadonlyMap<string, BuildUpLine> {
  const cells = divide(
    centsOf(totalEur),
    furniture.flatMap(({ exact }) => PARTS.map((part) => exact[part] * 100))
  )
  const costs = furniture.map((_line, index) => {
    const [board, hardware, worktop] = cells.slice(index * PARTS.length, (index + 1) * PARTS.length)
    return { board, hardware, worktop }
  })
  const markedUp = costs.map(
    ({ board, hardware, worktop }) =>
      withMarkup(board, pricing.boardMarkup) +
      withMarkup(hardware, pricing.hardwareMarkup) +
      withMarkup(worktop, pricing.worktopMarkup)
  )
  const fees = divideInProportion(pricing.preparationFeeCents, markedUp)
  return new Map(
    furniture.map(({ key, kind, cabinetId, name, size, material }, index) => {
      const cost = costs[index]
      const exactCents = markedUp[index] + fees[index]
      return [
        key,
        {
          key,
          kind,
          cabinetId,
          name,
          size,
          material,
          cost,
          costCents: cost.board + cost.hardware + cost.worktop,
          markedUpCents: markedUp[index],
          feeCents: fees[index],
          exactCents,
          customerCents: roundToStep(exactCents, pricing.roundingCents)
        }
      ]
    })
  )
}

function addedLine(
  line: Pick<BuildUpLine, 'key' | 'kind' | 'name' | 'costCents'>,
  exactCents: number,
  step: number | null
): BuildUpLine {
  return {
    ...line,
    cabinetId: null,
    size: '',
    material: '',
    cost: null,
    markedUpCents: exactCents,
    feeCents: 0,
    exactCents,
    customerCents: step === null || exactCents === 0 ? exactCents : roundToStep(exactCents, step)
  }
}

function installationLines(
  { installation }: ProjectQuote,
  pricing: FilledPricing,
  name: string
): readonly BuildUpLine[] {
  const line = { key: 'installation', kind: 'installation', name } as const
  switch (installation.type) {
    case 'none':
      return []
    case 'amount':
      return [addedLine({ ...line, costCents: installation.cents }, installation.cents, null)]
    case 'hours': {
      if (installation.hundredths === 0) {
        return []
      }
      const exact = Math.floor((installation.hundredths * pricing.hourlyRateCents + 50) / 100)
      return [addedLine({ ...line, costCents: exact }, exact, pricing.roundingCents)]
    }
  }
}

function extraLines({ extras }: ProjectQuote, pricing: FilledPricing): readonly BuildUpLine[] {
  return extras.map(({ id, description, cents, withMarkup: marked }) =>
    addedLine(
      { key: id, kind: 'extra', name: description, costCents: cents },
      marked ? withMarkup(cents, pricing.hardwareMarkup) : cents,
      marked ? pricing.roundingCents : null
    )
  )
}

function unknownMaterials(scene: SceneDesign, quote: SceneQuote, names: QuoteNames): readonly UnknownMaterial[] {
  return quote.missingMaterialIds.map((materialId) => ({
    materialId,
    cabinetNames: quote.cabinets
      .filter((entry) => entry.quote.missingMaterialIds.includes(materialId))
      .flatMap(({ cabinetId }) => scene.cabinets.filter(({ id }) => id === cabinetId))
      .map((placed) => quoteNameOf(placed, names))
  }))
}

function exampleMaterials(db: PriceDatabase, quote: SceneQuote): readonly string[] {
  const used = [...quote.materialTotals, ...quote.worktops, ...quote.plinths].map(({ materialId }) => materialId)
  return [...new Set(used)]
    .map((id) => findMaterial(db, id))
    .flatMap((material) => (material?.example === true ? [customerMaterialName(material.name)] : []))
}

export function drawnAppliances(scene: SceneDesign): readonly ApplianceKind[] {
  const drawn = new Set(
    scene.cabinets.flatMap((placed) =>
      (generateCabinet(placed.design, effectiveFrontMaterialId(scene, placed)).appliances ?? []).map(({ kind }) => kind)
    )
  )
  return APPLIANCES.filter((kind) => drawn.has(kind))
}

export function buildUpQuote(
  scene: SceneDesign,
  db: PriceDatabase,
  quote: ProjectQuote,
  pricing: FilledPricing,
  names: QuoteNames
): BuildUpResult {
  if (scene.cabinets.length === 0) {
    return { status: 'no-cabinets' }
  }
  const priced = quoteForScene(scene, db)
  if (priced.missingMaterialIds.length > 0) {
    return { status: 'unknown-materials', materials: unknownMaterials(scene, priced, names) }
  }
  const furniture = [...cabinetFurniture(scene, db, priced, names), ...rowFurniture(db, priced, names)]
  const byKey = pricedFurniture(inCabinetOrder(scene, furniture), priced.totalEur, pricing)
  const furnitureLines = furniture.flatMap(({ key }) => byKey.get(key) ?? [])
  const lines = [
    ...furnitureLines,
    ...installationLines(quote, pricing, names.installation),
    ...extraLines(quote, pricing)
  ]
  const sum = (read: (line: BuildUpLine) => number): number => lines.reduce((total, line) => total + read(line), 0)
  const markupOf = (some: readonly BuildUpLine[]): number =>
    some.reduce((total, { markedUpCents, costCents }) => total + markedUpCents - costCents, 0)
  const exclCents = sum(({ customerCents }) => customerCents)
  const btwCents = share(exclCents, pricing.btwBasisPoints)
  const supplied = new Set<NotIncluded>(quote.suppliedAppliances)
  const notIncluded: readonly NotIncluded[] = [
    ...drawnAppliances(scene).filter((kind) => !supplied.has(kind)),
    ...(lines.every(({ kind }) => kind !== 'installation') ? (['installation'] as const) : [])
  ]
  return {
    status: 'ready',
    exampleMaterials: exampleMaterials(db, priced),
    buildUp: {
      lines,
      notIncluded,
      costCents: furnitureLines.reduce((total, { costCents }) => total + costCents, 0),
      markupCents: markupOf(furnitureLines),
      extrasMarkupCents: markupOf(lines) - markupOf(furnitureLines),
      feeCents: sum(({ feeCents }) => feeCents),
      roundingCents: sum(({ customerCents, exactCents }) => customerCents - exactCents),
      exclCents,
      btwBasisPoints: pricing.btwBasisPoints,
      btwCents,
      inclCents: exclCents + btwCents
    }
  }
}

export function customerQuoteOf(buildUp: BuildUpQuote, presentation: ProjectQuote['presentation']): CustomerAmounts {
  return {
    presentation,
    lines: buildUp.lines.map(({ key, name, size, material, customerCents }) => ({
      key,
      name,
      size,
      material,
      cents: presentation === 'per-line' ? customerCents : null
    })),
    notIncluded: [...buildUp.notIncluded],
    exclCents: buildUp.exclCents,
    btwBasisPoints: buildUp.btwBasisPoints,
    btwCents: buildUp.btwCents,
    inclCents: buildUp.inclCents
  }
}
