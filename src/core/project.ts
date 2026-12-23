import { decodeDesign, isCabinetKind, CABINET_KINDS } from './catalog/registry'
import { isCompartmentPieceDesign, isCustomPieceDesign, isPieceDesign, validateDesign } from './design'
import type { CabinetDesign } from './cabinet'
import {
  CUSTOM_PANEL_ROLES,
  CUSTOM_PIECE_KIND,
  PANEL_GRAINS,
  PANEL_ORIENTATIONS,
  type CustomDrawerSpec,
  type CustomHardwareRow,
  type CustomPanelSpec,
  type CustomPieceSpec
} from './customPiece'
import { decodeProjectQuote, writeProjectQuote } from './customerQuote/file'
import type { ProjectQuote } from './customerQuote/types'
import { fingerprint } from './fingerprint'
import { firstOverlappingPair, placedCabinetRect } from './footprint'
import {
  fail,
  isRecord,
  rejectUnknownKeys,
  requireArray,
  requireBoolean,
  requireDate,
  requireFiniteNumber,
  requireOneOf,
  requireRecord,
  requireString,
  show,
  ProjectParseError
} from './projectRead'
import { decodeCompartmentPieceSpec, serializeCompartmentPieceSpec } from './compartment/file'
import { COMPARTMENT_PIECE_KIND } from './compartment/spec'
import { FRONT_GRAINS, HINGE_SIDES, PANEL_EDGE_IDS, type EdgeBanding } from './panel'
import { roomContainsRect, validateRoom, type RoomDesign } from './room'
import {
  cabinetNumberOf,
  isRotationDegrees,
  ROTATION_DEGREES,
  type PlacedCabinet,
  type SceneDesign
} from './scene'
import { validatePlinthSettings, type PlinthSettings } from './plinth'
import type { Vec2, Vec3 } from './units'
import { validateWorktopSettings, type WorktopSettings } from './worktop'

/**
 * The `.mebo` project file: the scene plus a small metadata envelope, as
 * pretty-printed JSON with a fixed key order (`schemaVersion`, `metadata`,
 * `scene`) so files diff cleanly and read by hand.
 *
 * PRICES ARE NOT IN THE FILE, ON PURPOSE. A project stores the design only;
 * opening it prices the design against the current materials database, so a
 * quote made last month reflects this month's prices the moment it opens. A
 * material id that has since disappeared is not a parse error — the design
 * loads and the price panel's missing-materials warning takes over.
 *
 * LOADING IS STRICT. Every value is checked (rule 9: untrusted input enters
 * as `unknown`), every check that fails names its JSON path, and nothing is
 * ever clamped or repaired: a file saying `widthMm: 1500` is refused rather
 * than loaded as 1200 behind the user's back. The scene invariants (no
 * overlap, everything inside the room — rule 10) are verified the same way.
 *
 * SCHEMA VERSIONING. `parseProject` reads `schemaVersion` first. Newer than
 * this build → refused with a message saying so. Older → run through the
 * MIGRATIONS chain, then decoded as current. To change the format: bump
 * PROJECT_SCHEMA_VERSION and add MIGRATIONS[<previous version>]; nothing else
 * moves.
 *
 * History: 1 = Phase 5 (catalog cabinets only); 2 = Phase 6 adds the custom
 * piece design shape `{ kind: 'custom-piece', spec }`; 3 = Phase 7 adds
 * `scene.worktop` (the worktop settings — the slabs are derived, not stored);
 * 4 = Phase 10 adds the ladekast's shallow-drawer params and the custom
 * piece's `drawers` list (the new drawer-door kind needs no format change);
 * 5 = the front materials, the plinth settings, and the worktop thickness
 * moved to the worktop material;
 * 6 = the compartment piece, and on a custom piece the grain of a panel, the
 * hinge side of a panel, the inset, rounding and front grain of a drawer, the
 * length of a hardware row and whether the piece stands on the plinth;
 * 7 = on a custom piece the hardware that belongs to a panel (a door);
 * 8 = the hinge side of a single door and the id of a piece;
 * 9 = the quote for the customer, beside the scene.
 */

export const PROJECT_SCHEMA_VERSION = 9
export const PROJECT_FILE_EXTENSION = 'mebo'

export interface ProjectMetadata {
  readonly projectName: string
  /** ISO 8601. */
  readonly createdAt: string
  /** ISO 8601. */
  readonly modifiedAt: string
  readonly appVersion: string
}

export interface ProjectDocument {
  readonly schemaVersion: typeof PROJECT_SCHEMA_VERSION
  readonly metadata: ProjectMetadata
  readonly scene: SceneDesign
  readonly quote: ProjectQuote
}

export { ProjectParseError }

/** Turns a document of one schema version into the next one up. */
type Migration = (document: unknown) => unknown

/**
 * Indexed by the version a step upgrades FROM: `MIGRATIONS[1]` turns a v1
 * document into v2. There was never a schema 0, so index 0 stays empty.
 */
