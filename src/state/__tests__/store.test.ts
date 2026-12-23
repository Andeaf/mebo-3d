import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEmptyQuote } from '@core/customerQuote/types'
import type { BaseCabinetParams } from '@core/cabinet'
import { isCustomPieceDesign } from '@core/design'
import { addPresetPanel, CUSTOM_PIECE_KIND, type CustomPieceSpec } from '@core/customPiece'
import { commitPieceEdit, fitInteriorPanels, interiorFitPending } from '@core/customPieceFit'
import { PROJECT_SCHEMA_VERSION, type ProjectDocument } from '@core/project'
import { sceneHasOverlap } from '@core/footprint'
import { findPlacedCabinet, type PlacedCabinet, type SceneDesign } from '@core/scene'
import { COALESCE_WINDOW_MS } from '@state/history'
import { isProjectDirty, useAppStore } from '@state/store'
import { startWithBaseCabinet } from './startFixture'

/**
 * The zustand store under node: no React, no DOM (the localStorage reads
 * fall back). Every case starts from the initial state; `Date` is faked so
 * the coalescing window is deterministic.
 */
const store = useAppStore

function state(): ReturnType<typeof store.getState> {
  return store.getState()
}

function pastLength(): number {
  return state().history.past.length
}

function futureLength(): number {
  return state().history.future.length
}

function cabinetIds(): string[] {
  return state().scene.cabinets.map((cabinet) => cabinet.id)
}

function selected(): PlacedCabinet {
  const id = state().selectedCabinetId
  const placed = id === null ? undefined : findPlacedCabinet(state().scene, id)
  if (placed === undefined) {
    throw new Error('nothing selected')
  }
  return placed
}

function selectedSpec(): CustomPieceSpec {
  const design = selected().design
  if (!isCustomPieceDesign(design)) {
    throw new Error('the selected cabinet is not a custom piece')
  }
  return design.spec
}

function baseParams(): BaseCabinetParams {
  const design = selected().design
  if (design.kind !== 'base-cabinet') {
    throw new Error('expected a base cabinet')
  }
  return design.params
}

/** Sets a base-cabinet width on the selected cabinet, as the width slider does. */
function setWidth(widthMm: number, coalesce: boolean): void {
  state().updateSelectedDesign(
    { kind: 'base-cabinet', params: { ...baseParams(), widthMm } },
    coalesce ? 'widthMm' : undefined
  )
}

function setHeight(heightMm: number): void {
  state().updateSelectedDesign({ kind: 'base-cabinet', params: { ...baseParams(), heightMm } }, 'heightMm')
}

function at(ms: number): void {
  vi.setSystemTime(ms)
}

beforeEach(() => {
  startWithBaseCabinet()
  vi.useFakeTimers()
  at(0)
})

afterEach(() => {
  vi.useRealTimers()
})

const NO_DETAIL = { wallId: null, problem: null, lineUp: null }

describe('one entry per discrete mutation', () => {
  it('add, duplicate, rotate and delete each record one entry; undo walks them back', () => {
    state().addCabinet('base-cabinet')
    state().duplicateSelected()
    state().rotateSelected()
    state().deleteSelected()
    expect(pastLength()).toBe(4)
    expect(cabinetIds()).toEqual(['cab-1', 'cab-2'])

    state().undo()
    expect(cabinetIds()).toEqual(['cab-1', 'cab-2', 'cab-3'])
    expect(findPlacedCabinet(state().scene, 'cab-3')?.rotationDeg).toBe(90)
    state().undo()
    expect(findPlacedCabinet(state().scene, 'cab-3')?.rotationDeg).toBe(0)
    state().undo()
    expect(cabinetIds()).toEqual(['cab-1', 'cab-2'])
    state().undo()
    expect(cabinetIds()).toEqual(['cab-1'])
    expect(pastLength()).toBe(0)
    expect(futureLength()).toBe(4)
  })

  it('undo of an add drops the selection of the vanished cabinet; redo brings the same id back', () => {
    state().addCabinet('wall-cabinet')
    expect(state().selectedCabinetId).toBe('cab-2')
    const counter = state().nextCabinetNumber

    state().undo()
    expect(cabinetIds()).toEqual(['cab-1'])
    expect(state().selectedCabinetId).toBeNull()
    expect(state().nextCabinetNumber).toBe(counter) // ids are never reused

    state().redo()
    expect(cabinetIds()).toEqual(['cab-1', 'cab-2'])
    expect(state().selectedCabinetId).toBeNull() // selection is not part of the document
  })

  it('a mutation after an undo clears the redo stack', () => {
    state().addCabinet('base-cabinet')
    state().undo()
    expect(futureLength()).toBe(1)
    state().addCabinet('tall-cabinet')
    expect(futureLength()).toBe(0)
    expect(cabinetIds()).toEqual(['cab-1', 'cab-3'])
  })

  it('undo and redo are refused while a project flow (a native dialog) is running', () => {
    state().addCabinet('base-cabinet')
    state().setFlowBusy(true)
    state().undo()
    expect(cabinetIds()).toEqual(['cab-1', 'cab-2'])
    state().setFlowBusy(false)
    state().undo()
    expect(cabinetIds()).toEqual(['cab-1'])
    state().setFlowBusy(true)
    state().redo()
    expect(cabinetIds()).toEqual(['cab-1'])
    state().setFlowBusy(false)
    state().redo()
    expect(cabinetIds()).toEqual(['cab-1', 'cab-2'])
  })

  it('undo and redo with empty stacks change nothing', () => {
    const before = state().scene
    state().undo()
    state().redo()
    expect(state().scene).toBe(before)
  })
})

