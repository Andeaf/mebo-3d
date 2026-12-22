import type { CabinetBuild } from '../catalog/parts'
import { designOwnName, generateCabinet, type DesignKind } from '../design'
import { findMaterial, type PriceDatabase, type PriceUnit } from '../materials'
import { panelEdgeBandingLengthMm, type Panel, type PanelRole } from '../panel'
import { PLINTH_THICKNESS_MM } from '../plinth'
import { computePlinths } from '../plinthLayout'
import {
  cabinetNumberOf,
  effectiveFrontMaterialId,
  type PlacedCabinet,
  type SceneDesign
} from '../scene'
import { MM_PER_METER } from '../units'
import { worktopThicknessMm } from '../worktop'
import { computeWorktops } from '../worktopLayout'

export const CUT_PARTS = [
  'side',
  'bottom',
  'top',
  'stretcher',
  'back',
  'divider',
  'fixed-shelf',
  'shelf',
  'door',
  'front',
  'drawer-front',
  'drawer-box-side',
  'drawer-box-front',
  'drawer-box-back',
  'drawer-box-bottom',
  'plinth'
] as const

export type CutPart = (typeof CUT_PARTS)[number]

const PART_OF_ROLE: Readonly<Record<PanelRole, CutPart>> = {
  'side-left': 'side',
  'side-right': 'side',
  bottom: 'bottom',
  top: 'top',
  'stretcher-front': 'stretcher',
  'stretcher-back': 'stretcher',
  back: 'back',
  shelf: 'shelf',
  'fixed-shelf': 'fixed-shelf',
  divider: 'divider',
  door: 'door',
  front: 'front',
  'drawer-front': 'drawer-front',
  'drawer-box-side': 'drawer-box-side',
  'drawer-box-front': 'drawer-box-front',
  'drawer-box-back': 'drawer-box-back',
  'drawer-box-bottom': 'drawer-box-bottom'
}

export interface CabinetRef {
  readonly id: string
  readonly number: number
  readonly name: string | null
  readonly kind: DesignKind
}

export interface CutBand {
  readonly materialId: string
  readonly materialName: string
  readonly alongLength: number
  readonly alongWidth: number
}

export interface CutRow {
  readonly cabinets: readonly CabinetRef[]
  readonly part: CutPart
  readonly quantity: number
  readonly lengthMm: number
  readonly widthMm: number
  readonly thicknessMm: number
  readonly materialId: string
  readonly materialName: string
  readonly band: CutBand | null
}

export interface WorktopRow {
  readonly cabinets: readonly CabinetRef[]
  readonly lengthMm: number
  readonly depthMm: number
  readonly thicknessMm: number
  readonly materialId: string
  readonly materialName: string
}

export interface HardwareRow {
  readonly materialId: string
  readonly materialName: string
  readonly quantity: number
  readonly unit: PriceUnit
  readonly cutLengthMm: number | null
}

export interface CutList {
  readonly perCabinet: readonly CutRow[]
  readonly combined: readonly CutRow[]
  readonly worktops: readonly WorktopRow[]
  readonly hardware: readonly HardwareRow[]
}

export type BuildOf = (placed: PlacedCabinet) => CabinetBuild

type NameOf = (materialId: string) => string

export function roundTo(value: number, decimals: 1 | 2): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

export function materialListName(db: PriceDatabase, materialId: string): string {
  const material = findMaterial(db, materialId)
  if (material === undefined) {
    return materialId
  }
  const short = material.example === true ? material.name.replace(/\s*\([^()]*\)\s*$/, '') : material.name
  return short === '' ? material.name : short
}

function cabinetRef(placed: PlacedCabinet): CabinetRef {
  return {
    id: placed.id,
    number: cabinetNumberOf(placed.id) ?? 0,
    name: designOwnName(placed.design),
    kind: placed.design.kind
  }
}

function bandOf(panel: Panel, nameOf: NameOf): CutBand | null {
  if (panel.edgeBanding === null || panel.edgeBanding.edges.length === 0) {
    return null
  }
  const { edges, materialId } = panel.edgeBanding
  const alongLength = edges.filter((edge) => edge.startsWith('length')).length
  return {
    materialId,
    materialName: nameOf(materialId),
    alongLength,
    alongWidth: edges.length - alongLength
  }
}

function partKey(row: CutRow): string {
  return JSON.stringify([
    row.part,
    roundTo(row.lengthMm, 1),
    roundTo(row.widthMm, 1),
    roundTo(row.thicknessMm, 1),
    row.materialId,
    row.band === null ? null : [row.band.materialId, row.band.alongLength, row.band.alongWidth]
  ])
}

function mergeCabinets(a: readonly CabinetRef[], b: readonly CabinetRef[]): readonly CabinetRef[] {
  const added = b.filter((ref) => !a.some((known) => known.id === ref.id))
  return added.length === 0 ? a : [...a, ...added].sort((one, other) => one.number - other.number)
}

function mergeEqual(rows: readonly CutRow[], keyOf: (row: CutRow) => string): readonly CutRow[] {
  const merged = new Map<string, CutRow>()
  for (const row of rows) {
    const key = keyOf(row)
    const known = merged.get(key)
    merged.set(
      key,
      known === undefined
        ? row
        : {
            ...known,
            quantity: known.quantity + row.quantity,
            cabinets: mergeCabinets(known.cabinets, row.cabinets)
          }
    )
  }
  return [...merged.values()]
}

