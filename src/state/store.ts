import { create } from 'zustand'
import type { CabinetDesign } from '@core/cabinet'
import { checkCompartmentPiece, type PieceProblem } from '@core/compartment/check'
import { convertToLoosePanels, type ConversionProblem } from '@core/compartment/convert'
import { resizePiece, type PieceEdit, type PieceSize } from '@core/compartment/edit'
import { areaWidth, layoutPiece } from '@core/compartment/layout'
import { compartmentsOf, isSplit, MAX_DOOR_LEAF_MM } from '@core/compartment/spec'
import { createStarterSpec, type PieceStarter } from '@core/compartment/starters'
import { createDefaultDesign, type CabinetKind } from '@core/catalog/registry'
import {
  clampDesign,
  compartmentPieceOf,
  designFootprintSize,
  designResizedToWidth,
  designMountingHeightMm,
  designMustHangOnWall,
  designVerticalExtent,
  designWithMountingHeightMm,
  designWithWidthMm,
  isCompartmentPieceDesign,
  isCustomPieceDesign,
  isPieceDesign,
  sameDesign
} from '@core/design'
import {
  createDefaultCustomPieceSpec,
  pieceElementIds,
  CUSTOM_PIECE_KIND,
  type PieceAxis
} from '@core/customPiece'
import type { SnapKind } from '@core/elementSnap'
import { cabinetOverlapsOthers, firstOverlappingPair } from '@core/footprint'
import type { PriceDatabase } from '@core/materials'
import { PriceListError, type PriceListProblem } from '@core/priceListError'
import {
  acceptOffer,
  dragInRow,
  lineUpAfter,
  nudgeCabinet,
  placeFree,
  placeNew,
  placeOnAnotherWall,
  resizeInRow,
  resizeRoom,
  setDistanceFromWall,
  wallOf,
  type LineUp,
  type PlacementResult,
  type Refusal,
  type RowOffer,
  type WallSide
} from '@core/placement'
import { clampProjectQuote } from '@core/customerQuote/file'
import { createEmptyQuote, type ProjectQuote, type QuoteVersion } from '@core/customerQuote/types'
import { withSavedVersion } from '@core/customerQuote/versions'
import { isLegalAt } from '@core/rowFrame'
import { clampPlinthSettings, type PlinthSettings } from '@core/plinth'
import type { ProjectDocument } from '@core/project'
import type { SavedPiece } from '@core/savedPieces'
import type { MaterialRepository } from '@core/repository/MaterialRepository'
import { type RoomDesign, type WallId } from '@core/room'
import {
  createEmptyScene,
  effectiveFrontMaterialId,
  findPlacedCabinet,
  nextCabinetNumberFor,
  rotationStep,
  type PlacedCabinet,
  type SceneDesign
} from '@core/scene'
import { clampWorktopSettings, type WorktopSettings } from '@core/worktop'
import {
  endBurst,
  record,
  continuesBurst,
  recordChange,
  redo as redoHistory,
  undo as undoHistory,
  type History,
  EMPTY_HISTORY
} from './history'
import { loadStoredCustomerView, storeCustomerView } from './customerViewPref'
import { loadStoredShowDimensions, storeShowDimensions } from './dimensionsPref'
import { loadStoredLanguage, storeLanguage, type Language } from './language'
import {
  cabinetRemoved,
  enterEditor,
  isEditing,
  pickCompartment,
  reconcileElements,
  selectCompartments,
  selectElement as selectElementIn,
  type PieceEditorState,
  NO_EDITOR
} from './pieceEditor'
import { markOpened, markSaved, type ProjectStatus, NEW_PROJECT } from './projectStatus'
import { loadRecentProjects, storeRecentProjects, type RecentProject } from './recentProjects'

export type MaterialsLoadState = 'loading' | 'ready' | 'error'

export type MaterialsError = PriceListProblem | { readonly kind: 'other'; readonly detail: string }

function materialsErrorOf(error: unknown): MaterialsError {
  if (error instanceof PriceListError) {
    return error.problem
  }
  return { kind: 'other', detail: error instanceof Error ? error.message : String(error) }
}

export interface DoorsDoubled {
  readonly code: 'doors-doubled'
  readonly maxMm: number
  readonly count: number
}

export type PieceNotice = PieceProblem | ConversionProblem | DoorsDoubled

export type WorkflowStep = 'room' | 'cabinets' | 'finishes' | 'price'

export type PriceTab = 'quote' | 'build-up' | 'cut-list'

export type ViewMode = '3d' | 'front' | 'top'

export type PieceView = 'front' | '3d'

export interface SnapHint {
  readonly axis: PieceAxis
  readonly kind: SnapKind
}

interface WidthRun {
  readonly id: string
  readonly base: SceneDesign
  readonly last: SceneDesign
}

export interface WallOffer {
  readonly cabinetId: string
  readonly fromWidthMm: number
  readonly widthMm: number
  readonly wallId: WallId
  readonly refusal: Pick<Refusal, 'reason' | 'missingMm' | 'wallId'>
}

export type QuotePatch = Partial<Omit<ProjectQuote, 'editing' | 'versions'>>

