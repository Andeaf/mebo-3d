import { createStarterSpec, PIECE_STARTERS } from './compartment/starters'
import { isSplit, type Compartment, type CompartmentPieceDesign } from './compartment/spec'
import { MAX_PIECE_NAME_LENGTH, type CustomPieceDesign } from './customPiece'
import { compartmentPieceOf, isCompartmentPieceDesign, isCustomPieceDesign, isPieceDesign } from './design'
import {
  decodeCabinetDesign,
  migrateLooseDesigns,
  serializeDesign,
  OLDEST_LOOSE_DESIGN_SCHEMA,
  PROJECT_SCHEMA_VERSION
} from './project'
import {
  fail,
  rejectUnknownKeys,
  requireArray,
  requireDate,
  requireOneOf,
  requireRecord,
  requireString,
  show
} from './projectRead'

export const SAVED_PIECES_VERSION = 1

export type PieceDesign = CustomPieceDesign | CompartmentPieceDesign

export interface SavedPiece {
  readonly id: string
  readonly name: string
  readonly savedAt: string
  readonly frontMaterialId: string | null
  readonly design: PieceDesign
}

export type UnchangedSince = 'listed' | 'opened'
const UNCHANGED_SINCE: readonly UnchangedSince[] = ['listed', 'opened']

export interface FinishedPiece {
  readonly id: string
  readonly design: PieceDesign
  readonly frontMaterialId: string | null
  readonly kindName: string
  readonly starterNames: readonly string[]
  readonly unchangedSince: UnchangedSince | null
}

export type SavedPieceChange =
  | { readonly type: 'put'; readonly piece: FinishedPiece }
  | { readonly type: 'rename'; readonly id: string; readonly name: string }
  | { readonly type: 'remove'; readonly id: string }
  | { readonly type: 'restore'; readonly entry: SavedPiece }
type ChangeType = SavedPieceChange['type']
const CHANGE_TYPES: readonly ChangeType[] = ['put', 'rename', 'remove', 'restore']

export class NewerSavedPiecesError extends Error {
  constructor() {
    super('made with a newer version of Mebo 3D')
    this.name = 'NewerSavedPiecesError'
  }
}

type Content = Pick<SavedPiece, 'design' | 'frontMaterialId'>

function withoutIds(node: Compartment): Compartment {
  return isSplit(node)
    ? { ...node, id: '', parts: node.parts.map((part) => ({ ...part, content: withoutIds(part.content) })) }
    : { ...node, id: '' }
}

function inFixedOrder(rows: readonly unknown[]): readonly string[] {
  return rows.map((row) => JSON.stringify(row)).sort()
}

export function pieceContent({ design, frontMaterialId }: Content): string {
  const written = serializeDesign(design)
  if (isCompartmentPieceDesign(written)) {
    const spec = { ...written.spec, name: '', root: withoutIds(written.spec.root) }
    return JSON.stringify([written.kind, frontMaterialId, spec])
  }
  if (!isCustomPieceDesign(written)) {
    return JSON.stringify(written)
  }
  const { spec } = written
  const panels = spec.panels.map((panel) => ({
    ...panel,
    id: '',
    edgeBanding:
      panel.edgeBanding === null
        ? null
        : { ...panel.edgeBanding, edges: [...panel.edgeBanding.edges].sort() },
    hardware: inFixedOrder(panel.hardware)
  }))
  return JSON.stringify([
    written.kind,
    frontMaterialId,
    {
      ...spec,
      name: '',
      panels: inFixedOrder(panels),
      drawers: inFixedOrder(spec.drawers.map((drawer) => ({ ...drawer, id: '' }))),
      hardware: inFixedOrder(spec.hardware)
    }
  ])
}

function isEmptyPiece(design: PieceDesign): boolean {
  return isCustomPieceDesign(design) && design.spec.panels.length === 0 && design.spec.drawers.length === 0
}

function isUnchangedStarter(piece: FinishedPiece, content: string): boolean {
  const name = piece.design.spec.name.trim()
  return (
    (name === '' || piece.starterNames.includes(name)) &&
    PIECE_STARTERS.some(
      (starter) =>
        content === pieceContent({ design: compartmentPieceOf(createStarterSpec(starter)), frontMaterialId: null })
    )
  )
}

function cut(name: string, length: number): string {
  return name
    .slice(0, length)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trim()
}