const MIGRATIONS: ReadonlyArray<Migration | undefined> = [
  undefined,
  // 1 → 2: custom pieces arrived as a second design shape. Every v1 document
  // is a valid v2 document apart from its version stamp.
  (document) => ({ ...requireRecord(document, 'project file'), schemaVersion: 2 }),
  // 2 → 3: the worktop settings arrived on the scene; a v2 file gets the
  // defaults (worktops on). A v2 writer never wrote `scene.worktop`, so one
  // already there is a foreign key — refused like any other unknown field
  // rather than silently replaced by the defaults.
  (document) => {
    const record = requireRecord(document, 'project file')
    const scene = requireRecord(record.scene, 'scene')
    if (scene.worktop !== undefined) {
      fail('scene.worktop is not a known field in schema 2')
    }
    return {
      ...record,
      schemaVersion: 3,
      scene: { ...scene, worktop: { ...V3_WORKTOP } }
    }
  },
  // 3 → 4: drawers (Phase 10). A v3 ladekast gets its layout and a v3 custom
  // piece an empty drawer list; see `migrateCabinetTo4`.
  (document) => {
    const record = requireRecord(document, 'project file')
    const scene = requireRecord(record.scene, 'scene')
    const cabinets = Array.isArray(scene.cabinets)
      ? scene.cabinets.map((entry: unknown, index) => migrateCabinetTo4(entry, index))
      : scene.cabinets
    return { ...record, schemaVersion: 4, scene: { ...scene, cabinets } }
  },
  migrateTo5,
  migrateTo6,
  migrateTo7,
  migrateTo8,
  migrateTo9
]

const V3_WORKTOP = {
  enabled: true,
  materialId: 'worktop-hpl-38',
  thicknessMm: 38,
  frontOverhangMm: 30
} as const

const V4_FRONT_MATERIAL_ID = 'melamine-white-18'
const V4_PLINTH = { heightMm: 0, materialId: 'melamine-white-18' } as const
const V4_WORKTOP_THICKNESS = { min: 12, max: 60 } as const

/**
 * A v3 ladekast had equal fronts, so it gets no shallow drawers and a dormant
 * shallow height. FROZEN here on purpose, never read from today's defaults:
 * "schema 3" means equal fronts, whatever the defaults become later.
 */
const V3_LADEKAST_LAYOUT = { shallowDrawerCount: 0, shallowFrontHeightMm: 150 } as const

/**
 * One cabinet of a v3 document, brought to v4 without judging it: a key a v3
 * writer never wrote is refused rather than overwritten (the 2 → 3 rule), and
 * anything malformed passes through untouched for the strict decoder to name.
 * A migration is the one place that may know a kind by name: it describes
 * what one historic writer wrote.
 */
function migrateCabinetTo4(entry: unknown, index: number): unknown {
  if (!isRecord(entry) || !isRecord(entry.design)) {
    return entry
  }
  const design = entry.design
  const label = typeof entry.id === 'string' ? `cabinet ${entry.id}: ` : ''
  const refuse = (field: string): never =>
    fail(`${label}scene.cabinets[${index}].design.${field} is not a known field in schema 3`)
  if (design.kind === 'drawer-cabinet' && isRecord(design.params)) {
    const params = design.params
    for (const key of Object.keys(V3_LADEKAST_LAYOUT)) {
      if (params[key] !== undefined) {
        refuse(`params.${key}`)
      }
    }
    return { ...entry, design: { ...design, params: { ...params, ...V3_LADEKAST_LAYOUT } } }
  }
  if (design.kind === CUSTOM_PIECE_KIND && isRecord(design.spec)) {
    if (design.spec.drawers !== undefined) {
      refuse('spec.drawers')
    }
    return { ...entry, design: { ...design, spec: { ...design.spec, drawers: [] } } }
  }
  return entry
}

function v4CarcassMaterialOf(entry: unknown): string | null {
  if (!isRecord(entry) || !isRecord(entry.design) || !isRecord(entry.design.params)) {
    return null
  }
  const materialId = entry.design.params.carcassMaterialId
  return typeof materialId === 'string' ? materialId : null
}