interface AppState {
  readonly scene: SceneDesign
  /**
   * The scene as it was last saved, opened or created. The project is dirty
   * exactly when `scene` is not this reference (`isProjectDirty`): an undo
   * back to it clears the flag, an edit away from it sets it.
   */
  readonly savedScene: SceneDesign
  readonly quote: ProjectQuote
  readonly savedQuote: ProjectQuote
  readonly customerView: boolean
  readonly settingsOpen: boolean
  readonly priceTab: PriceTab
  /** Undo / redo over the scene (Phase 9); see `history.ts` for the model. */
  readonly history: History
  /**
   * The scene a pointer gesture (a drag) started from; null outside one.
   * While set, scene changes are not recorded — the gesture records its
   * base as ONE entry when it ends, or restores it when cancelled.
   */
  readonly gestureBase: SceneDesign | null
  readonly selectedCabinetId: string | null
  readonly nextCabinetNumber: number
  readonly fitViewNonce: number
  readonly priceDb: PriceDatabase | null
  readonly materialsState: MaterialsLoadState
  readonly materialsError: MaterialsError | null
  readonly language: Language
  /** Where the scene lives on disk (never whether it changed — see `savedScene`). */
  readonly project: ProjectStatus
  readonly recentProjects: readonly RecentProject[]
  /** The last failed open/save, shown until dismissed; never silent. */
  readonly projectError: string | null
  /** The piece editor: which custom piece is open, which of its elements is selected. */
  readonly editor: PieceEditorState
  /**
   * A project flow (New/Open/Save/close) is running, possibly with a native
   * dialog up. Windows already keeps real input away from the window while
   * a modal is shown; this makes the renderer refuse undo/redo on its own
   * as well, whatever path a key event takes.
   */
  readonly flowBusy: boolean
  /**
   * The last update the placement gate refused (the room holds no free
   * spot), for a short notice in the viewport. Not part of the document:
   * the scene, the history and the dirty flag are untouched by a refusal.
   * The nonce lets a repeated refusal restart the notice.
   */
  readonly gateNotice: GateNotice | null
  readonly widthRun: WidthRun | null
  readonly wallOffer: WallOffer | null
  readonly step: WorkflowStep
  readonly view: ViewMode
  readonly frontWall: WallId
  readonly doorsOpen: boolean
  readonly widthEditId: string | null
  readonly startersOpen: boolean
  readonly pieceView: PieceView
  readonly pieceDoorsHidden: boolean
  updateQuote: (patch: QuotePatch) => void
  recordQuoteVersion: (version: QuoteVersion) => void
  startQuoteVersion: () => void
  clearQuote: () => void
  setCustomerView: (on: boolean) => void
  setSettingsOpen: (open: boolean) => void
  setPriceTab: (tab: PriceTab) => void
  setStep: (step: WorkflowStep) => void
  setView: (view: ViewMode) => void
  setFrontWall: (wallId: WallId) => void
  toggleDoors: () => void
  editWidthOf: (id: string) => void
  clearWidthEdit: () => void
  acceptRowOffer: () => void
  acceptWallOffer: () => void
  dismissWallOffer: () => void
  setSelectedDistance: (side: WallSide, mm: number, coalesceKey?: string) => void
  setProjectFront: (materialId: string) => void
  setSelectedFront: (materialId: string | null) => void
  clearFrontOverrides: () => void
  updatePlinth: (patch: Partial<PlinthSettings>, coalesceKey?: string) => void
  /** The piece editor's dimension chains (Phase 12): a view preference, persisted, never in the document. */
  readonly showDimensions: boolean
  toggleDimensions: () => void
  /**
   * The snap a running gizmo drag just landed on (its own gaps are marked on
   * the chain); null outside a drag or when the grid or a free move landed.
   * Transient: cleared when the gesture ends, is cancelled, or the selection changes.
   */
  readonly snapHint: SnapHint | null
  setSnapHint: (hint: SnapHint | null) => void
  addCabinet: (kind: CabinetKind) => void
  /** Adds an empty custom piece (the name is the renderer's translated default) and opens its editor. */
  addCustomPiece: (name: string) => void
  openStarters: () => void
  closeStarters: () => void
  addCompartmentPiece: (starter: PieceStarter, name: string) => void
  addPieceCopy: (copy: Pick<SavedPiece, 'design' | 'frontMaterialId'>) => void
  setPieceView: (view: PieceView) => void
  togglePieceDoors: () => void
  selectCompartment: (id: string | null, add?: boolean) => void
  editPiece: (edit: PieceEdit, coalesceKey?: string) => void
  refusePiece: (problem: PieceProblem) => void
  convertPiece: () => void
  acceptLineUp: () => void
  enterPieceEditor: () => void
  exitPieceEditor: () => void
  selectElement: (elementId: string | null) => void
  duplicateSelected: () => void
  deleteSelected: () => void
  selectCabinet: (id: string | null) => void
  /**
   * Replaces the selected cabinet's design (clamped, then re-placed). A
   * `coalesceKey` names the field being edited so a burst (a slider drag)
   * is one undo entry; without one every call is its own entry.
   */
  updateSelectedDesign: (design: CabinetDesign, coalesceKey?: string) => void
  resizeSelectedWidth: (widthMm: number, coalesceKey?: string) => void
  /**
   * Resizes the selected compartment piece. Inside a gesture every frame is
   * computed from the scene the gesture started with, so passing a limit and
   * coming back leaves nothing behind (doors doubled on the way, for one).
   */
  resizeSelectedPiece: (size: PieceSize, coalesceKey?: string) => void
  /** Resizes the room, re-placing every cabinet into it (rejected if one cannot fit). */
  updateRoom: (room: RoomDesign, coalesceKey?: string) => void
  /** Replaces the scene's worktop settings (clamped); the slabs follow by derivation. */
  updateWorktop: (settings: WorktopSettings, coalesceKey?: string) => void
  /** Live drag frame (inside a gesture): snap applied; ignored when the snapped spot would overlap. */
  moveSelected: (positionX: number, positionZ: number) => void
  /** Drag end: the attempted position resolves to the nearest free spot. */
  dropSelected: (positionX: number, positionZ: number) => void
  /** Arrow keys in scene mode: a move by a delta through the gate, one entry per key burst. */
  nudgeSelected: (deltaX: number, deltaZ: number) => void
  /**
   * Live vertical drag frame (inside a gesture) of a hanging design: the
   * floor drag turned 90°. The height is clamped; one at which the cabinet
   * would overlap a neighbour is skipped (it stays at the last legal
   * height instead of jumping sideways). The drop goes through the gate.
   */
  moveSelectedVertically: (mountingHeightMm: number) => void
  rotateSelected: () => void
  /** A pointer gesture starts: remember the scene to record (or restore) when it ends. */
  beginGesture: () => void
  /** The gesture ends: one undo entry if the scene changed, none otherwise. */
  endGesture: () => void
  /** Escape mid-gesture: the scene goes back to the gesture's base, nothing is recorded. */
  cancelGesture: () => void
  undo: () => void
  redo: () => void
  /** Set by the project bridge around every flow; undo/redo are refused while true. */
  setFlowBusy: (busy: boolean) => void
  requestFitView: () => void
  loadMaterials: (repository: MaterialRepository) => Promise<void>
  setLanguage: (language: Language) => void
  /** File › New (after the unsaved guard): an empty scene, no file, clean, no history. */
  resetProject: () => void
  /** File › Open (after parsing): the file's scene, its creation stamp, clean, no history, room framed. */
  loadProject: (document: ProjectDocument, path: string) => void
  restoreProject: (document: ProjectDocument, path: string | null) => void
  markProjectSaved: (path: string, savedAt: string, written?: Pick<AppState, 'scene' | 'quote'>) => void
  setProjectError: (message: string | null) => void
  setRecentProjects: (list: readonly RecentProject[]) => void
  /** Clears the gate notice with that nonce; a newer notice stays. */
  dismissGateNotice: (nonce: number) => void
}

/**
 * What the gate refused: an add (nothing added, no id consumed), a room
 * resize (the old room stays), a rotation (the turned cabinet fits nowhere),
 * or any other change to the selected cabinet (a design edit, an X/Z value,
 * a nudge, a drop). A live drag frame held at its last legal pose is not a
 * refusal — the held cabinet is the drag's own feedback.
 */
export type GateRefusal = 'add' | 'room' | 'rotate' | 'change' | 'plinth' | 'front-zone' | 'corner' | 'no-wall'