describe('pointer gestures', () => {
  it('a drag is one entry, recorded at the end from the scene before the drag', () => {
    const start = selected()
    const before = state().scene
    state().beginGesture()
    state().moveSelected(start.positionX + 100, start.positionZ)
    state().moveSelected(start.positionX + 200, start.positionZ)
    state().moveSelected(start.positionX + 300, start.positionZ)
    expect(pastLength()).toBe(0)
    expect(selected().positionX).toBe(start.positionX + 300)
    state().dropSelected(start.positionX + 300, start.positionZ)
    state().endGesture()
    expect(pastLength()).toBe(1)
    expect(state().gestureBase).toBeNull()

    state().undo()
    expect(state().scene).toBe(before)
    expect(selected().positionX).toBe(start.positionX)
  })

  it('a click without a drag records nothing', () => {
    const start = selected()
    state().beginGesture()
    state().dropSelected(start.positionX, start.positionZ)
    state().endGesture()
    expect(pastLength()).toBe(0)
    expect(isProjectDirty(state())).toBe(false)
  })

  it('cancelGesture restores the base scene and records nothing', () => {
    const start = selected()
    const before = state().scene
    state().beginGesture()
    state().moveSelected(start.positionX + 300, start.positionZ)
    expect(state().scene).not.toBe(before)
    state().cancelGesture()
    expect(state().scene).toBe(before)
    expect(state().gestureBase).toBeNull()
    expect(pastLength()).toBe(0)
  })

  it('undo and redo are ignored while a gesture is running', () => {
    state().addCabinet('base-cabinet')
    state().beginGesture()
    state().undo()
    expect(cabinetIds()).toEqual(['cab-1', 'cab-2'])
    state().endGesture()
    state().undo()
    expect(cabinetIds()).toEqual(['cab-1'])
    state().beginGesture()
    state().redo()
    expect(cabinetIds()).toEqual(['cab-1'])
    state().endGesture()
  })

  it('a second beginGesture inside a gesture is ignored; end and cancel without one are no-ops', () => {
    const start = selected()
    state().beginGesture()
    const base = state().gestureBase
    state().moveSelected(start.positionX + 100, start.positionZ)
    state().beginGesture()
    expect(state().gestureBase).toBe(base)
    state().cancelGesture()
    state().endGesture()
    state().cancelGesture()
    expect(pastLength()).toBe(0)
    expect(state().scene).toBe(base)
  })
})

