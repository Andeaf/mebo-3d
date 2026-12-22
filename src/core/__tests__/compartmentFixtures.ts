import type { CabinetBuild } from '@core/catalog/parts'
import { defaultContent, divide, setContent, setDoors } from '@core/compartment/edit'
import type { CompartmentPieceSpec, ContentType } from '@core/compartment/spec'
import { createStarterSpec } from '@core/compartment/starters'
import { buildCuttingList } from '@core/cuttingList'
import type { PriceDatabase } from '@core/materials'
import type { Panel } from '@core/panel'
import { calculateQuote } from '@core/pricing'

export const FRONT = 'melamine-white-18'

export const shippedPrices: PriceDatabase = {
  materials: [
    { id: 'melamine-white-18', name: 'Board', category: 'board', priceUnit: 'm2', pricePerUnitEur: 14.5, thicknessMm: 18 },
    { id: 'front-oak-18', name: 'Oak', category: 'board', priceUnit: 'm2', pricePerUnitEur: 62, thicknessMm: 18 },
    { id: 'hdf-back-3', name: 'Back', category: 'board', priceUnit: 'm2', pricePerUnitEur: 6.25, thicknessMm: 3 },
    { id: 'abs-edge', name: 'Edge', category: 'edgeband', priceUnit: 'm', pricePerUnitEur: 0.85, thicknessMm: 1 },
    { id: 'hinge-standard', name: 'Hinge', category: 'hardware', priceUnit: 'piece', pricePerUnitEur: 3.4 },
    { id: 'handle-standard', name: 'Handle', category: 'hardware', priceUnit: 'piece', pricePerUnitEur: 5.9 },
    { id: 'hanging-bracket', name: 'Bracket', category: 'hardware', priceUnit: 'piece', pricePerUnitEur: 1.6 },
    { id: 'drawer-slide-pair', name: 'Slides', category: 'hardware', priceUnit: 'piece', pricePerUnitEur: 8.5 },
    { id: 'wardrobe-rail', name: 'Rail', category: 'hardware', priceUnit: 'm', pricePerUnitEur: 6 },
    { id: 'rail-support-pair', name: 'Supports', category: 'hardware', priceUnit: 'piece', pricePerUnitEur: 2.5 }
  ]
}

export const toCents = (eur: number): number => Math.round(eur * 100) / 100

export function totalOf(build: CabinetBuild): number {
  return calculateQuote(buildCuttingList(build), shippedPrices).totalEur
}

export function fill(spec: CompartmentPieceSpec, id: string, type: ContentType): CompartmentPieceSpec {
  return setContent(spec, [id], () => defaultContent(spec, id, type))
}

export function tvBench(frontGrain: CompartmentPieceSpec['frontGrain'] = 'horizontal'): CompartmentPieceSpec {
  const empty: CompartmentPieceSpec = {
    ...createStarterSpec('empty', 'Tv-meubel'),
    widthMm: 2400,
    heightMm: 400,
    depthMm: 400,
    mountingHeightMm: 300,
    frontGrain
  }
  const { spec, selectedIds } = divide(empty, ['c-1'], 3, 'columns')
  return selectedIds.reduce((next, id) => fill(next, id, 'drawers'), spec)
}

export function wardrobe(widthMm = 1800): CompartmentPieceSpec {
  const empty: CompartmentPieceSpec = {
    ...createStarterSpec('empty', 'Kledingkast'),
    widthMm,
    heightMm: 2400,
    depthMm: 600
  }
  const { spec, selectedIds } = divide(empty, ['c-1'], 3, 'columns')
  const types: readonly ContentType[] = ['shelves', 'rail', 'drawers']
  return selectedIds.reduce((next, id, index) => fill(next, id, types[index]), setDoors(spec, selectedIds, 1))
}

export type Range = readonly [number, number]

export function rangeOf(panel: Panel, axis: 'x' | 'y' | 'z'): Range {
  const half = panel.box.size[axis] / 2
  return [panel.box.center[axis] - half, panel.box.center[axis] + half]
}

const BANDS: Readonly<Record<string, string>> = {
  '': '-',
  'length-1': '1 L',
  'length-1,length-2,width-1,width-2': 'all'
}

export function rowOf(panel: Panel): string {
  const band = BANDS[(panel.edgeBanding?.edges ?? []).join(',')] ?? 'other'
  return `${panel.role} ${panel.lengthMm} x ${panel.widthMm} x ${panel.thicknessMm} ${band}`
}

export function countRows(panels: readonly Panel[]): Readonly<Record<string, number>> {
  const counts: Record<string, number> = {}
  for (const panel of panels) {
    counts[rowOf(panel)] = (counts[rowOf(panel)] ?? 0) + 1
  }
  return counts
}