function byPartThenSize(a: CutRow, b: CutRow): number {
  return (
    CUT_PARTS.indexOf(a.part) - CUT_PARTS.indexOf(b.part) ||
    b.lengthMm - a.lengthMm ||
    b.widthMm - a.widthMm
  )
}

function panelRow(panel: Panel, cabinet: CabinetRef, nameOf: NameOf): CutRow {
  return {
    cabinets: [cabinet],
    part: PART_OF_ROLE[panel.role],
    quantity: 1,
    lengthMm: panel.lengthMm,
    widthMm: panel.widthMm,
    thicknessMm: panel.thicknessMm,
    materialId: panel.materialId,
    materialName: nameOf(panel.materialId),
    band: bandOf(panel, nameOf)
  }
}

function hardwareRows(builds: readonly CabinetBuild[], db: PriceDatabase, nameOf: NameOf): readonly HardwareRow[] {
  const listed = new Map<string, HardwareRow>()
  const add = (
    materialId: string,
    quantity: number,
    unit: PriceUnit,
    cutLengthMm: number | null
  ): void => {
    const key = JSON.stringify([materialId, cutLengthMm])
    const known = listed.get(key)
    listed.set(key, {
      materialId,
      materialName: nameOf(materialId),
      quantity: (known?.quantity ?? 0) + quantity,
      unit,
      cutLengthMm
    })
  }
  for (const { materialId, quantity, lengthMm } of builds.flatMap((build) => build.hardware)) {
    if (lengthMm === undefined) {
      add(materialId, quantity, findMaterial(db, materialId)?.priceUnit ?? 'piece', null)
    } else {
      add(materialId, quantity, 'piece', lengthMm)
    }
  }
  const place = new Map(db.materials.map((material, index) => [material.id, index]))
  const placeOf = (row: HardwareRow): number => place.get(row.materialId) ?? db.materials.length
  const hardware = [...listed.values()]
    .filter((row) => row.quantity > 0)
    .sort((a, b) => placeOf(a) - placeOf(b) || (b.cutLengthMm ?? 0) - (a.cutLengthMm ?? 0))

  const bandMm = new Map<string, number>()
  for (const panel of builds.flatMap((build) => build.panels)) {
    const lengthMm = panelEdgeBandingLengthMm(panel)
    if (panel.edgeBanding !== null && lengthMm > 0) {
      const { materialId } = panel.edgeBanding
      bandMm.set(materialId, (bandMm.get(materialId) ?? 0) + lengthMm)
    }
  }
  const bands = [...bandMm].map(
    ([materialId, lengthMm]): HardwareRow => ({
      materialId,
      materialName: nameOf(materialId),
      quantity: lengthMm / MM_PER_METER,
      unit: 'm',
      cutLengthMm: null
    })
  )
  return [...hardware, ...bands]
}

export function buildCutList(
  scene: SceneDesign,
  db: PriceDatabase,
  buildOf: BuildOf = (placed) => generateCabinet(placed.design, effectiveFrontMaterialId(scene, placed))
): CutList {
  const nameOf: NameOf = (materialId) => materialListName(db, materialId)
  const cabinets = scene.cabinets
    .map((placed) => ({ ref: cabinetRef(placed), build: buildOf(placed) }))
    .sort((a, b) => a.ref.number - b.ref.number)
  const refsOf = (ids: readonly string[]): readonly CabinetRef[] =>
    cabinets.filter(({ ref }) => ids.includes(ref.id)).map(({ ref }) => ref)

  const panelRows = cabinets.flatMap(({ ref, build }) =>
    [...mergeEqual(build.panels.map((panel) => panelRow(panel, ref, nameOf)), partKey)].sort(byPartThenSize)
  )
  const plinthRows = mergeEqual(
    computePlinths(scene).map((strip): CutRow => ({
      cabinets: refsOf(strip.memberIds),
      part: 'plinth',
      quantity: 1,
      lengthMm: strip.lengthMm,
      widthMm: strip.heightMm,
      thicknessMm: PLINTH_THICKNESS_MM,
      materialId: strip.materialId,
      materialName: nameOf(strip.materialId),
      band: null
    })),
    (row) => `${row.cabinets.map((ref) => ref.id).join()} ${partKey(row)}`
  )
  const perCabinet = [...panelRows, ...plinthRows]
  const materialOrder = [...new Set(perCabinet.map((row) => row.materialId))]

  return {
    perCabinet,
    combined: [...mergeEqual(perCabinet, partKey)].sort(
      (a, b) =>
        materialOrder.indexOf(a.materialId) - materialOrder.indexOf(b.materialId) || byPartThenSize(a, b)
    ),
    worktops: computeWorktops(scene, worktopThicknessMm(db, scene.worktop.materialId)).map((slab) => ({
      cabinets: refsOf(slab.memberIds),
      lengthMm: slab.lengthMm,
      depthMm: slab.depthMm,
      thicknessMm: slab.topMm - slab.bottomMm,
      materialId: slab.materialId,
      materialName: nameOf(slab.materialId)
    })),
    hardware: hardwareRows(
      cabinets.map(({ build }) => build),
      db,
      nameOf
    )
  }
}