export function uniqueName(wanted: string, others: readonly SavedPiece[]): string {
  const taken = new Set(others.map(({ name }) => name.toLowerCase()))
  const whole = cut(wanted.trim(), MAX_PIECE_NAME_LENGTH)
  if (!taken.has(whole.toLowerCase())) {
    return whole
  }
  const base = whole.replace(/ \(\d+\)$/, '')
  for (let number = 2; ; number += 1) {
    const suffix = ` (${number})`
    const name = `${cut(base, MAX_PIECE_NAME_LENGTH - suffix.length)}${suffix}`
    if (!taken.has(name.toLowerCase())) {
      return name
    }
  }
}

export function finishPiece(
  pieces: readonly SavedPiece[],
  piece: FinishedPiece,
  now: string
): readonly SavedPiece[] {
  const { id, design, frontMaterialId } = piece
  const content = pieceContent(piece)
  if (isEmptyPiece(design) || piece.unchangedSince === 'listed' || isUnchangedStarter(piece, content)) {
    return pieces
  }
  const own = pieces.find((entry) => entry.id === id)
  const others = pieces.filter((entry) => entry.id !== id)
  const sameAsOwn = own !== undefined && pieceContent(own) === content
  const renamed = own === undefined || own.design.spec.name !== design.spec.name
  const nothingNew = own !== undefined && (piece.unchangedSince === 'opened' || (sameAsOwn && !renamed))
  if (nothingNew || (!sameAsOwn && others.some((entry) => pieceContent(entry) === content))) {
    return pieces
  }
  const ownName = design.spec.name.trim() === '' ? piece.kindName : design.spec.name
  const name = renamed ? uniqueName(ownName, others) : own.name
  return [{ id, name, savedAt: now, frontMaterialId, design }, ...others]
}

function renamePiece(pieces: readonly SavedPiece[], id: string, wanted: string): readonly SavedPiece[] {
  const entry = pieces.find((candidate) => candidate.id === id)
  if (entry === undefined || wanted.trim() === '') {
    return pieces
  }
  const name = uniqueName(
    wanted,
    pieces.filter((candidate) => candidate !== entry)
  )
  return name === entry.name
    ? pieces
    : pieces.map((candidate) => (candidate === entry ? { ...entry, name } : candidate))
}

function freeId(pieces: readonly SavedPiece[], wanted: string): string {
  const taken = new Set(pieces.map(({ id }) => id))
  let id = wanted
  for (let number = 2; taken.has(id); number += 1) {
    id = `${wanted}/${number}`
  }
  return id
}

function restorePiece(pieces: readonly SavedPiece[], entry: SavedPiece): readonly SavedPiece[] {
  const back = { ...entry, id: freeId(pieces, entry.id), name: uniqueName(entry.name, pieces) }
  const older = pieces.findIndex(({ savedAt }) => Date.parse(savedAt) <= Date.parse(entry.savedAt))
  const at = older === -1 ? pieces.length : older
  return [...pieces.slice(0, at), back, ...pieces.slice(at)]
}

export function applyChange(
  pieces: readonly SavedPiece[],
  change: SavedPieceChange,
  now: string
): readonly SavedPiece[] {
  switch (change.type) {
    case 'put':
      return finishPiece(pieces, change.piece, now)
    case 'rename':
      return renamePiece(pieces, change.id, change.name)
    case 'remove':
      return pieces.some(({ id }) => id === change.id) ? pieces.filter(({ id }) => id !== change.id) : pieces
    case 'restore':
      return restorePiece(pieces, change.entry)
  }
}

export function copyOfSavedPiece({ name, design, frontMaterialId }: SavedPiece): Content {
  return {
    frontMaterialId,
    design: isCustomPieceDesign(design)
      ? { ...design, spec: { ...design.spec, name } }
      : { ...design, spec: { ...design.spec, name } }
  }
}

const FILE_KEYS = ['savedPiecesVersion', 'schemaVersion', 'pieces'] as const
const ENTRY_KEYS = ['id', 'name', 'savedAt', 'frontMaterialId', 'design'] as const
const FINISHED_KEYS = [
  'id',
  'design',
  'frontMaterialId',
  'kindName',
  'starterNames',
  'unchangedSince'
] as const

export function serializeSavedPieces(pieces: readonly SavedPiece[]): string {
  return JSON.stringify(
    {
      savedPiecesVersion: SAVED_PIECES_VERSION,
      schemaVersion: PROJECT_SCHEMA_VERSION,
      pieces: pieces.map(({ id, name, savedAt, frontMaterialId, design }) => ({
        id,
        name,
        savedAt,
        frontMaterialId,
        design: serializeDesign(design)
      }))
    },
    null,
    2
  )
}