function mostUsed(ids: readonly (string | null)[]): string | null {
  const counts = new Map<string, number>()
  for (const id of ids) {
    if (id !== null) {
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
  }
  let best: string | null = null
  for (const [id, count] of counts) {
    if (best === null || count > (counts.get(best) ?? 0)) {
      best = id
    }
  }
  return best
}

function migrateWorktopTo5(worktop: unknown): unknown {
  if (!isRecord(worktop)) {
    return worktop
  }
  const { thicknessMm, ...rest } = worktop
  const thickness = requireFiniteNumber(thicknessMm, 'scene.worktop.thicknessMm')
  const { min, max } = V4_WORKTOP_THICKNESS
  if (thickness < min || thickness > max) {
    fail(`scene.worktop.thicknessMm must be between ${min} and ${max} (got ${thickness})`)
  }
  return rest
}

function migrateTo5(document: unknown): unknown {
  const record = requireRecord(document, 'project file')
  const scene = requireRecord(record.scene, 'scene')
  for (const key of ['frontMaterialId', 'plinth']) {
    if (scene[key] !== undefined) {
      fail(`scene.${key} is not a known field in schema 4`)
    }
  }
  const entries: readonly unknown[] = Array.isArray(scene.cabinets) ? scene.cabinets : []
  const carcassIds = entries.map(v4CarcassMaterialOf)
  const frontMaterialId = mostUsed(carcassIds) ?? V4_FRONT_MATERIAL_ID
  const cabinets = Array.isArray(scene.cabinets)
    ? entries.map((entry, index) => {
        if (!isRecord(entry)) {
          return entry
        }
        if (entry.frontMaterialId !== undefined) {
          const label = typeof entry.id === 'string' ? `cabinet ${entry.id}: ` : ''
          fail(`${label}scene.cabinets[${index}].frontMaterialId is not a known field in schema 4`)
        }
        const own = carcassIds[index]
        return { ...entry, frontMaterialId: own === frontMaterialId ? null : own }
      })
    : scene.cabinets
  return {
    ...record,
    schemaVersion: 5,
    scene: {
      ...scene,
      worktop: migrateWorktopTo5(scene.worktop),
      frontMaterialId,
      plinth: { ...V4_PLINTH },
      cabinets
    }
  }
}

const V5_SPEC = { onPlinth: false } as const
const V5_PANEL = { grain: 'length', hinge: null } as const
const V5_DRAWER = { insetMm: 0, roundSizes: false, frontGrain: 'vertical' } as const
const V5_HARDWARE = { lengthMm: null } as const

function withAddedFields(
  rows: unknown,
  added: Readonly<Record<string, unknown>>,
  refuse: (field: string) => never,
  name: string
): unknown {
  return Array.isArray(rows)
    ? rows.map((row: unknown, index) => {
        if (!isRecord(row)) {
          return row
        }
        for (const key of Object.keys(added)) {
          if (row[key] !== undefined) {
            refuse(`${name}[${index}].${key}`)
          }
        }
        return { ...row, ...added }
      })
    : rows
}

function migrateCabinetTo6(entry: unknown, index: number): unknown {
  if (!isRecord(entry) || !isRecord(entry.design)) {
    return entry
  }
  const { design } = entry
  if (design.kind !== CUSTOM_PIECE_KIND || !isRecord(design.spec)) {
    return entry
  }
  const { spec } = design
  const label = typeof entry.id === 'string' ? `cabinet ${entry.id}: ` : ''
  const refuse = (field: string): never =>
    fail(`${label}scene.cabinets[${index}].design.spec.${field} is not a known field in schema 5`)
  for (const key of Object.keys(V5_SPEC)) {
    if (spec[key] !== undefined) {
      refuse(key)
    }
  }
  return {
    ...entry,
    design: {
      ...design,
      spec: {
        ...spec,
        ...V5_SPEC,
        panels: withAddedFields(spec.panels, V5_PANEL, refuse, 'panels'),
        drawers: withAddedFields(spec.drawers, V5_DRAWER, refuse, 'drawers'),
        hardware: withAddedFields(spec.hardware, V5_HARDWARE, refuse, 'hardware')
      }
    }
  }
}

function migrateTo6(document: unknown): unknown {
  const record = requireRecord(document, 'project file')
  const scene = requireRecord(record.scene, 'scene')
  const cabinets = Array.isArray(scene.cabinets)
    ? scene.cabinets.map((entry: unknown, index) => migrateCabinetTo6(entry, index))
    : scene.cabinets
  return { ...record, schemaVersion: 6, scene: { ...scene, cabinets } }
}

function migrateCabinetTo7(entry: unknown, index: number): unknown {
  if (!isRecord(entry) || !isRecord(entry.design)) {
    return entry
  }
  const { design } = entry
  if (design.kind !== CUSTOM_PIECE_KIND || !isRecord(design.spec)) {
    return entry
  }
  const { spec } = design
  const label = typeof entry.id === 'string' ? `cabinet ${entry.id}: ` : ''
  const refuse = (field: string): never =>
    fail(`${label}scene.cabinets[${index}].design.spec.${field} is not a known field in schema 6`)
  const panels = withAddedFields(spec.panels, { hardware: [] }, refuse, 'panels')
  return { ...entry, design: { ...design, spec: { ...spec, panels } } }
}

function migrateTo7(document: unknown): unknown {
  const record = requireRecord(document, 'project file')
  const scene = requireRecord(record.scene, 'scene')
  const cabinets = Array.isArray(scene.cabinets)
    ? scene.cabinets.map((entry: unknown, index) => migrateCabinetTo7(entry, index))
    : scene.cabinets
  return { ...record, schemaVersion: 7, scene: { ...scene, cabinets } }
}

const V7_DOOR_HINGE = 'left'
const V7_KINDS_WITH_DOORS: readonly unknown[] = [
  'base-cabinet',
  'wall-cabinet',
  'tall-cabinet',
  'drawer-door-cabinet',
  'sink-cabinet',
  'fridge-column'
]

function migrateCabinetTo8(entry: unknown, index: number, createdAt: unknown): unknown {
  if (!isRecord(entry)) {
    return entry
  }
  const label = typeof entry.id === 'string' ? `cabinet ${entry.id}: ` : ''
  const refuse = (field: string): never =>
    fail(`${label}scene.cabinets[${index}].${field} is not a known field in schema 7`)
  if (entry.pieceId !== undefined) {
    refuse('pieceId')
  }
  const { design } = entry
  if (!isRecord(design)) {
    return { ...entry, pieceId: null }
  }
  if (V7_KINDS_WITH_DOORS.includes(design.kind) && isRecord(design.params)) {
    if (design.params.doorHinge !== undefined) {
      refuse('design.params.doorHinge')
    }
    return {
      ...entry,
      design: { ...design, params: { ...design.params, doorHinge: V7_DOOR_HINGE } },
      pieceId: null
    }
  }
  const isPiece = design.kind === CUSTOM_PIECE_KIND || design.kind === COMPARTMENT_PIECE_KIND
  return { ...entry, pieceId: isPiece ? `${String(createdAt)}/${String(entry.id)}/${fingerprint(design)}` : null }
}

function migrateTo8(document: unknown): unknown {
  const record = requireRecord(document, 'project file')
  const scene = requireRecord(record.scene, 'scene')
  const createdAt = isRecord(record.metadata) ? record.metadata.createdAt : undefined
  const cabinets = Array.isArray(scene.cabinets)
    ? scene.cabinets.map((entry: unknown, index) => migrateCabinetTo8(entry, index, createdAt))
    : scene.cabinets
  return { ...record, schemaVersion: 8, scene: { ...scene, cabinets } }
}

const V8_QUOTE = {
  customer: { name: '', address: '', email: '' },
  number: null,
  date: null,
  title: '',
  note: '',
  installation: { type: 'none' },
  extras: [],
  suppliedAppliances: [],
  presentation: 'per-line',
  editing: true,
  versions: []
} as const

function migrateTo9(document: unknown): unknown {
  const record = requireRecord(document, 'project file')
  if (record.quote !== undefined) {
    fail('quote is not a known field in schema 8')
  }
  return { ...record, schemaVersion: 9, quote: V8_QUOTE }
}

function migrateToCurrent(document: unknown, from: number): unknown {
  let current = document
  for (let version = from; version < PROJECT_SCHEMA_VERSION; version += 1) {
    const step = MIGRATIONS[version]
    if (step === undefined) {
      throw new ProjectParseError(`no migration from schema ${version} to ${version + 1}`)
    }
    current = step(current)
  }
  return current
}

export interface LooseDesign {
  readonly design: unknown
  readonly frontMaterialId: unknown
}

export const OLDEST_LOOSE_DESIGN_SCHEMA = 6

const LOOSE_DESIGN_SCENE = {
  room: { widthMm: 4000, lengthMm: 3000, wallHeightMm: 2600 },
  worktop: { enabled: true, materialId: 'worktop-hpl-38', frontOverhangMm: 30 },
  frontMaterialId: V4_FRONT_MATERIAL_ID,
  plinth: V4_PLINTH
} as const

export function migrateLooseDesigns(entries: readonly LooseDesign[], from: number): readonly LooseDesign[] {
  if (from === PROJECT_SCHEMA_VERSION) {
    return entries
  }
  const migrated = migrateToCurrent(
    {
      schemaVersion: from,
      metadata: { projectName: '', createdAt: '', modifiedAt: '', appVersion: '' },
      scene: {
        ...LOOSE_DESIGN_SCENE,
        cabinets: entries.map(({ design, frontMaterialId }, index) => ({
          id: `cab-${index + 1}`,
          design,
          positionX: 0,
          positionZ: 0,
          rotationDeg: 0,
          frontMaterialId,
          ...(from < 8 ? {} : { pieceId: `${index + 1}` })
        }))
      }
    },
    from
  )
  const scene = requireRecord(requireRecord(migrated, 'project file').scene, 'scene')
  return requireArray(scene.cabinets, 'scene.cabinets').map((cabinet, index) => {
    const { design, frontMaterialId } = requireRecord(cabinet, `scene.cabinets[${index}]`)
    return { design, frontMaterialId }
  })
}

// ---------------------------------------------------------------------------
// Serialize

/**
 * A catalog design is written as it is (its params are scalar, in template
 * order); a custom piece is rebuilt field by field so the key order of the
 * spec, its panels and their nested objects is fixed by this code.
 */
export function serializeDesign(design: CabinetDesign): CabinetDesign {
  if (isCompartmentPieceDesign(design)) {
    return { kind: COMPARTMENT_PIECE_KIND, spec: serializeCompartmentPieceSpec(design.spec) }
  }
  if (!isCustomPieceDesign(design)) {
    return design
  }
  const spec = design.spec
  return {
    kind: CUSTOM_PIECE_KIND,
    spec: {
      name: spec.name,
      widthMm: spec.widthMm,
      heightMm: spec.heightMm,
      depthMm: spec.depthMm,
      mountingHeightMm: spec.mountingHeightMm,
      onPlinth: spec.onPlinth,
      panels: spec.panels.map((panel) => ({
        id: panel.id,
        role: panel.role,
        materialId: panel.materialId,
        lengthMm: panel.lengthMm,
        widthMm: panel.widthMm,
        thicknessMm: panel.thicknessMm,
        edgeBanding:
          panel.edgeBanding === null
            ? null
            : { materialId: panel.edgeBanding.materialId, edges: [...panel.edgeBanding.edges] },
        grain: panel.grain,
        hinge: panel.hinge,
        hardware: panel.hardware.map(serializeHardwareRow),
        orientation: panel.orientation,
        originMm: { x: panel.originMm.x, y: panel.originMm.y, z: panel.originMm.z }
      })),
      drawers: spec.drawers.map((drawer) => ({
        id: drawer.id,
        originMm: { x: drawer.originMm.x, y: drawer.originMm.y },
        widthMm: drawer.widthMm,
        heightMm: drawer.heightMm,
        insetMm: drawer.insetMm,
        roundSizes: drawer.roundSizes,
        frontGrain: drawer.frontGrain,
        frontMaterialId: drawer.frontMaterialId,
        boxMaterialId: drawer.boxMaterialId,
        bottomMaterialId: drawer.bottomMaterialId,
        edgeBandMaterialId: drawer.edgeBandMaterialId
      })),
      hardware: spec.hardware.map(serializeHardwareRow)
    }
  }
}

function serializeHardwareRow({ materialId, quantity, lengthMm }: CustomHardwareRow): CustomHardwareRow {
  return { materialId, quantity, lengthMm }
}

export function writeScene(scene: SceneDesign): SceneDesign {
  return {
    room: {
      widthMm: scene.room.widthMm,
      lengthMm: scene.room.lengthMm,
      wallHeightMm: scene.room.wallHeightMm
    },
    worktop: {
      enabled: scene.worktop.enabled,
      materialId: scene.worktop.materialId,
      frontOverhangMm: scene.worktop.frontOverhangMm
    },
    frontMaterialId: scene.frontMaterialId,
    plinth: { heightMm: scene.plinth.heightMm, materialId: scene.plinth.materialId },
    cabinets: scene.cabinets.map((cabinet) => ({
      id: cabinet.id,
      design: serializeDesign(cabinet.design),
      positionX: cabinet.positionX,
      positionZ: cabinet.positionZ,
      rotationDeg: cabinet.rotationDeg,
      frontMaterialId: cabinet.frontMaterialId,
      pieceId: cabinet.pieceId
    }))
  }
}

export function serializeProject(scene: SceneDesign, quote: ProjectQuote, metadata: ProjectMetadata): string {
  // Built field by field so the key order is fixed by this code, not by
  // whatever order the in-memory objects happened to be assembled in.
  const document: ProjectDocument = {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    metadata: {
      projectName: metadata.projectName,
      createdAt: metadata.createdAt,
      modifiedAt: metadata.modifiedAt,
      appVersion: metadata.appVersion
    },
    scene: writeScene(scene),
    quote: writeProjectQuote(quote)
  }
  return JSON.stringify(document, null, 2)
}

// ---------------------------------------------------------------------------
// Parse

const DOCUMENT_KEYS = ['schemaVersion', 'metadata', 'scene', 'quote'] as const
const METADATA_KEYS = ['projectName', 'createdAt', 'modifiedAt', 'appVersion'] as const
const SCENE_KEYS = ['room', 'worktop', 'frontMaterialId', 'plinth', 'cabinets'] as const
const PLINTH_KEYS = ['heightMm', 'materialId'] as const
const ROOM_KEYS = ['widthMm', 'lengthMm', 'wallHeightMm'] as const
const WORKTOP_KEYS = ['enabled', 'materialId', 'frontOverhangMm'] as const
const CABINET_KEYS = ['id', 'design', 'positionX', 'positionZ', 'rotationDeg', 'frontMaterialId', 'pieceId'] as const
const DESIGN_KEYS = ['kind', 'params'] as const
const CUSTOM_DESIGN_KEYS = ['kind', 'spec'] as const
const SPEC_KEYS = [
  'name',
  'widthMm',
  'heightMm',
  'depthMm',
  'mountingHeightMm',
  'onPlinth',
  'panels',
  'drawers',
  'hardware'
] as const
const PANEL_KEYS = [
  'id',
  'role',
  'materialId',
  'lengthMm',
  'widthMm',
  'thicknessMm',
  'edgeBanding',
  'grain',
  'hinge',
  'hardware',
  'orientation',
  'originMm'
] as const
const DRAWER_KEYS = [
  'id',
  'originMm',
  'widthMm',
  'heightMm',
  'insetMm',
  'roundSizes',
  'frontGrain',
  'frontMaterialId',
  'boxMaterialId',
  'bottomMaterialId',
  'edgeBandMaterialId'
] as const
const VEC3_KEYS = ['x', 'y', 'z'] as const
const VEC2_KEYS = ['x', 'y'] as const
const BANDING_KEYS = ['materialId', 'edges'] as const
const HARDWARE_KEYS = ['materialId', 'quantity', 'lengthMm'] as const

/** Re-throws parse errors from `decode` with the cabinet's id in front, so the UI can name it. */
function labelled<T>(label: string, decode: () => T): T {
  try {
    return decode()
  } catch (error) {
    if (error instanceof ProjectParseError) {
      throw new ProjectParseError(`${label}: ${error.message}`)
    }
    throw error
  }
}

function decodeMetadata(raw: unknown): ProjectMetadata {
  const record = requireRecord(raw, 'metadata')
  rejectUnknownKeys(record, 'metadata', METADATA_KEYS)
  return {
    projectName: requireString(record.projectName, 'metadata.projectName'),
    createdAt: requireDate(record.createdAt, 'metadata.createdAt'),
    modifiedAt: requireDate(record.modifiedAt, 'metadata.modifiedAt'),
    appVersion: requireString(record.appVersion, 'metadata.appVersion')
  }
}

function decodeRoom(raw: unknown): RoomDesign {
  const path = 'scene.room'
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, ROOM_KEYS)
  const room: RoomDesign = {
    widthMm: requireFiniteNumber(record.widthMm, `${path}.widthMm`),
    lengthMm: requireFiniteNumber(record.lengthMm, `${path}.lengthMm`),
    wallHeightMm: requireFiniteNumber(record.wallHeightMm, `${path}.wallHeightMm`)
  }
  const errors = validateRoom(room)
  if (errors.length > 0) {
    fail(errors.map((error) => `${path}.${error}`).join('; '))
  }
  return room
}