describe('coalescing bursts', () => {
  it('a slider burst on one field is one entry; another field starts another', () => {
    at(0)
    setWidth(610, true)
    at(400)
    setWidth(620, true)
    at(800)
    setWidth(630, true)
    expect(pastLength()).toBe(1)

    at(900)
    setHeight(740)
    expect(pastLength()).toBe(2)

    state().undo()
    expect(baseParams().heightMm).toBe(720)
    expect(baseParams().widthMm).toBe(630)
    state().undo()
    expect(baseParams().widthMm).toBe(600)
  })

  it('a pause longer than the window splits the burst', () => {
    at(0)
    setWidth(610, true)
    at(COALESCE_WINDOW_MS + 1)
    setWidth(620, true)
    expect(pastLength()).toBe(2)
  })

  it('an edit without a key never coalesces', () => {
    at(0)
    setWidth(610, false)
    at(10)
    setWidth(620, false)
    expect(pastLength()).toBe(2)
  })

  it('room and worktop edits coalesce under their own keys', () => {
    const room = state().scene.room
    at(0)
    state().updateRoom({ ...room, widthMm: 4100 }, 'widthMm')
    at(100)
    state().updateRoom({ ...room, widthMm: 4200 }, 'widthMm')
    expect(pastLength()).toBe(1)
    const worktop = state().scene.worktop
    at(200)
    state().updateWorktop({ ...worktop, frontOverhangMm: 40 }, 'frontOverhangMm')
    at(300)
    state().updateWorktop({ ...worktop, frontOverhangMm: 42 }, 'frontOverhangMm')
    expect(pastLength()).toBe(2)
    state().undo()
    expect(state().scene.worktop.frontOverhangMm).toBe(30)
    expect(state().scene.room.widthMm).toBe(4200)
  })

  it('a burst does not continue across an undo', () => {
    at(0)
    setWidth(610, true)
    state().undo()
    at(10)
    setWidth(620, true)
    expect(pastLength()).toBe(1)
    expect(futureLength()).toBe(0)
  })
})

/** Three 1200 × 700 base cabinets: they fit a 4000-wide room, not a 2000 × 2000 one. */
function threeWideCabinets(): void {
  for (let i = 0; i < 3; i += 1) {
    if (i > 0) {
      state().addCabinet('base-cabinet')
    }
    const design = selected().design
    if (design.kind === 'base-cabinet') {
      state().updateSelectedDesign({
        kind: 'base-cabinet',
        params: { ...design.params, widthMm: 1200, depthMm: 700 }
      })
    }
  }
  expect(cabinetIds()).toEqual(['cab-1', 'cab-2', 'cab-3'])
}

/** Tiles the 2000 × 2000 minimum room with 1200- and 800-wide cabinets so nothing else fits anywhere. */
function packedRoom(): void {
  const design = selected().design
  if (design.kind !== 'base-cabinet') {
    throw new Error('expected a base cabinet')
  }
  const tiles = [
    [1200, 700, -400, -650],
    [1200, 700, -400, 50],
    [800, 700, 600, -650],
    [800, 700, 600, 50],
    [1200, 600, -400, 700],
    [800, 600, 600, 700]
  ]
  const scene: SceneDesign = {
    ...state().scene,
    room: { ...state().scene.room, widthMm: 2000, lengthMm: 2000 },
    cabinets: tiles.map(([widthMm, depthMm, positionX, positionZ], index) => ({
      id: `cab-${index + 1}`,
      design: { kind: 'base-cabinet', params: { ...design.params, widthMm, depthMm } },
      positionX,
      positionZ,
      rotationDeg: 0,
      frontMaterialId: null, pieceId: null
    }))
  }
  expect(sceneHasOverlap(scene)).toBe(false)
  store.setState({ scene, selectedCabinetId: 'cab-6', nextCabinetNumber: 7 })
}