export interface PendingOffer {
  readonly row: RowOffer
  readonly cabinetId: string | null
  readonly placedOn: WallId | null
  readonly design: CabinetDesign
  readonly frontMaterialId: string | null
  readonly pieceId: string | null
}

export interface GateNotice {
  readonly reason: GateRefusal | 'offer' | `placed-${WallId}` | 'piece' | 'line-up'
  readonly missingMm: number | null
  readonly offer: PendingOffer | null
  readonly wallId: WallId | null
  readonly problem: PieceNotice | null
  readonly lineUp: LineUp | null
  readonly nonce: number
}

export function isHistoryHidden(state: Pick<AppState, 'settingsOpen' | 'step' | 'priceTab'>): boolean {
  return state.settingsOpen || (state.step === 'price' && state.priceTab === 'quote')
}

/** Unsaved changes exist exactly when the scene or the quote is not the saved reference. */
export function isProjectDirty(
  state: Pick<AppState, 'scene' | 'savedScene' | 'quote' | 'savedQuote'>
): boolean {
  return state.scene !== state.savedScene || state.quote !== state.savedQuote
}

function quoteChange(state: Pick<AppState, 'quote' | 'savedQuote'>, next: ProjectQuote): Partial<AppState> {
  const text = JSON.stringify(next)
  if (text === JSON.stringify(state.quote)) {
    return {}
  }
  return { quote: text === JSON.stringify(state.savedQuote) ? state.savedQuote : next }
}

function selectedOf(state: Pick<AppState, 'scene' | 'selectedCabinetId'>): PlacedCabinet | undefined {
  return state.selectedCabinetId === null
    ? undefined
    : findPlacedCabinet(state.scene, state.selectedCabinetId)
}

function samePlacement(a: PlacedCabinet, b: PlacedCabinet): boolean {
  // Designs are compared by value: every edit builds a new design object, so
  // a reference test would call "the active door count clicked again" a
  // change. The reference check stays in front as the fast path.
  return (
    a.id === b.id &&
    a.positionX === b.positionX &&
    a.positionZ === b.positionZ &&
    a.rotationDeg === b.rotationDeg &&
    a.frontMaterialId === b.frontMaterialId &&
    a.pieceId === b.pieceId &&
    (a.design === b.design || sameDesign(a.design, b.design))
  )
}

function sameWorktop(a: WorktopSettings, b: WorktopSettings): boolean {
  return (
    a.enabled === b.enabled &&
    a.materialId === b.materialId &&
    a.frontOverhangMm === b.frontOverhangMm
  )
}

/** Same room, same worktop settings and the same cabinets in the same poses with the same design values. */
function sameScene(a: SceneDesign, b: SceneDesign): boolean {
  return (
    a.room.widthMm === b.room.widthMm &&
    a.room.lengthMm === b.room.lengthMm &&
    a.room.wallHeightMm === b.room.wallHeightMm &&
    sameWorktop(a.worktop, b.worktop) &&
    a.frontMaterialId === b.frontMaterialId &&
    a.plinth.heightMm === b.plinth.heightMm &&
    a.plinth.materialId === b.plinth.materialId &&
    a.cabinets.length === b.cabinets.length &&
    a.cabinets.every((cabinet, index) => samePlacement(cabinet, b.cabinets[index]))
  )
}

type SceneState = Pick<AppState, 'scene' | 'history' | 'gestureBase' | 'gateNotice'>

function withoutNotice(state: Pick<AppState, 'gateNotice'>): Partial<AppState> {
  return state.gateNotice === null ? {} : { gateNotice: null }
}

function withLineUpOnly(state: Pick<AppState, 'gateNotice'>): Partial<AppState> {
  const lineUp = state.gateNotice?.lineUp ?? null
  if (lineUp === null) {
    return withoutNotice(state)
  }
  return state.gateNotice?.reason === 'line-up' ? {} : refused(state, 'line-up')
}

/**
 * The one way a mutation lands, and the one place history is written. A
 * rejected placement (the gate handed the scene back unchanged), a
 * placement that resolved to where the cabinet already stood (a click
 * without a drag) and an edit that lands on the same design values (a pick
 * that is already active) are all no-ops: the scene reference stays, no
 * entry, not dirty, no re-render.
 * Inside a gesture the scene moves without an entry — the gesture records
 * its base once, at the end. Dirty needs no bookkeeping: it is
 * `scene !== savedScene`.
 */
function sceneChange(state: SceneState, scene: SceneDesign, key: string | null = null): Partial<AppState> {
  if (scene === state.scene || sameScene(state.scene, scene)) {
    return {}
  }
  if (state.gestureBase !== null) {
    return { scene, ...withoutNotice(state) }
  }
  const now = Date.now()
  const burstStart = continuesBurst(state.history, key, now) ? state.history.past.at(-1) : undefined
  const next = burstStart !== undefined && sameScene(burstStart, scene) ? burstStart : scene
  return {
    scene: next,
    history: recordChange(state.history, state.scene, next, key, now),
    ...withoutNotice(state)
  }
}

/** The gate said no: only the notice changes (scene, history and dirty flag stay as they are). */
function refused(
  state: Pick<AppState, 'gateNotice'>,
  reason: GateNotice['reason'],
  missingMm: number | null = null,
  offer: PendingOffer | null = null,
  detail: Partial<Pick<GateNotice, 'wallId' | 'problem' | 'lineUp'>> = {}
): Pick<AppState, 'gateNotice'> {
  const nonce = (state.gateNotice?.nonce ?? 0) + 1
  const lineUp = state.gateNotice?.lineUp ?? null
  return {
    gateNotice: { reason, missingMm, offer, wallId: null, problem: null, lineUp, ...detail, nonce }
  }
}

function pieceRefused(
  state: Pick<AppState, 'gateNotice'>,
  problem: PieceNotice
): Pick<AppState, 'gateNotice'> {
  return refused(state, 'piece', null, null, { problem })
}

function problemOf(design: CabinetDesign): PieceProblem | null {
  return isCompartmentPieceDesign(design) ? checkCompartmentPiece(design.spec) : null
}

function doubledDoors(before: CabinetDesign, after: CabinetDesign): DoorsDoubled | null {
  if (!isCompartmentPieceDesign(before) || !isCompartmentPieceDesign(after)) {
    return null
  }
  const old = layoutPiece(before.spec).doors
  const doors = layoutPiece(after.spec).doors
  const doubled = doors.some((door) => {
    const was = old.find((other) => other.ownerId === door.ownerId && other.groupIndex === door.groupIndex)
    return (
      was !== undefined &&
      was.group.leaves < door.group.leaves &&
      areaWidth(was.front) !== areaWidth(door.front)
    )
  })
  return doubled
    ? {
        code: 'doors-doubled',
        maxMm: MAX_DOOR_LEAF_MM,
        count: doors.reduce((sum, door) => sum + door.group.leaves, 0)
      }
    : null
}