function decodeWorktop(raw: unknown): WorktopSettings {
  const path = 'scene.worktop'
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, WORKTOP_KEYS)
  const settings: WorktopSettings = {
    enabled: requireBoolean(record.enabled, `${path}.enabled`),
    // Never checked against the database: prices are not in the file.
    materialId: requireString(record.materialId, `${path}.materialId`),
    frontOverhangMm: requireFiniteNumber(record.frontOverhangMm, `${path}.frontOverhangMm`)
  }
  const errors = validateWorktopSettings(settings)
  if (errors.length > 0) {
    fail(errors.map((error) => `${path}.${error}`).join('; '))
  }
  return settings
}

function decodePlinth(raw: unknown): PlinthSettings {
  const path = 'scene.plinth'
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, PLINTH_KEYS)
  const settings: PlinthSettings = {
    heightMm: requireFiniteNumber(record.heightMm, `${path}.heightMm`),
    materialId: requireString(record.materialId, `${path}.materialId`)
  }
  const errors = validatePlinthSettings(settings)
  if (errors.length > 0) {
    fail(errors.map((error) => `${path}.${error}`).join('; '))
  }
  return settings
}

// --- custom pieces: the hand-written decoder (see customPiece.ts) ----------

function decodeVec3(raw: unknown, path: string): Vec3 {
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, VEC3_KEYS)
  return {
    x: requireFiniteNumber(record.x, `${path}.x`),
    y: requireFiniteNumber(record.y, `${path}.y`),
    z: requireFiniteNumber(record.z, `${path}.z`)
  }
}