describe('rejected updates', () => {
  it('a room shrink no cabinet fits into leaves the scene and the history untouched', () => {
    threeWideCabinets()
    const entries = pastLength()
    const before = state().scene

    state().updateRoom({ ...before.room, widthMm: 2000, lengthMm: 2000 }, 'widthMm')
    expect(state().scene).toBe(before)
    expect(pastLength()).toBe(entries)
  })

  it('a refused room shrink raises the room notice; the document is untouched and clean', () => {
    threeWideCabinets()
    state().markProjectSaved('C:\\k\\a.mebo', '2026-10-12T00:00:00.000Z')
    const before = state().scene
    const entries = pastLength()
    state().updateRoom({ ...before.room, widthMm: 2000, lengthMm: 2000 }, 'widthMm')
    expect(state().gateNotice).toEqual({ reason: 'room', missingMm: 1600, offer: null, ...NO_DETAIL, nonce: 1 })
    expect(state().scene).toBe(before)
    expect(pastLength()).toBe(entries)
    expect(isProjectDirty(state())).toBe(false)
    // Held against the wall: every further refusal is a NEW notice (restarts the strip).
    state().updateRoom({ ...before.room, widthMm: 2000, lengthMm: 2000 }, 'widthMm')
    expect(state().gateNotice).toEqual({ reason: 'room', missingMm: 1600, offer: null, ...NO_DETAIL, nonce: 2 })
  })

  it('a refused add raises the add notice and consumes no id', () => {
    packedRoom()
    const before = state().scene
    const entries = pastLength()
    const nextNumber = state().nextCabinetNumber
    state().addCabinet('base-cabinet')
    expect(state().gateNotice).toEqual({ reason: 'add', missingMm: null, offer: null, ...NO_DETAIL, nonce: 1 })
    expect(state().scene).toBe(before)
    expect(pastLength()).toBe(entries)
    expect(state().nextCabinetNumber).toBe(nextNumber)
    state().duplicateSelected()
    expect(state().gateNotice).toEqual({ reason: 'add', missingMm: null, offer: null, ...NO_DETAIL, nonce: 2 })
    state().addCustomPiece('Maatwerk')
    expect(state().gateNotice).toEqual({ reason: 'add', missingMm: null, offer: null, ...NO_DETAIL, nonce: 3 })
    expect(state().editor.editingPieceId).toBeNull()
    expect(state().scene).toBe(before)
  })

  it('a refused rotation and a refused change raise their notices', () => {
    packedRoom()
    const before = state().scene
    const entries = pastLength()
    state().rotateSelected()
    expect(state().gateNotice).toEqual({ reason: 'rotate', missingMm: null, offer: null, ...NO_DETAIL, nonce: 1 })
    expect(state().scene).toBe(before)
    // Widening the 800-wide filler to 1200 fits nowhere.
    state().updateSelectedDesign({ kind: 'base-cabinet', params: { ...baseParams(), widthMm: 1200 } }, 'widthMm')
    expect(state().gateNotice).toEqual({ reason: 'change', missingMm: null, offer: null, ...NO_DETAIL, nonce: 2 })
    expect(state().scene).toBe(before)
    expect(pastLength()).toBe(entries)
    expect(isProjectDirty(state())).toBe(true) // it was dirty before; a refusal changes nothing
  })

  it('widening in a full row names the missing mm; the other cabinets move when it fits', () => {
    state().setSelectedDistance('left', 0)
    for (const widthMm of [1200, 1200, 940]) {
      state().addCabinet('base-cabinet')
      setWidth(widthMm, false)
    }
    state().selectCabinet('cab-2')
    const before = state().scene
    setWidth(1000, false)
    setWidth(1100, false)
    expect(state().gateNotice).toBeNull()
    expect(findPlacedCabinet(state().scene, 'cab-4')?.positionX).toBe(1370)
    state().undo()
    state().undo()
    expect(state().scene).toBe(before)
    state().selectCabinet('cab-1')
    setWidth(700, false)
    expect(state().gateNotice).toEqual({ reason: 'change', missingMm: 40, offer: null, ...NO_DETAIL, nonce: 1 })
    expect(state().scene).toBe(before)
  })

  it('offers the remainder of the row; one click takes it, one undo step back', () => {
    state().setSelectedDistance('left', 0)
    for (const widthMm of [1200, 1200, 600]) {
      state().addCabinet('base-cabinet')
      setWidth(widthMm, false)
    }
    state().addCabinet('base-cabinet')
    const elsewhere = selected()
    expect(state().gateNotice).toEqual({
      reason: 'offer',
      missingMm: null,
      offer: {
        row: { wallId: 'back', fromMm: 1600, widthMm: 400 },
        cabinetId: 'cab-5',
        placedOn: 'left',
        design: elsewhere.design,
        frontMaterialId: null, pieceId: null
      },
      ...NO_DETAIL,
      nonce: 1
    })
    const entries = pastLength()
    state().acceptRowOffer()
    expect(state().gateNotice).toBeNull()
    expect(selected()).toMatchObject({ id: 'cab-5', positionX: 1800, positionZ: -1220, rotationDeg: 0 })
    expect(baseParams().widthMm).toBe(400)
    expect(pastLength()).toBe(entries + 1)
    state().undo()
    expect(findPlacedCabinet(state().scene, 'cab-5')).toEqual(elsewhere)
  })

  it('a nudge into a wall is not a refusal (the gate resolved it) and raises nothing', () => {
    const placed = selected()
    state().nudgeSelected(0, -100) // the default cabinet already backs onto the back wall
    expect(selected().positionZ).toBe(placed.positionZ)
    expect(state().gateNotice).toBeNull()
  })

  it('dismissing uses the nonce: a stale dismiss leaves a newer notice up; New clears it', () => {
    threeWideCabinets()
    const room = state().scene.room
    state().updateRoom({ ...room, widthMm: 2000, lengthMm: 2000 })
    state().updateRoom({ ...room, widthMm: 2000, lengthMm: 2000 })
    expect(state().gateNotice?.nonce).toBe(2)
    state().dismissGateNotice(1)
    expect(state().gateNotice?.nonce).toBe(2)
    state().dismissGateNotice(2)
    expect(state().gateNotice).toBeNull()
    // The nonce only tells consecutive notices apart; after a dismiss it starts over.
    state().updateRoom({ ...room, widthMm: 2000, lengthMm: 2000 })
    expect(state().gateNotice?.nonce).toBe(1)
    state().resetProject()
    expect(state().gateNotice).toBeNull()
  })

  it('a design edit that changes nothing records nothing', () => {
    const entries = pastLength()
    const before = state().scene
    state().rotateSelected() // 0 → 90 is a change …
    state().rotateSelected()
    state().rotateSelected()
    state().rotateSelected() // … and back to 0 is four entries, but
    expect(pastLength()).toBe(entries + 4)
    expect(state().scene).not.toBe(before)
    // a no-op drop is not one.
    const placed = selected()
    state().dropSelected(placed.positionX, placed.positionZ)
    expect(pastLength()).toBe(entries + 4)
  })
})