function landed(
  state: SceneState,
  result: PlacementResult,
  key: string | null,
  reason: GateRefusal
): Partial<AppState> {
  return result.ok
    ? sceneChange(state, result.scene, key)
    : refused(state, result.reason === 'space' ? reason : result.reason, result.missingMm, null, {
        wallId: result.wallId
      })
}

function withLineUp(state: SceneState, change: Partial<AppState>): Partial<AppState> {
  if (change.scene === undefined) {
    return change
  }
  const lineUp = lineUpAfter(state.gateNotice?.lineUp?.base ?? state.scene, change.scene)
  return lineUp === null ? change : { ...change, ...refused(state, 'line-up', null, null, { lineUp }) }
}

function hangs(cabinet: PlacedCabinet): boolean {
  return designMountingHeightMm(cabinet.design) !== null
}

/** A scoped coalescing key, or null (never coalesce) when the caller gave none. */
function scoped(prefix: string, key: string | undefined): string | null {
  return key === undefined ? null : `${prefix}:${key}`
}

function reconcileEditor(editor: PieceEditorState, design: CabinetDesign): PieceEditorState {
  if (isCustomPieceDesign(design)) {
    return selectCompartments(reconcileElements(editor, pieceElementIds(design.spec)), [])
  }
  if (!isCompartmentPieceDesign(design)) {
    return NO_EDITOR
  }
  const { root } = design.spec
  const known = compartmentsOf(root).map((node) => node.id)
  const kept = editor.selectedCompartmentIds.filter((id) => known.includes(id))
  return selectCompartments(
    reconcileElements(editor, []),
    kept.length === 0 && !isSplit(root) ? [root.id] : kept
  )
}

/**
 * After a scene arrives from history (undo, redo, a cancelled gesture): the
 * transient state is reconciled, never restored. A selection whose cabinet
 * is gone is dropped; the editor closes if its piece is gone and forgets an
 * element (a panel or a drawer) that is gone.
 */
function reconcileWith(
  state: Pick<AppState, 'selectedCabinetId' | 'editor'>,
  scene: SceneDesign
): Pick<AppState, 'selectedCabinetId' | 'editor'> {
  const selectedCabinetId =
    state.selectedCabinetId !== null && findPlacedCabinet(scene, state.selectedCabinetId) !== undefined
      ? state.selectedCabinetId
      : null
  let editor = state.editor
  if (editor.editingPieceId !== null) {
    const piece = findPlacedCabinet(scene, editor.editingPieceId)
    editor = piece === undefined ? NO_EDITOR : reconcileEditor(editor, piece.design)
  }
  return { selectedCabinetId, editor }
}

/**
 * Adds a design as the next `cab-<n>` and selects it, or changes nothing when
 * the room holds no free spot (the id is not consumed).
 */
function addDesign(
  state: SceneState & Pick<AppState, 'nextCabinetNumber' | 'selectedCabinetId' | 'view' | 'frontWall'>,
  design: CabinetDesign,
  copy: { readonly frontMaterialId: string | null } | null = null
): Partial<AppState> {
  const frontMaterialId = copy?.frontMaterialId ?? null
  const shown = state.view === 'front' ? state.frontWall : null
  const beside = selectedOf(state)
  const meant = (beside === undefined ? null : wallOf(state.scene, beside)) ?? shown ?? 'back'
  const id = `cab-${state.nextCabinetNumber}`
  const pieceId = isPieceDesign(design) ? crypto.randomUUID() : null
  const result = placeNew(
    state.scene,
    { id, design, frontMaterialId, pieceId },
    {
      besideId: state.selectedCabinetId,
      wallId: shown,
      matchBelow: copy === null
    }
  )
  const offer: PendingOffer | null =
    result.offer === null
      ? null
      : {
          row: result.offer,
          cabinetId: result.ok ? id : null,
          placedOn: result.ok ? result.wallId : null,
          design,
          frontMaterialId,
          pieceId
        }
  if (!result.ok) {
    return offer === null
      ? refused(state, result.reason === 'space' ? 'add' : result.reason, result.missingMm, null, {
          wallId: result.wallId
        })
      : refused(state, 'offer', null, offer)
  }
  const elsewhere =
    result.wallId === null || result.wallId === meant ? {} : refused(state, `placed-${result.wallId}`, null, null, { lineUp: null })
  return {
    ...sceneChange(state, result.scene),
    ...(offer === null ? elsewhere : refused(state, 'offer', null, offer, { lineUp: null })),
    ...shownWall(state, result.wallId),
    selectedCabinetId: id,
    nextCabinetNumber: state.nextCabinetNumber + 1
  }
}

function openEditor(
  id: string,
  design: CabinetDesign
): Pick<AppState, 'editor' | 'step' | 'view' | 'startersOpen' | 'pieceDoorsHidden'> {
  const root = isCompartmentPieceDesign(design) ? design.spec.root : null
  return {
    editor: selectCompartments(enterEditor(id), root === null || isSplit(root) ? [] : [root.id]),
    step: 'cabinets',
    view: '3d',
    startersOpen: false,
    pieceDoorsHidden: false
  }
}

function withUpdated(scene: SceneDesign, updated: PlacedCabinet): SceneDesign {
  return {
    ...scene,
    cabinets: scene.cabinets.map((cabinet) => (cabinet.id === updated.id ? updated : cabinet))
  }
}

function wallOfSelected(
  state: Pick<AppState, 'view' | 'selectedCabinetId'>,
  scene: SceneDesign
): Partial<AppState> {
  const selected =
    state.selectedCabinetId === null ? undefined : findPlacedCabinet(scene, state.selectedCabinetId)
  return selected === undefined ? {} : shownWall(state, wallOf(scene, selected))
}

function shownWall(state: Pick<AppState, 'view'>, wallId: WallId | null): Partial<AppState> {
  return state.view === 'front' && wallId !== null ? { frontWall: wallId } : {}
}

/**
 * A pose change of one cabinet through the gate: the resolved scene as one
 * change (which may be none, when it resolved to where the cabinet stood),
 * or the refusal notice.
 */
function placeThroughGate(
  state: SceneState & Pick<AppState, 'gateNotice'>,
  updated: PlacedCabinet,
  key: string | null = null,
  reason: GateRefusal = 'change'
): Partial<AppState> {
  const placed = placeFree(state.scene, updated)
  return placed === null
    ? refused(state, reason !== 'rotate' && designMustHangOnWall(updated.design) ? 'no-wall' : reason)
    : sceneChange(state, placed, key)
}

/** A fresh document: the given scene is both the present and the saved reference, with no history and no notice. */
function freshDocument(
  scene: SceneDesign,
  quote: ProjectQuote
): Pick<
  AppState,
  'scene' | 'savedScene' | 'quote' | 'savedQuote' | 'history' | 'gestureBase' | 'gateNotice' | 'widthRun' | 'wallOffer'