function decodeVec2(raw: unknown, path: string): Vec2 {
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, VEC2_KEYS)
  return {
    x: requireFiniteNumber(record.x, `${path}.x`),
    y: requireFiniteNumber(record.y, `${path}.y`)
  }
}

function decodeEdgeBanding(raw: unknown, path: string): EdgeBanding | null {
  if (raw === undefined) {
    fail(`${path} is missing`)
  }
  if (raw === null) {
    return null
  }
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, BANDING_KEYS)
  return {
    materialId: requireString(record.materialId, `${path}.materialId`),
    edges: requireArray(record.edges, `${path}.edges`).map((edge, index) =>
      requireOneOf(edge, `${path}.edges[${index}]`, PANEL_EDGE_IDS)
    )
  }
}

function decodeCustomPanel(raw: unknown, path: string): CustomPanelSpec {
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, PANEL_KEYS)
  return {
    id: requireString(record.id, `${path}.id`),
    role: requireOneOf(record.role, `${path}.role`, CUSTOM_PANEL_ROLES),
    materialId: requireString(record.materialId, `${path}.materialId`),
    lengthMm: requireFiniteNumber(record.lengthMm, `${path}.lengthMm`),
    widthMm: requireFiniteNumber(record.widthMm, `${path}.widthMm`),
    thicknessMm: requireFiniteNumber(record.thicknessMm, `${path}.thicknessMm`),
    edgeBanding: decodeEdgeBanding(record.edgeBanding, `${path}.edgeBanding`),
    grain: requireOneOf(record.grain, `${path}.grain`, PANEL_GRAINS),
    hinge: record.hinge === null ? null : requireOneOf(record.hinge, `${path}.hinge`, HINGE_SIDES),
    hardware: requireArray(record.hardware, `${path}.hardware`).map((entry, index) =>
      decodeHardwareItem(entry, `${path}.hardware[${index}]`)
    ),
    orientation: requireOneOf(record.orientation, `${path}.orientation`, PANEL_ORIENTATIONS),
    originMm: decodeVec3(record.originMm, `${path}.originMm`)
  }
}