describe('the piece editor', () => {
  it('spec edits are entries; undo drops a vanished panel selection and closes a vanished piece', () => {
    state().addCustomPiece('Test')
    expect(state().editor.editingPieceId).toBe('cab-2')
    expect(pastLength()).toBe(1)

    const added = addPresetPanel(selectedSpec(), 'side')
    if (added === null) {
      throw new Error('preset refused')
    }
    state().updateSelectedDesign({ kind: CUSTOM_PIECE_KIND, spec: added.spec })
    state().selectElement(added.panelId)
    expect(pastLength()).toBe(2)
    expect(state().editor.selectedElementId).toBe('panel-1')

    state().undo()
    expect(selectedSpec().panels).toHaveLength(0)
    expect(state().editor.editingPieceId).toBe('cab-2') // the piece is still there
    expect(state().editor.selectedElementId).toBeNull()

    state().undo()
    expect(cabinetIds()).toEqual(['cab-1'])
    expect(state().editor.editingPieceId).toBeNull()
    expect(state().selectedCabinetId).toBeNull()

    state().redo()
    state().redo()
    expect(state().editor.editingPieceId).toBeNull() // edit-mode is not part of the document
    expect(findPlacedCabinet(state().scene, 'cab-2')?.design.kind).toBe(CUSTOM_PIECE_KIND)
  })

  it('"fit interior panels now" is one entry, and a shell edit through commitPieceEdit is one entry with its re-fit', () => {
    state().addCustomPiece('Test')
    for (const preset of ['side', 'side', 'top', 'bottom', 'back', 'divider'] as const) {
      const added = addPresetPanel(selectedSpec(), preset)
      if (added === null) {
        throw new Error('preset refused')
      }
      state().updateSelectedDesign({ kind: CUSTOM_PIECE_KIND, spec: added.spec })
    }
    // The divider pushed into the back through the fields (an override).
    const pierced = {
      ...selectedSpec(),
      panels: selectedSpec().panels.map((p) => (p.id === 'panel-6' ? { ...p, originMm: { ...p.originMm, z: 0 } } : p))
    }
    state().updateSelectedDesign({ kind: CUSTOM_PIECE_KIND, spec: pierced })
    const entries = pastLength()
    expect(interiorFitPending(selectedSpec())).toBe(true)
    state().updateSelectedDesign({ kind: CUSTOM_PIECE_KIND, spec: fitInteriorPanels(selectedSpec(), null) })
    expect(pastLength()).toBe(entries + 1)
    expect(selectedSpec().panels[5].originMm.z).toBe(4)
    state().undo()
    expect(selectedSpec().panels[5].originMm.z).toBe(0)
    expect(pastLength()).toBe(entries)

    // The back re-thicknessed: the editor commits the edit with its re-fit as ONE entry.
    const before = selectedSpec()
    const thicker = { ...before, panels: before.panels.map((p) => (p.id === 'panel-5' ? { ...p, thicknessMm: 6 } : p)) }
    state().updateSelectedDesign({ kind: CUSTOM_PIECE_KIND, spec: commitPieceEdit(before, thicker) })
    expect(pastLength()).toBe(entries + 1)
    expect(selectedSpec().panels[5].originMm.z).toBe(7) // recess 1 + 6
    state().undo()
    expect(selectedSpec().panels[5].originMm.z).toBe(0)
  })

  it('the dimension chains toggle is a view preference: on by default, no entry, never dirty', () => {
    state().markProjectSaved('C:\\k\\a.mebo', '2026-10-12T12:00:00.000Z')
    state().addCustomPiece('Test')
    const entries = pastLength()
    const sceneBefore = state().scene
    expect(state().showDimensions).toBe(true)
    state().toggleDimensions()
    expect(state().showDimensions).toBe(false)
    state().toggleDimensions()
    expect(state().showDimensions).toBe(true)
    expect(pastLength()).toBe(entries)
    expect(state().scene).toBe(sceneBefore)
    state().undo() // the add
    expect(isProjectDirty(state())).toBe(false)
    expect(state().showDimensions).toBe(true) // not part of the document
  })

  it('a gesture cancelled inside the editor drops a panel selection whose panel is gone', () => {
    state().addCustomPiece('Test')
    state().beginGesture()
    const added = addPresetPanel(selectedSpec(), 'shelf')
    if (added === null) {
      throw new Error('preset refused')
    }
    state().updateSelectedDesign({ kind: CUSTOM_PIECE_KIND, spec: added.spec })
    state().selectElement(added.panelId)
    state().cancelGesture()
    expect(selectedSpec().panels).toHaveLength(0)
    expect(state().editor.selectedElementId).toBeNull()
    expect(state().editor.editingPieceId).toBe('cab-2')
  })
})