> {
  return {
    scene,
    savedScene: scene,
    quote,
    savedQuote: quote,
    history: EMPTY_HISTORY,
    gestureBase: null,
    gateNotice: null,
    widthRun: null,
    wallOffer: null
  }
}

function startOfWork(
  step: WorkflowStep
): Pick<AppState, 'step' | 'view' | 'frontWall' | 'doorsOpen' | 'widthEditId' | 'startersOpen'> {
  return { step, view: '3d', frontWall: 'back', doorsOpen: false, widthEditId: null, startersOpen: false }
}

function designBefore(state: Pick<AppState, 'scene' | 'gestureBase'>, placed: PlacedCabinet): CabinetDesign {
  return (findPlacedCabinet(state.gestureBase ?? state.scene, placed.id) ?? placed).design
}

function designChange(
  state: AppState,
  selected: PlacedCabinet,
  design: CabinetDesign,
  coalesceKey: string | undefined,
  shown: CabinetDesign = designBefore(state, selected)
): Partial<AppState> {
  const clamped = clampDesign(design)
  const problem = problemOf(clamped)
  if (problem !== null) {
    return pieceRefused(state, problem)
  }
  const updated: PlacedCabinet = { ...selected, design: clamped }
  const before = designFootprintSize(selected.design)
  const after = designFootprintSize(clamped)
  const key = scoped(selected.id, coalesceKey)
  const sameFootprint = after.widthMm === before.widthMm && after.depthMm === before.depthMm
  const onWall = wallOf(state.scene, selected) !== null
  const oldHeight = designVerticalExtent(selected.design)
  const newHeight = designVerticalExtent(clamped)
  const sameHeight = newHeight.bottomMm === oldHeight.bottomMm && newHeight.topMm === oldHeight.topMm
  const mustHang = designMustHangOnWall(clamped)
  const mayStay = onWall || !mustHang || sameHeight
  const hungNow = mustHang && !designMustHangOnWall(selected.design)
  const change: Partial<AppState> =
    sameFootprint && mayStay && isLegalAt(state.scene, updated)
      ? sceneChange(state, withUpdated(state.scene, updated), key)
      : !onWall || hungNow
        ? placeThroughGate(state, updated, key)
        : sameFootprint
          ? refused(state, 'change')
          : landed(state, resizeInRow(state.scene, updated), key, 'change')
  if (change.scene === undefined) {
    return change
  }
  const doubled = doubledDoors(shown, clamped)
  const told = doubled === null ? change : { ...change, ...pieceRefused(state, doubled) }
  return {
    ...(after.widthMm === before.widthMm || hangs(updated) ? told : withLineUp(state, told)),
    editor: reconcileEditor(state.editor, clamped)
  }
}

function rowBefore(state: Pick<AppState, 'scene' | 'widthRun'>, id: string): SceneDesign {
  const run = state.widthRun
  return run !== null && run.id === id && run.last === state.scene ? run.base : state.scene
}

function wallOfferFor(
  state: Pick<AppState, 'scene' | 'widthRun'>,
  id: string,
  widthMm: number
): { readonly offer: WallOffer; readonly scene: SceneDesign } | null {
  const scene = rowBefore(state, id)
  const placed = findPlacedCabinet(scene, id)
  const shown = findPlacedCabinet(state.scene, id)
  if (placed === undefined || shown === undefined || wallOf(scene, placed) === null) {
    return null
  }
  const design = clampDesign(designResizedToWidth(placed.design, widthMm))
  if (designFootprintSize(design).widthMm !== widthMm || problemOf(design) !== null) {
    return null
  }
  const updated = { ...placed, design }
  const refusal = resizeInRow(scene, updated)
  const moved = refusal.ok ? null : placeOnAnotherWall(scene, updated)
  return refusal.ok || moved === null || moved.wallId === null
    ? null
    : {
        scene: moved.scene,
        offer: {
          cabinetId: id,
          fromWidthMm: designFootprintSize(shown.design).widthMm,
          widthMm,
          wallId: moved.wallId,
          refusal: {
            reason: refusal.reason,
            missingMm: refusal.missingMm,
            wallId: refusal.wallId
          }
        }
      }
}

function widthChange(
  state: AppState,
  widthMm: number,
  coalesceKey: string | undefined
): Partial<AppState> {
  const current = selectedOf(state)
  if (current === undefined) {
    return {}
  }
  const base = rowBefore(state, current.id)
  const selected = findPlacedCabinet(base, current.id) ?? current
  const design = designResizedToWidth(selected.design, Math.round(widthMm))
  const change = designChange({ ...state, scene: base }, selected, design, coalesceKey, designBefore(state, current))
  if (change.scene === undefined && change.gateNotice !== undefined) {
    const found = wallOfferFor(state, current.id, designFootprintSize(clampDesign(design)).widthMm)
    return found === null
      ? { ...change, wallOffer: null }
      : { ...withLineUpOnly(state), wallOffer: found.offer }
  }
  const scene = change.scene ?? base
  const landing = sceneChange(state, scene, scoped(current.id, coalesceKey))
  return landing.scene === undefined
    ? {}
    : {
        ...landing,
        ...((change.gateNotice ?? null) === null ? {} : { gateNotice: change.gateNotice }),
        editor: change.editor ?? reconcileEditor(state.editor, selected.design),
        widthRun: { id: current.id, base, last: landing.scene }
      }
}