/** A drawer entry: where its front sits on the face and what it is made of; the rest is derived. */
function decodeCustomDrawer(raw: unknown, path: string): CustomDrawerSpec {
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, DRAWER_KEYS)
  return {
    id: requireString(record.id, `${path}.id`),
    originMm: decodeVec2(record.originMm, `${path}.originMm`),
    widthMm: requireFiniteNumber(record.widthMm, `${path}.widthMm`),
    heightMm: requireFiniteNumber(record.heightMm, `${path}.heightMm`),
    insetMm: requireFiniteNumber(record.insetMm, `${path}.insetMm`),
    roundSizes: requireBoolean(record.roundSizes, `${path}.roundSizes`),
    frontGrain: requireOneOf(record.frontGrain, `${path}.frontGrain`, FRONT_GRAINS),
    // Material ids are never checked against the database: prices are not in the file.
    frontMaterialId: requireString(record.frontMaterialId, `${path}.frontMaterialId`),
    boxMaterialId: requireString(record.boxMaterialId, `${path}.boxMaterialId`),
    bottomMaterialId: requireString(record.bottomMaterialId, `${path}.bottomMaterialId`),
    edgeBandMaterialId: requireString(record.edgeBandMaterialId, `${path}.edgeBandMaterialId`)
  }
}