describe('dirty follows the saved reference', () => {
  it('save clears, edit sets, undo back to the saved scene clears, redo sets', () => {
    expect(isProjectDirty(state())).toBe(false)
    state().addCabinet('base-cabinet')
    expect(isProjectDirty(state())).toBe(true)

    state().markProjectSaved('C:\\k\\Keuken.mebo', '2026-09-19T10:00:00.000Z')
    expect(isProjectDirty(state())).toBe(false)
    expect(state().project.name).toBe('Keuken')
    expect(pastLength()).toBe(1) // save keeps the history

    state().addCabinet('base-cabinet')
    expect(isProjectDirty(state())).toBe(true)
    state().undo()
    expect(isProjectDirty(state())).toBe(false)
    state().redo()
    expect(isProjectDirty(state())).toBe(true)
    state().undo()
    state().undo() // before the save point
    expect(isProjectDirty(state())).toBe(true)
    state().redo()
    expect(isProjectDirty(state())).toBe(false)
  })

  it('an edit made while the save was being written stays dirty', () => {
    state().addCabinet('base-cabinet')
    const written = state().scene
    state().addCabinet('base-cabinet')
    state().markProjectSaved('C:\\k\\Keuken.mebo', '2026-12-22T10:00:00.000Z', { scene: written, quote: state().quote })
    expect(isProjectDirty(state())).toBe(true)
    state().undo()
    expect(isProjectDirty(state())).toBe(false)
  })

  it('reset and load start a clean document with no history', () => {
    state().addCabinet('base-cabinet')
    state().resetProject()
    expect(pastLength()).toBe(0)
    expect(futureLength()).toBe(0)
    expect(isProjectDirty(state())).toBe(false)
    expect(state().savedScene).toBe(state().scene)

    state().addCabinet('base-cabinet')
    const document: ProjectDocument = {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      metadata: {
        projectName: 'Badkamer',
        createdAt: '2026-01-01T00:00:00.000Z',
        modifiedAt: '2026-01-02T00:00:00.000Z',
        appVersion: '0.9.0'
      },
      scene: { ...state().savedScene, cabinets: [] },
      quote: createEmptyQuote()
    }
    state().loadProject(document, 'D:\\Badkamer.mebo')
    expect(pastLength()).toBe(0)
    expect(isProjectDirty(state())).toBe(false)
    expect(state().savedScene).toBe(document.scene)
    state().undo()
    expect(state().scene).toBe(document.scene)
  })
})

