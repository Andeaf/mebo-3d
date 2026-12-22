import type { DesignKind } from '../design'
import type { PriceUnit } from '../materials'
import { roundTo, type CabinetRef, type CutBand, type CutList, type CutPart, type CutRow } from './cutList'

export type CutListView = 'per-cabinet' | 'combined'

export type ListCell = string | number | null

export interface ListColumn {
  readonly label: string
  readonly numeric: boolean
}

export interface ListTable {
  readonly id: 'parts' | 'worktops' | 'hardware'
  readonly title: string
  readonly columns: readonly ListColumn[]
  readonly rows: readonly (readonly ListCell[])[]
  readonly groupColumn: number | null
}

export interface CutListLabels {
  readonly partsPerCabinet: string
  readonly partsCombined: string
  readonly worktops: string
  readonly hardware: string
  readonly cabinet: string
  readonly part: string
  readonly quantity: string
  readonly length: string
  readonly width: string
  readonly depth: string
  readonly thickness: string
  readonly material: string
  readonly edgeBand: string
  readonly name: string
  readonly unit: string
  readonly cutLength: string
  readonly alongLength: string
  readonly alongWidth: string
  readonly parts: Readonly<Record<CutPart, string>>
  readonly units: Readonly<Record<PriceUnit, string>>
  readonly kindName: (kind: DesignKind) => string
}

const CABINET_COLUMN = 0
const MATERIAL_COLUMN = 6

const text = (label: string): ListColumn => ({ label, numeric: false })
const number = (label: string): ListColumn => ({ label, numeric: true })

export function startsGroup(table: ListTable, index: number): boolean {
  const { groupColumn, rows } = table
  return groupColumn !== null && index > 0 && rows[index][groupColumn] !== rows[index - 1][groupColumn]
}

export function cellText(cell: ListCell): string {
  if (cell === null) {
    return ''
  }
  return typeof cell === 'number' ? String(cell).replace('.', ',') : cell
}

export function cabinetText(cabinets: readonly CabinetRef[], view: CutListView, labels: CutListLabels): string {
  if (view === 'per-cabinet' && cabinets.length === 1) {
    const [{ number: cabinetNumber, name, kind }] = cabinets
    return `#${cabinetNumber} ${name ?? labels.kindName(kind)}`
  }
  return cabinets.map((ref) => `#${ref.number}`).join(', ')
}

function bandText(band: CutBand | null, nameBand: boolean, labels: CutListLabels): string | null {
  if (band === null) {
    return null
  }
  const edges = [
    ...(band.alongLength > 0 ? [`${band.alongLength}×${labels.alongLength}`] : []),
    ...(band.alongWidth > 0 ? [`${band.alongWidth}×${labels.alongWidth}`] : [])
  ].join(' + ')
  return nameBand ? `${edges} (${band.materialName})` : edges
}

function partsTable(rows: readonly CutRow[], view: CutListView, labels: CutListLabels): ListTable {
  const bandIds = new Set(rows.flatMap((row) => (row.band === null ? [] : [row.band.materialId])))
  return {
    id: 'parts',
    title: view === 'combined' ? labels.partsCombined : labels.partsPerCabinet,
    columns: [
      text(labels.cabinet),
      text(labels.part),
      number(labels.quantity),
      number(labels.length),
      number(labels.width),
      number(labels.thickness),
      text(labels.material),
      text(labels.edgeBand)
    ],
    rows: rows.map((row) => [
      cabinetText(row.cabinets, view, labels),
      labels.parts[row.part],
      row.quantity,
      roundTo(row.lengthMm, 1),
      roundTo(row.widthMm, 1),
      roundTo(row.thicknessMm, 1),
      row.materialName,
      bandText(row.band, bandIds.size > 1, labels)
    ]),
    groupColumn: view === 'combined' ? MATERIAL_COLUMN : CABINET_COLUMN
  }
}

export function cutListTables(
  list: CutList,
  view: CutListView,
  labels: CutListLabels
): readonly ListTable[] {
  const tables: readonly ListTable[] = [
    partsTable(view === 'combined' ? list.combined : list.perCabinet, view, labels),
    {
      id: 'worktops',
      title: labels.worktops,
      columns: [
        text(labels.cabinet),
        number(labels.length),
        number(labels.depth),
        number(labels.thickness),
        text(labels.material)
      ],
      rows: list.worktops.map((slab) => [
        cabinetText(slab.cabinets, view, labels),
        roundTo(slab.lengthMm, 1),
        roundTo(slab.depthMm, 1),
        roundTo(slab.thicknessMm, 1),
        slab.materialName
      ]),
      groupColumn: null
    },
    {
      id: 'hardware',
      title: labels.hardware,
      columns: [text(labels.name), number(labels.quantity), text(labels.unit), number(labels.cutLength)],
      rows: list.hardware.map((row) => [
        row.materialName,
        roundTo(row.quantity, 2),
        labels.units[row.unit],
        row.cutLengthMm === null ? null : roundTo(row.cutLengthMm, 1)
      ]),
      groupColumn: null
    }
  ]
  return tables.filter((table) => table.rows.length > 0)
}