function decodeHardwareItem(raw: unknown, path: string): CustomHardwareRow {
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, HARDWARE_KEYS)
  return {
    materialId: requireString(record.materialId, `${path}.materialId`),
    quantity: requireFiniteNumber(record.quantity, `${path}.quantity`),
    lengthMm: record.lengthMm === null ? null : requireFiniteNumber(record.lengthMm, `${path}.lengthMm`)
  }
}

/**
 * Shape and primitive types only; ranges, ids, the envelope and duplicates
 * are `validateDesign`'s (run by the caller), exactly as for a catalog kind.
 */
function decodeCustomPieceSpec(raw: unknown, path: string): CustomPieceSpec {
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, SPEC_KEYS)
  return {
    name: requireString(record.name, `${path}.name`),
    widthMm: requireFiniteNumber(record.widthMm, `${path}.widthMm`),
    heightMm: requireFiniteNumber(record.heightMm, `${path}.heightMm`),
    depthMm: requireFiniteNumber(record.depthMm, `${path}.depthMm`),
    mountingHeightMm: requireFiniteNumber(record.mountingHeightMm, `${path}.mountingHeightMm`),
    onPlinth: requireBoolean(record.onPlinth, `${path}.onPlinth`),
    panels: requireArray(record.panels, `${path}.panels`).map((entry, index) =>
      decodeCustomPanel(entry, `${path}.panels[${index}]`)
    ),
    drawers: requireArray(record.drawers, `${path}.drawers`).map((entry, index) =>
      decodeCustomDrawer(entry, `${path}.drawers[${index}]`)
    ),
    hardware: requireArray(record.hardware, `${path}.hardware`).map((entry, index) =>
      decodeHardwareItem(entry, `${path}.hardware[${index}]`)
    )
  }
}

// --- both families -----------------------------------------------------------

export function decodeCabinetDesign(raw: unknown, path: string): CabinetDesign {
  const record = requireRecord(raw, path)
  const kind = requireString(record.kind, `${path}.kind`)
  let design: CabinetDesign
  let valuesKey: 'params' | 'spec'
  if (kind === CUSTOM_PIECE_KIND) {
    rejectUnknownKeys(record, path, CUSTOM_DESIGN_KEYS)
    valuesKey = 'spec'
    design = { kind: CUSTOM_PIECE_KIND, spec: decodeCustomPieceSpec(record.spec, `${path}.spec`) }
  } else if (kind === COMPARTMENT_PIECE_KIND) {
    rejectUnknownKeys(record, path, CUSTOM_DESIGN_KEYS)
    valuesKey = 'spec'
    design = { kind: COMPARTMENT_PIECE_KIND, spec: decodeCompartmentPieceSpec(record.spec, `${path}.spec`) }
  } else {
    if (!isCabinetKind(kind)) {
      fail(
        `${path}.kind ${show(kind)} is not a known cabinet kind (known: ${[...CABINET_KINDS, CUSTOM_PIECE_KIND, COMPARTMENT_PIECE_KIND].join(', ')})`
      )
    }
    rejectUnknownKeys(record, path, DESIGN_KEYS)
    if (record.params === undefined) {
      fail(`${path}.params is missing`)
    }
    valuesKey = 'params'
    try {
      design = decodeDesign(kind, record.params)
    } catch (error) {
      // The registry's messages start with `params.`; give them their path.
      fail(`${path}.${error instanceof Error ? error.message : String(error)}`)
    }
  }
  const errors = validateDesign(design)
  if (errors.length > 0) {
    fail(errors.map((error) => `${path}.${valuesKey}.${error}`).join('; '))
  }
  return design
}