describe('scene-level movement through the gate', () => {
  it('a drop lands where the gate resolves; a nudge in open floor moves by its delta', () => {
    // cab-1 starts against the back wall; put it in open floor first.
    state().dropSelected(0, 0)
    expect(selected().positionX).toBe(0)
    expect(selected().positionZ).toBe(0)
    at(0)
    state().nudgeSelected(1, 0)
    expect(selected().positionX).toBe(1)
    at(100)
    state().nudgeSelected(0, -10)
    expect(selected().positionZ).toBe(-10)
    expect(pastLength()).toBe(2) // the placement, then one entry for the key burst
    state().undo()
    expect(selected().positionX).toBe(0)
    expect(selected().positionZ).toBe(0)
  })

  it('a nudge beside a flush neighbour snaps back (the snap-first rule), and records nothing', () => {
    state().addCabinet('base-cabinet') // cab-2, flush right of cab-1
    const x = selected().positionX
    state().nudgeSelected(1, 0)
    expect(selected().positionX).toBe(x)
    expect(pastLength()).toBe(1)
  })

  it('a drop outside the room is pulled inside', () => {
    state().dropSelected(10000, 0)
    // Room 4000 wide, cabinet 560 deep: it turns its back to the right wall.
    expect(selected().positionX).toBe(1720)
    expect(selected().rotationDeg).toBe(270)
  })

  it('moveSelectedVertically: ignores a floor kind, applies a free height, skips a colliding one', () => {
    const mountingOf = (): number => {
      const design = selected().design
      if (design.kind !== 'wall-cabinet') {
        throw new Error('expected a wall cabinet')
      }
      return design.params.mountingHeightMm
    }
    state().moveSelectedVertically(1200) // cab-1 is a base cabinet
    expect(pastLength()).toBe(0)
    // A 1000 mm tall base cabinet reaches above the wall kind's 900 minimum.
    setHeight(1000)

    state().addCabinet('wall-cabinet') // cab-2
    const base = findPlacedCabinet(state().scene, 'cab-1')
    if (base === undefined) {
      throw new Error('cab-1 missing')
    }
    // Hang it right above cab-1: disjoint heights, so the same floor spot is legal.
    state().dropSelected(base.positionX, base.positionZ)
    expect(selected().positionX).toBe(base.positionX)
    const entries = pastLength()

    state().beginGesture()
    state().moveSelectedVertically(950) // its interval 950–1670 would meet cab-1's 0–1000
    expect(mountingOf()).toBe(1480)
    state().moveSelectedVertically(1000) // flush stacking is not overlap
    expect(mountingOf()).toBe(1000)
    state().moveSelectedVertically(800) // clamps to the kind's minimum, 900: colliding, so skipped
    expect(mountingOf()).toBe(1000)
    state().moveSelectedVertically(1200)
    expect(mountingOf()).toBe(1200)
    expect(pastLength()).toBe(entries) // frames inside the gesture record nothing
    state().endGesture()
    expect(pastLength()).toBe(entries + 1)
    state().undo()
    expect(mountingOf()).toBe(1480)
  })

  it('a hanging custom piece moves vertically; a floor-standing one does not', () => {
    state().addCustomPiece('Kastje')
    state().exitPieceEditor()
    const spec = selectedSpec()
    state().updateSelectedDesign({ kind: CUSTOM_PIECE_KIND, spec: { ...spec, mountingHeightMm: 1200 } })
    state().moveSelectedVertically(1300)
    expect(selectedSpec().mountingHeightMm).toBe(1300)
    state().updateSelectedDesign({ kind: CUSTOM_PIECE_KIND, spec: { ...spec, mountingHeightMm: 0 } })
    state().moveSelectedVertically(1300)
    expect(selectedSpec().mountingHeightMm).toBe(0)
  })
})