function requireText(value: unknown, path: string): string {
  const text = requireString(value, path)
  if (text.trim() === '') {
    fail(`${path} must not be empty`)
  }
  return text
}

function requireVersion(value: unknown, path: string, oldest: number, current: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < oldest) {
    fail(`${path} must be a whole number from ${oldest} (got ${show(value)})`)
  }
  if (value > current) {
    throw new NewerSavedPiecesError()
  }
  return value
}

function decodePiece(rawDesign: unknown, rawFront: unknown, path: string): Content {
  const design = decodeCabinetDesign(rawDesign, `${path}.design`)
  if (!isPieceDesign(design)) {
    fail(`${path}.design.kind must be a custom piece (got ${show(design.kind)})`)
  }
  const frontMaterialId = rawFront === null ? null : requireString(rawFront, `${path}.frontMaterialId`)
  if (isCustomPieceDesign(design) && frontMaterialId !== null) {
    fail(`${path}.frontMaterialId must be null on a custom piece`)
  }
  return { design, frontMaterialId }
}

function decodeEntry(raw: unknown, path: string, held?: Record<'design' | 'frontMaterialId', unknown>): SavedPiece {
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, ENTRY_KEYS)
  const name = requireText(record.name, `${path}.name`)
  if (name.length > MAX_PIECE_NAME_LENGTH) {
    fail(`${path}.name must have at most ${MAX_PIECE_NAME_LENGTH} characters`)
  }
  const { design, frontMaterialId } = held ?? record
  return {
    id: requireText(record.id, `${path}.id`),
    name,
    savedAt: requireDate(record.savedAt, `${path}.savedAt`),
    ...decodePiece(design, frontMaterialId, path)
  }
}

export function parseSavedPieces(text: string): readonly SavedPiece[] {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    fail(`not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  const file = requireRecord(raw, 'saved pieces')
  requireVersion(file.savedPiecesVersion, 'savedPiecesVersion', 1, SAVED_PIECES_VERSION)
  const schema = requireVersion(
    file.schemaVersion,
    'schemaVersion',
    OLDEST_LOOSE_DESIGN_SCHEMA,
    PROJECT_SCHEMA_VERSION
  )
  rejectUnknownKeys(file, '', FILE_KEYS)
  const rows = requireArray(file.pieces, 'pieces').map((row, index) => requireRecord(row, `pieces[${index}]`))
  const current = migrateLooseDesigns(
    rows.map(({ design, frontMaterialId }) => ({ design, frontMaterialId })),
    schema
  )
  const seen = new Set<string>()
  return rows.map((row, index) => {
    const entry = decodeEntry(row, `pieces[${index}]`, current[index])
    if (seen.has(entry.id)) {
      fail(`pieces[${index}].id is a duplicate (${show(entry.id)})`)
    }
    seen.add(entry.id)
    return entry
  })
}

export function decodeSavedPieceChange(raw: unknown): SavedPieceChange {
  const record = requireRecord(raw, 'change')
  const type = requireOneOf(record.type, 'change.type', CHANGE_TYPES)
  switch (type) {
    case 'put': {
      const piece = requireRecord(record.piece, 'change.piece')
      rejectUnknownKeys(piece, 'change.piece', FINISHED_KEYS)
      return {
        type,
        piece: {
          id: requireText(piece.id, 'change.piece.id'),
          ...decodePiece(piece.design, piece.frontMaterialId, 'change.piece'),
          kindName: requireText(piece.kindName, 'change.piece.kindName'),
          starterNames: requireArray(piece.starterNames, 'change.piece.starterNames').map((name, index) =>
            requireString(name, `change.piece.starterNames[${index}]`)
          ),
          unchangedSince:
            piece.unchangedSince === null
              ? null
              : requireOneOf(piece.unchangedSince, 'change.piece.unchangedSince', UNCHANGED_SINCE)
        }
      }
    }
    case 'rename':
      return { type, id: requireText(record.id, 'change.id'), name: requireString(record.name, 'change.name') }
    case 'remove':
      return { type, id: requireText(record.id, 'change.id') }
    case 'restore':
      return { type, entry: decodeEntry(record.entry, 'change.entry') }
  }
}

function searchable(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
}

export function searchPieces(pieces: readonly SavedPiece[], query: string): readonly SavedPiece[] {
  const words = searchable(query).split(/\s+/).filter((word) => word !== '')
  return words.length === 0
    ? pieces
    : pieces.filter(({ name }) => words.every((word) => searchable(name).includes(word)))
}