function decodeCabinet(raw: unknown, index: number, seen: Set<string>): PlacedCabinet {
  const path = `scene.cabinets[${index}]`
  const record = requireRecord(raw, path)
  rejectUnknownKeys(record, path, CABINET_KEYS)
  const id = requireString(record.id, `${path}.id`)
  if (cabinetNumberOf(id) === null) {
    fail(`${path}.id must look like cab-<n> (got ${show(id)})`)
  }
  if (seen.has(id)) {
    fail(`${path}.id is a duplicate: cabinet ${id} appears twice`)
  }
  seen.add(id)
  return labelled(`cabinet ${id}`, () => {
    const rotationDeg = record.rotationDeg
    if (!isRotationDegrees(rotationDeg)) {
      fail(
        `${path}.rotationDeg must be one of ${ROTATION_DEGREES.join(', ')} (got ${show(rotationDeg)})`
      )
    }
    const design = decodeCabinetDesign(record.design, `${path}.design`)
    const frontMaterialId =
      record.frontMaterialId === null
        ? null
        : requireString(record.frontMaterialId, `${path}.frontMaterialId`)
    if (isCustomPieceDesign(design) && frontMaterialId !== null) {
      fail(`${path}.frontMaterialId must be null on a custom piece`)
    }
    const pieceId =
      record.pieceId === null ? null : requireString(record.pieceId, `${path}.pieceId`)
    if (isPieceDesign(design) !== (pieceId !== null && pieceId !== '')) {
      fail(`${path}.pieceId must be ${isPieceDesign(design) ? 'an id' : 'null'} on ${design.kind}`)
    }
    return {
      id,
      design,
      positionX: requireFiniteNumber(record.positionX, `${path}.positionX`),
      positionZ: requireFiniteNumber(record.positionZ, `${path}.positionZ`),
      rotationDeg,
      frontMaterialId,
      pieceId
    }
  })
}

function decodeScene(raw: unknown): SceneDesign {
  const record = requireRecord(raw, 'scene')
  rejectUnknownKeys(record, 'scene', SCENE_KEYS)
  const room = decodeRoom(record.room)
  const worktop = decodeWorktop(record.worktop)
  const frontMaterialId = requireString(record.frontMaterialId, 'scene.frontMaterialId')
  const plinth = decodePlinth(record.plinth)
  if (record.cabinets === undefined) {
    fail('scene.cabinets is missing')
  }
  if (!Array.isArray(record.cabinets)) {
    fail(`scene.cabinets must be an array (got ${show(record.cabinets)})`)
  }
  const seen = new Set<string>()
  const cabinets = record.cabinets.map((entry: unknown, index) => decodeCabinet(entry, index, seen))
  const scene: SceneDesign = { room, worktop, frontMaterialId, plinth, cabinets }

  // Rule 10, applied to the file: refuse rather than repair.
  const pair = firstOverlappingPair(scene)
  if (pair !== null) {
    fail(`cabinets ${pair[0]} and ${pair[1]} overlap`)
  }
  for (const cabinet of cabinets) {
    if (!roomContainsRect(room, placedCabinetRect(cabinet))) {
      fail(`cabinet ${cabinet.id} lies outside the room`)
    }
  }
  return scene
}

function decodeDocument(raw: unknown): ProjectDocument {
  const record = requireRecord(raw, 'project file')
  rejectUnknownKeys(record, '', DOCUMENT_KEYS)
  if (record.schemaVersion !== PROJECT_SCHEMA_VERSION) {
    // Only reachable through a migration step that forgot to bump the version.
    fail(`schemaVersion must be ${PROJECT_SCHEMA_VERSION} after migration (got ${show(record.schemaVersion)})`)
  }
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    metadata: decodeMetadata(record.metadata),
    scene: decodeScene(record.scene),
    quote: decodeProjectQuote(record.quote)
  }
}

/** Validates the text of a `.mebo` file into a typed document; throws `ProjectParseError`. */
export function parseProject(text: string): ProjectDocument {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    fail(`not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  const record = requireRecord(raw, 'project file')
  const version = record.schemaVersion
  if (version === undefined) {
    fail('schemaVersion is missing')
  }
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    fail(`schemaVersion must be an integer (got ${show(version)})`)
  }
  if (version > PROJECT_SCHEMA_VERSION) {
    fail(
      `made with a newer version of the app (schema ${version}; this version reads up to ${PROJECT_SCHEMA_VERSION})`
    )
  }
  return decodeDocument(version < PROJECT_SCHEMA_VERSION ? migrateToCurrent(raw, version) : raw)
}