describe('an edit that keeps the footprint keeps the place', () => {
  const place = (): readonly number[] => [selected().positionX, selected().positionZ]
  const setDoors = (doorCount: BaseCabinetParams['doorCount']): void =>
    state().updateSelectedDesign({ kind: 'base-cabinet', params: { ...baseParams(), doorCount } })

  it('keeps a typed wall distance of 20 mm', () => {
    state().setSelectedDistance('left', 20)
    const before = place()
    setDoors(1)
    expect(baseParams().doorCount).toBe(1)
    expect(place()).toEqual(before)
    setHeight(800)
    expect(place()).toEqual(before)
  })

  it('keeps a shallower cabinet with its back to the wall beside a deeper one', () => {
    state().addCabinet('base-cabinet')
    state().updateSelectedDesign({ kind: 'base-cabinet', params: { ...baseParams(), depthMm: 540 } })
    const before = place()
    setDoors(1)
    expect(place()).toEqual(before)
  })

  it('refuses a height that would run into the wall cabinet above, instead of moving away', () => {
    state().addCabinet('wall-cabinet')
    const wall = selected()
    if (wall.design.kind !== 'wall-cabinet') {
      throw new Error('expected a wall cabinet')
    }
    state().updateSelectedDesign({
      kind: 'wall-cabinet',
      params: { ...wall.design.params, mountingHeightMm: 900 }
    })
    state().selectCabinet('cab-1')
    const before = state().scene
    setHeight(1000)
    expect(state().scene).toBe(before)
    expect(state().gateNotice).toMatchObject({ reason: 'change', missingMm: null, offer: null })
  })

  it('a drag that ends where it began leaves the project clean', () => {
    state().setSelectedDistance('left', 0)
    state().markProjectSaved('D:\\Keuken.mebo', '2026-12-22T00:00:00.000Z')
    const base = state().scene
    const [x, z] = place()
    state().beginGesture()
    state().moveSelected(x + 900, z)
    state().dropSelected(x + 8, z)
    state().endGesture()
    expect(state().scene).toBe(base)
    expect(isProjectDirty(state())).toBe(false)
  })
})

describe('the wall in the front view', () => {
  it('takes the new cabinet when another wall is picked than the selected cabinet stands on', () => {
    state().setView('front')
    expect(state().frontWall).toBe('back')
    state().setFrontWall('right')
    expect(state().selectedCabinetId).toBeNull()
    state().addCabinet('base-cabinet')
    expect(selected().rotationDeg).toBe(270)
    expect(state().frontWall).toBe('right')
    expect(state().gateNotice).toBeNull()
  })

  it('follows a cabinet selected on another wall', () => {
    state().setView('front')
    state().setFrontWall('right')
    state().addCabinet('base-cabinet')
    state().selectCabinet('cab-1')
    expect(state().frontWall).toBe('back')
  })

  it('drops a selection that stands free of the walls', () => {
    state().dropSelected(0, 0)
    state().setView('front')
    expect(state().selectedCabinetId).toBeNull()
  })
})

describe('a new cabinet that lands on another wall', () => {
  it('says where it went when there is nothing to offer', () => {
    state().setSelectedDistance('left', 0)
    for (let count = 0; count < 5; count += 1) {
      state().addCabinet('base-cabinet')
      expect(state().gateNotice).toBeNull()
    }
    state().addCabinet('oven-hob-cabinet')
    expect(selected().rotationDeg).toBe(90)
    expect(state().gateNotice).toMatchObject({ reason: 'placed-left', missingMm: null, offer: null })
    state().undo()
    expect(state().gateNotice).toBeNull()
  })
})

describe('a value-identical edit is no change', () => {
  it('the active door count clicked again: same scene, no entry, not dirty', () => {
    state().markProjectSaved('C:\\k\\Keuken.mebo', '2026-09-23T10:00:00.000Z')
    const before = state().scene
    const params = baseParams()
    // What the door buttons do: the whole params, with the count that is already active.
    state().updateSelectedDesign({ kind: 'base-cabinet', params: { ...params, doorCount: params.doorCount } })
    expect(state().scene).toBe(before)
    expect(pastLength()).toBe(0)
    expect(isProjectDirty(state())).toBe(false)

    // A real pick still counts.
    state().updateSelectedDesign({ kind: 'base-cabinet', params: { ...params, doorCount: 0 } })
    expect(pastLength()).toBe(1)
    expect(isProjectDirty(state())).toBe(true)
  })

  it('"Op de vloer" on a floor-standing piece: same scene, no entry, not dirty', () => {
    state().addCustomPiece('Kastje')
    expect(selectedSpec().mountingHeightMm).toBe(0)
    state().markProjectSaved('C:\\k\\Kastje.mebo', '2026-09-23T10:00:00.000Z')
    const before = state().scene
    const entries = pastLength()
    // What the floor button does: the spec with a mounting height of 0.
    state().updateSelectedDesign({ kind: CUSTOM_PIECE_KIND, spec: { ...selectedSpec(), mountingHeightMm: 0 } })
    expect(state().scene).toBe(before)
    expect(pastLength()).toBe(entries)
    expect(isProjectDirty(state())).toBe(false)
  })
})