// Scene invariant: every mutation that adds or moves a cabinet goes through
// core/placement.ts or core/snap.ts (or is rejected), so the store never holds overlaps.
// While the piece editor is open the scene-level gestures (select, move,
// rotate, duplicate) are no-ops: the UI hides them, and this backs that up.
export const useAppStore = create<AppState>((set) => ({
  ...freshDocument(createEmptyScene(), createEmptyQuote()),
  customerView: loadStoredCustomerView(),
  settingsOpen: false,
  priceTab: 'quote',
  selectedCabinetId: null,
  nextCabinetNumber: 1,
  fitViewNonce: 0,
  priceDb: null,
  materialsState: 'loading',
  materialsError: null,
  language: loadStoredLanguage(),
  project: NEW_PROJECT,
  recentProjects: loadRecentProjects(),
  projectError: null,
  editor: NO_EDITOR,
  flowBusy: false,
  gateNotice: null,
  step: 'room',
  view: '3d',
  frontWall: 'back',
  doorsOpen: false,
  widthEditId: null,
  startersOpen: false,
  pieceView: 'front',
  pieceDoorsHidden: false,
  showDimensions: loadStoredShowDimensions(),
  snapHint: null,

  updateQuote: (patch) =>
    set((state) => (state.quote.editing ? quoteChange(state, clampProjectQuote({ ...state.quote, ...patch })) : {})),

  recordQuoteVersion: (version) => set((state) => quoteChange(state, withSavedVersion(state.quote, version))),

  startQuoteVersion: () => set((state) => quoteChange(state, { ...state.quote, editing: true, date: null })),

  clearQuote: () => set((state) => quoteChange(state, createEmptyQuote())),

  setCustomerView: (on) => {
    storeCustomerView(on)
    set({ customerView: on, ...(on ? { settingsOpen: false, priceTab: 'quote' } : {}) })
  },

  setSettingsOpen: (open) => set((state) => ({ settingsOpen: open && !state.customerView })),

  setPriceTab: (tab) => set((state) => ({ priceTab: state.customerView ? 'quote' : tab })),

  setStep: (step) => set({ step, settingsOpen: false, editor: NO_EDITOR, snapHint: null, startersOpen: false }),

  setView: (view) =>
    set((state) => {
      if (isEditing(state.editor)) {
        return {}
      }
      const selected = selectedOf(state)
      const wallId = selected === undefined ? null : wallOf(state.scene, selected)
      if (view !== 'front' || selected === undefined) {
        return { view }
      }
      return wallId === null ? { view, selectedCabinetId: null } : { view, frontWall: wallId }
    }),

  setFrontWall: (wallId) =>
    set((state) => {
      const selected = selectedOf(state)
      const hidden =
        selected !== undefined && !isEditing(state.editor) && wallOf(state.scene, selected) !== wallId
      return { frontWall: wallId, ...(hidden ? { selectedCabinetId: null, ...withLineUpOnly(state) } : {}) }
    }),

  toggleDoors: () => set((state) => ({ doorsOpen: !state.doorsOpen })),

  editWidthOf: (id) =>
    set((state) =>
      isEditing(state.editor) || findPlacedCabinet(state.scene, id) === undefined
        ? {}
        : {
            ...withLineUpOnly(state),
            selectedCabinetId: id,
            widthEditId: id,
            step: 'cabinets',
            startersOpen: false
          }
    ),

  clearWidthEdit: () => set({ widthEditId: null }),

  acceptWallOffer: () =>
    set((state) => {
      const { wallOffer } = state
      if (wallOffer === null) {
        return {}
      }
      const found = wallOfferFor(state, wallOffer.cabinetId, wallOffer.widthMm)
      if (found === null) {
        return { wallOffer: null }
      }
      const { editingPieceId } = state.editor
      return {
        ...sceneChange(state, found.scene),
        ...(editingPieceId === null || editingPieceId === wallOffer.cabinetId
          ? { selectedCabinetId: wallOffer.cabinetId, ...shownWall(state, found.offer.wallId) }
          : {}),
        wallOffer: null
      }
    }),

  dismissWallOffer: () => set({ wallOffer: null }),

  acceptRowOffer: () =>
    set((state) => {
      const offer = state.gateNotice?.offer ?? null
      if (offer === null || (isEditing(state.editor) && offer.cabinetId !== state.editor.editingPieceId)) {
        return {}
      }
      const design = clampDesign(designWithWidthMm(offer.design, offer.row.widthMm))
      const problem = problemOf(design)
      if (problem !== null) {
        return pieceRefused(state, problem)
      }
      const id = offer.cabinetId ?? `cab-${state.nextCabinetNumber}`
      const result = acceptOffer(
        { ...state.scene, cabinets: state.scene.cabinets.filter((cabinet) => cabinet.id !== id) },
        { id, design, frontMaterialId: offer.frontMaterialId, pieceId: offer.pieceId },
        offer.row
      )
      if (!result.ok) {
        return landed(state, result, null, 'add')
      }
      const change = { ...sceneChange(state, result.scene), gateNotice: null }
      return {
        ...(designMountingHeightMm(design) === null ? withLineUp(state, change) : change),
        ...shownWall(state, result.wallId),
        selectedCabinetId: id,
        nextCabinetNumber: offer.cabinetId === null ? state.nextCabinetNumber + 1 : state.nextCabinetNumber
      }
    }),

  setSelectedDistance: (side, mm, coalesceKey) =>
    set((state) => {
      const selected = selectedOf(state)
      if (selected === undefined || isEditing(state.editor)) {
        return {}
      }
      const change = landed(
        state,
        setDistanceFromWall(state.scene, selected.id, side, Math.round(mm)),
        scoped(selected.id, coalesceKey),
        'change'
      )
      return hangs(selected) ? change : withLineUp(state, change)
    }),

  setProjectFront: (materialId) =>
    set((state) => sceneChange(state, { ...state.scene, frontMaterialId: materialId })),

  setSelectedFront: (materialId) =>
    set((state) => {
      const selected = selectedOf(state)
      if (selected === undefined || isCustomPieceDesign(selected.design)) {
        return {}
      }
      return sceneChange(state, {
        ...state.scene,
        cabinets: state.scene.cabinets.map((cabinet) =>
          cabinet.id === selected.id ? { ...cabinet, frontMaterialId: materialId } : cabinet
        )
      })
    }),

  clearFrontOverrides: () =>
    set((state) =>
      sceneChange(state, {
        ...state.scene,
        cabinets: state.scene.cabinets.map((cabinet) =>
          cabinet.frontMaterialId === null ? cabinet : { ...cabinet, frontMaterialId: null }
        )
      })
    ),

  updatePlinth: (patch, coalesceKey) =>
    set((state) => {
      const next: SceneDesign = {
        ...state.scene,
        plinth: clampPlinthSettings({ ...state.scene.plinth, ...patch })
      }
      return firstOverlappingPair(next) === null
        ? sceneChange(state, next, scoped('plinth', coalesceKey))
        : refused(state, 'plinth')
    }),

  toggleDimensions: () =>
    set((state) => {
      const showDimensions = !state.showDimensions
      storeShowDimensions(showDimensions)
      return { showDimensions }
    }),

  setSnapHint: (hint) =>
    set((state) =>
      state.snapHint?.axis === hint?.axis && state.snapHint?.kind === hint?.kind ? {} : { snapHint: hint }
    ),

  addCabinet: (kind) =>
    set((state) => (isEditing(state.editor) ? {} : addDesign(state, createDefaultDesign(kind)))),

  addCustomPiece: (name) =>
    set((state) => {
      if (isEditing(state.editor)) {
        return {}
      }
      const design: CabinetDesign = { kind: CUSTOM_PIECE_KIND, spec: createDefaultCustomPieceSpec(name) }
      const added = addDesign(state, design)
      const addedId = added.selectedCabinetId
      if (typeof addedId !== 'string') {
        return added // the refusal notice, nothing else
      }
      return { ...added, ...openEditor(addedId, design) }
    }),

  openStarters: () =>
    set((state) => (isEditing(state.editor) ? {} : { startersOpen: true, step: 'cabinets' })),

  closeStarters: () => set({ startersOpen: false }),

  addCompartmentPiece: (starter, name) =>
    set((state) => {
      if (isEditing(state.editor)) {
        return {}
      }
      const design = compartmentPieceOf(createStarterSpec(starter, name))
      const added = addDesign(state, design)
      const addedId = added.selectedCabinetId
      return typeof addedId !== 'string' ? added : { ...added, ...openEditor(addedId, design) }
    }),

  addPieceCopy: ({ design, frontMaterialId }) =>
    set((state) => (isEditing(state.editor) ? {} : addDesign(state, design, { frontMaterialId }))),

  setPieceView: (pieceView) => set({ pieceView }),

  togglePieceDoors: () => set((state) => ({ pieceDoorsHidden: !state.pieceDoorsHidden })),

  selectCompartment: (id, add = false) =>
    set((state) => ({ editor: pickCompartment(state.editor, id, add) })),

  editPiece: (edit, coalesceKey) =>
    set((state) => {
      const selected = selectedOf(state)
      if (selected === undefined || !isCompartmentPieceDesign(selected.design)) {
        return {}
      }
      const change = designChange(state, selected, compartmentPieceOf(edit.spec), coalesceKey)
      const accepted =
        change.scene !== undefined || sameDesign(selected.design, compartmentPieceOf(edit.spec))
      return accepted
        ? { ...change, editor: selectCompartments(change.editor ?? state.editor, edit.selectedIds) }
        : change
    }),

  refusePiece: (problem) => set((state) => (isEditing(state.editor) ? pieceRefused(state, problem) : {})),

  convertPiece: () =>
    set((state) => {
      const selected = selectedOf(state)
      if (selected === undefined || !isCompartmentPieceDesign(selected.design)) {
        return {}
      }
      const converted = convertToLoosePanels(
        selected.design.spec,
        effectiveFrontMaterialId(state.scene, selected)
      )
      if (!converted.ok) {
        return pieceRefused(state, converted.problem)
      }
      const design: CabinetDesign = { kind: CUSTOM_PIECE_KIND, spec: converted.spec }
      return {
        ...sceneChange(state, withUpdated(state.scene, { ...selected, design, frontMaterialId: null })),
        ...openEditor(selected.id, design)
      }
    }),

  acceptLineUp: () =>
    set((state) => {
      const scene = state.gateNotice?.lineUp?.scene ?? null
      return scene === null ? {} : { ...sceneChange(state, scene), gateNotice: null }
    }),

  enterPieceEditor: () =>
    set((state) => {
      const selected = selectedOf(state)
      if (
        selected === undefined ||
        !(isCustomPieceDesign(selected.design) || isCompartmentPieceDesign(selected.design))
      ) {
        return {}
      }
      return openEditor(selected.id, selected.design)
    }),

  exitPieceEditor: () => set({ editor: NO_EDITOR, snapHint: null }),

  selectElement: (elementId) =>
    set((state) => ({ editor: selectElementIn(state.editor, elementId), snapHint: null })),

  duplicateSelected: () =>
    set((state) => {
      const selected = selectedOf(state)
      if (selected === undefined || isEditing(state.editor)) {
        return {}
      }
      return addDesign(state, selected.design, selected)
    }),

  deleteSelected: () =>
    set((state) => {
      const removedId = state.selectedCabinetId
      if (removedId === null) {
        return {}
      }
      return {
        ...sceneChange(state, {
          ...state.scene,
          cabinets: state.scene.cabinets.filter((cabinet) => cabinet.id !== removedId)
        }),
        selectedCabinetId: null,
        editor: cabinetRemoved(state.editor, removedId)
      }
    }),

  selectCabinet: (id) =>
    set((state) => {
      if (isEditing(state.editor)) {
        return {}
      }
      const picked = id === null ? undefined : findPlacedCabinet(state.scene, id)
      return {
        selectedCabinetId: id,
        ...(id === state.selectedCabinetId ? {} : withLineUpOnly(state)),
        ...(picked === undefined ? {} : shownWall(state, wallOf(state.scene, picked)))
      }
    }),

  resizeSelectedWidth: (widthMm, coalesceKey) =>
    set((state) => widthChange(state, widthMm, coalesceKey)),

  resizeSelectedPiece: (size, coalesceKey) =>
    set((state) => {
      if (size.widthMm !== undefined && size.heightMm === undefined && size.depthMm === undefined) {
        return widthChange(state, size.widthMm, coalesceKey)
      }
      const base = state.gestureBase ?? state.scene
      const selected = base.cabinets.find((cabinet) => cabinet.id === state.selectedCabinetId)
      if (selected === undefined || !isCompartmentPieceDesign(selected.design)) {
        return {}
      }
      const design = compartmentPieceOf(resizePiece(selected.design.spec, size))
      const change = designChange({ ...state, scene: base }, selected, design, coalesceKey)
      const backAtBase = change.scene === undefined && change.gateNotice === undefined && state.scene !== base
      return backAtBase
        ? { scene: base, ...withoutNotice(state), editor: reconcileEditor(state.editor, selected.design) }
        : change
    }),

  updateSelectedDesign: (design, coalesceKey) =>
    set((state) => {
      const selected = selectedOf(state)
      return selected === undefined ? {} : designChange(state, selected, design, coalesceKey)
    }),

  updateRoom: (room, coalesceKey) =>
    set((state) => {
      return withLineUp(
        state,
        landed(state, resizeRoom(state.scene, room), scoped('room', coalesceKey), 'room')
      )
    }),

  updateWorktop: (settings, coalesceKey) =>
    set((state) =>
      sceneChange(
        state,
        { ...state.scene, worktop: clampWorktopSettings(settings) },
        scoped('worktop', coalesceKey)
      )
    ),

  moveSelected: (positionX, positionZ) =>
    set((state) => {
      const selected = selectedOf(state)
      if (selected === undefined || isEditing(state.editor)) {
        return {}
      }
      const next = dragInRow(state.gestureBase ?? state.scene, selected.id, positionX, positionZ)
      return next === null ? {} : sceneChange(state, next)
    }),

  dropSelected: (positionX, positionZ) =>
    set((state) => {
      const selected = selectedOf(state)
      if (selected === undefined || isEditing(state.editor)) {
        return {}
      }
      const next = dragInRow(state.gestureBase ?? state.scene, selected.id, positionX, positionZ)
      if (next !== null) {
        return sceneChange(state, next)
      }
      return placeThroughGate(state, {
        ...selected,
        positionX: Math.round(positionX),
        positionZ: Math.round(positionZ)
      })
    }),

  nudgeSelected: (deltaX, deltaZ) =>
    set((state) => {
      const selected = selectedOf(state)
      if (selected === undefined || isEditing(state.editor)) {
        return {}
      }
      const nudged = nudgeCabinet(state.scene, selected, deltaX, deltaZ)
      return nudged === null
        ? refused(state, designMustHangOnWall(selected.design) ? 'no-wall' : 'change')
        : sceneChange(state, nudged, scoped(selected.id, 'nudge'))
    }),

  moveSelectedVertically: (mountingHeightMm) =>
    set((state) => {
      const selected = selectedOf(state)
      if (selected === undefined || isEditing(state.editor)) {
        return {}
      }
      const hung = designWithMountingHeightMm(selected.design, mountingHeightMm)
      if (hung === null) {
        return {}
      }
      const next: PlacedCabinet = { ...selected, design: clampDesign(hung) }
      if (designMustHangOnWall(next.design) && wallOf(state.scene, selected) === null) {
        const placed = placeFree(state.scene, next)
        return placed === null ? {} : sceneChange(state, placed)
      }
      const others = state.scene.cabinets.filter((cabinet) => cabinet.id !== selected.id)
      if (cabinetOverlapsOthers(next, others, state.scene.plinth.heightMm)) {
        return {} // blocked at the last legal height; the drop resolves
      }
      return sceneChange(state, {
        ...state.scene,
        cabinets: state.scene.cabinets.map((cabinet) =>
          cabinet.id === selected.id ? next : cabinet
        )
      })
    }),

  rotateSelected: () =>
    set((state) => {
      const selected = selectedOf(state)
      if (selected === undefined || isEditing(state.editor)) {
        return {}
      }
      return placeThroughGate(
        state,
        { ...selected, rotationDeg: rotationStep(selected.rotationDeg) },
        null,
        'rotate'
      )
    }),

  beginGesture: () =>
    set((state) =>
      state.gestureBase !== null
        ? {}
        : { gestureBase: state.scene, history: endBurst(state.history) }
    ),

  endGesture: () =>
    set((state) => {
      const base = state.gestureBase
      if (base === null) {
        return {}
      }
      if (base === state.scene || sameScene(base, state.scene)) {
        return { gestureBase: null, snapHint: null, scene: base }
      }
      return { gestureBase: null, snapHint: null, history: record(state.history, base, null, Date.now()) }
    }),

  cancelGesture: () =>
    set((state) => {
      const base = state.gestureBase
      if (base === null) {
        return {}
      }
      return { gestureBase: null, snapHint: null, scene: base, ...withoutNotice(state), ...reconcileWith(state, base) }
    }),

  undo: () =>
    set((state) => {
      if (state.gestureBase !== null || state.flowBusy || isHistoryHidden(state)) {
        return {}
      }
      const step = undoHistory(state.history, state.scene)
      if (step === null) {
        return {}
      }
      return {
        scene: step.present,
        history: step.history,
        widthRun: null,
        ...withoutNotice(state),
        ...reconcileWith(state, step.present),
        ...wallOfSelected(state, step.present)
      }
    }),

  redo: () =>
    set((state) => {
      if (state.gestureBase !== null || state.flowBusy || isHistoryHidden(state)) {
        return {}
      }
      const step = redoHistory(state.history, state.scene)
      if (step === null) {
        return {}
      }
      return {
        scene: step.present,
        history: step.history,
        widthRun: null,
        ...withoutNotice(state),
        ...reconcileWith(state, step.present),
        ...wallOfSelected(state, step.present)
      }
    }),

  setFlowBusy: (busy) => set((state) => (state.flowBusy === busy ? {} : { flowBusy: busy })),

  requestFitView: () => set((state) => ({ fitViewNonce: state.fitViewNonce + 1 })),

  setLanguage: (language) => {
    storeLanguage(language)
    set({ language })
  },

  loadMaterials: async (repository) => {
    set({ materialsState: 'loading', materialsError: null })
    try {
      const priceDb = await repository.loadPriceDatabase()
      set({ priceDb, materialsState: 'ready' })
    } catch (error) {
      // A failed (re)load leaves no prices rather than stale ones beside an
      // error: the panel shows the error alone, as at a failed start.
      set({
        priceDb: null,
        materialsState: 'error',
        materialsError: materialsErrorOf(error)
      })
    }
  },

  resetProject: () =>
    set((state) => ({
      ...freshDocument(createEmptyScene(), createEmptyQuote()),
      ...startOfWork('room'),
      selectedCabinetId: null,
      nextCabinetNumber: 1,
      project: NEW_PROJECT,
      projectError: null,
      editor: NO_EDITOR,
      fitViewNonce: state.fitViewNonce + 1
    })),

  loadProject: (document, path) =>
    set((state) => ({
      ...freshDocument(document.scene, document.quote),
      ...startOfWork('cabinets'),
      selectedCabinetId: null,
      // One above the highest loaded id, so an added cabinet can never collide.
      nextCabinetNumber: nextCabinetNumberFor(document.scene),
      project: markOpened(path, document.metadata.createdAt),
      projectError: null,
      editor: NO_EDITOR,
      fitViewNonce: state.fitViewNonce + 1
    })),

  restoreProject: (document, path) =>
    set((state) => ({
      ...freshDocument(document.scene, document.quote),
      ...startOfWork('cabinets'),
      savedScene: { ...document.scene },
      selectedCabinetId: null,
      nextCabinetNumber: nextCabinetNumberFor(document.scene),
      project: path === null ? NEW_PROJECT : markOpened(path, document.metadata.createdAt),
      projectError: null,
      editor: NO_EDITOR,
      fitViewNonce: state.fitViewNonce + 1
    })),

  markProjectSaved: (path, savedAt, written) =>
    set((state) => ({
      savedScene: (written ?? state).scene,
      savedQuote: (written ?? state).quote,
      project: markSaved(state.project, path, savedAt)
    })),

  setProjectError: (message) => set({ projectError: message }),

  setRecentProjects: (list) => {
    storeRecentProjects(list)
    set({ recentProjects: list })
  },

  dismissGateNotice: (nonce) =>
    set((state) => {
      if (state.gateNotice === null || state.gateNotice.nonce !== nonce) {
        return {}
      }
      return state.gateNotice.reason === 'line-up' ? { gateNotice: null } : withLineUpOnly(state)
    })
}))

useAppStore.subscribe((state, before) => {
  const changed: Partial<AppState> = {}
  if (state.widthRun !== null && state.selectedCabinetId !== before.selectedCabinetId) {
    Object.assign(changed, { widthRun: null })
  }
  const { wallOffer } = state
  if (wallOffer !== null && state.scene !== before.scene) {
    const placed = findPlacedCabinet(state.scene, wallOffer.cabinetId)
    const waiting =
      placed !== undefined && designFootprintSize(placed.design).widthMm === wallOffer.fromWidthMm
    const next = waiting ? wallOfferFor(state, wallOffer.cabinetId, wallOffer.widthMm) : null
    Object.assign(changed, { wallOffer: next?.offer ?? null })
  }
  if (Object.keys(changed).length > 0) {
    useAppStore.setState(changed)
  }
})
