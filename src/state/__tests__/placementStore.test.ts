import { beforeEach, describe, expect, it } from 'vitest'
import { createEmptyQuote } from '@core/customerQuote/types'
import { createStarterSpec, type PieceStarter } from '@core/compartment/starters'
import { createDefaultDesign } from '@core/catalog/registry'
import {
  compartmentPieceOf,
  designMustHangOnWall,
  designWithMountingHeightMm,
  designWithWidthMm,
  isCompartmentPieceDesign,
  isPieceDesign
} from '@core/design'
import { placedCabinetRect, sceneHasOverlap } from '@core/footprint'
import { wallOf } from '@core/placement'
import { parseProject, serializeProject } from '@core/project'
import { roomContainsRect } from '@core/room'
import { createEmptyScene, findPlacedCabinet, type PlacedCabinet, type SceneDesign } from '@core/scene'
import { useAppStore } from '@state/store'

const METADATA = {
  projectName: 'Test',
  createdAt: '2026-01-01T00:00:00.000Z',
  modifiedAt: '2026-01-01T00:00:00.000Z',
  appVersion: '0.0.0'
}

const store = useAppStore
const state = () => store.getState()
const cabinet = (id: string): PlacedCabinet => findPlacedCabinet(state().scene, id)!

function startWith(scene: Partial<SceneDesign>): void {
  store.setState(store.getInitialState(), true)
  const full: SceneDesign = {
    ...createEmptyScene(),
    plinth: { heightMm: 0, materialId: 'melamine-white-18' },
    ...scene
  }
  store.setState({ scene: full, savedScene: full, nextCabinetNumber: full.cabinets.length + 1 })
}

function at(id: string, design: PlacedCabinet['design'], x: number, z: number): PlacedCabinet {
  const pieceId = isPieceDesign(design) ? `piece-${id}` : null
  return { id, design, positionX: x, positionZ: z, rotationDeg: 0, frontMaterialId: null, pieceId }
}

const base = (widthMm: number) => designWithWidthMm(createDefaultDesign('base-cabinet'), widthMm)
const upper = (widthMm: number) => designWithWidthMm(createDefaultDesign('wall-cabinet'), widthMm)
const bench = compartmentPieceOf(createStarterSpec('tv-bench'))

function widen(id: string, widthMm: number): void {
  state().selectCabinet(id)
  state().updateSelectedDesign(designWithWidthMm(cabinet(id).design, widthMm), 'widthMm')
}

beforeEach(() => startWith({}))

describe('the line-up notice', () => {
  const kitchen = [
    at('cab-1', base(600), -1700, -1220),
    at('cab-2', base(800), -1000, -1220),
    at('cab-3', base(600), -300, -1220),
    at('cab-4', upper(800), -1000, -1340),
    at('cab-5', upper(600), -300, -1340)
  ]
  const xs = () => state().scene.cabinets.map((placed) => placed.positionX)

  beforeEach(() => startWith({ cabinets: kitchen }))

  it('comes with a widening, and lining up is one undo step', () => {
    widen('cab-2', 900)
    expect(state().gateNotice).toMatchObject({ reason: 'line-up', lineUp: { count: 2 } })
    const widened = state().scene
    const entries = state().history.past.length
    state().acceptLineUp()
    expect(xs()).toEqual([-1700, -950, -200, -950, -200])
    expect(state().gateNotice).toBeNull()
    expect(state().history.past).toHaveLength(entries + 1)
    state().undo()
    expect(state().scene).toBe(widened)
  })

  it('still counts after more widening, a refusal in between and another selection', () => {
    startWith({ cabinets: [...kitchen, at('cab-6', base(600), 1700, -1220)] })
    widen('cab-2', 900)
    state().selectCabinet('cab-1')
    state().selectCabinet(null)
    expect(state().gateNotice?.reason).toBe('line-up')
    widen('cab-1', 1200)
    widen('cab-3', 1200)
    widen('cab-2', 1200)
    expect(state().gateNotice).toMatchObject({ reason: 'change', lineUp: { count: 2 } })
    state().dismissGateNotice(state().gateNotice!.nonce)
    expect(state().gateNotice?.reason).toBe('line-up')
    state().dismissGateNotice(state().gateNotice!.nonce)
    expect(state().gateNotice).toBeNull()
  })

  it('goes with the next change, and with the widening taken back', () => {
    widen('cab-2', 900)
    state().setProjectFront('front-oak-18')
    expect(state().gateNotice).toBeNull()
    startWith({ cabinets: kitchen })
    widen('cab-2', 900)
    widen('cab-2', 800)
    expect(state().gateNotice).toBeNull()
  })

  it('stays away when the user moves or widens something on purpose', () => {
    widen('cab-5', 700)
    expect(state().gateNotice).toBeNull()
    startWith({ cabinets: kitchen })
    state().selectCabinet('cab-3')
    state().beginGesture()
    state().moveSelected(900, -1220)
    state().dropSelected(900, -1220)
    state().endGesture()
    state().nudgeSelected(50, 0)
    expect(state().gateNotice).toBeNull()
  })

  it('comes with a typed wall distance that pushes the row', () => {
    state().selectCabinet('cab-1')
    state().setSelectedDistance('left', 100)
    expect(state().gateNotice).toMatchObject({ reason: 'line-up', lineUp: { count: 2 } })
    state().acceptLineUp()
    expect(xs()).toEqual([-1600, -900, -200, -900, -200])
  })
})

describe('a corner refusal', () => {
  it('reaches the notice with its wall', () => {
    startWith({
      cabinets: [
        ...[600, 600, 800, 600, 600].map((widthMm, index) =>
          at(`cab-${index + 1}`, base(widthMm), [-1700, -1100, -400, 300, 900][index], -1220)
        ),
        { ...at('cab-6', base(600), 1720, -590), rotationDeg: 270 }
      ]
    })
    widen('cab-3', 1000)
    expect(state().gateNotice).toMatchObject({ reason: 'corner', missingMm: 10, wallId: 'right' })
  })
})

function hangingPieces(): readonly PlacedCabinet[] {
  return state().scene.cabinets.filter((placed) => designMustHangOnWall(placed.design))
}

function backGapMm(placed: PlacedCabinet): number {
  const { room } = state().scene
  const rect = placedCabinetRect(placed)
  switch (placed.rotationDeg) {
    case 0:
      return rect.minZ + room.lengthMm / 2
    case 90:
      return rect.minX + room.widthMm / 2
    case 180:
      return room.lengthMm / 2 - rect.maxZ
    case 270:
      return room.widthMm / 2 - rect.maxX
  }
}

function expectSound(what: string): void {
  const { scene } = state()
  for (const placed of hangingPieces()) {
    expect(Math.abs(backGapMm(placed)), `${what}: ${placed.id} hangs on a wall`).toBeLessThan(0.01)
  }
  expect(sceneHasOverlap(scene), `${what}: overlap`).toBe(false)
  expect(
    scene.cabinets.every((placed) => roomContainsRect(scene.room, placedCabinetRect(placed))),
    `${what}: inside the room`
  ).toBe(true)
}

function expectSaves(): void {
  const { scene } = state()
  expect(parseProject(serializeProject(scene, createEmptyQuote(), METADATA)).scene).toEqual(scene)
}

describe('a hanging compartment piece', () => {
  it('stays on a wall when it is dragged into the room, and jumps to another wall', () => {
    state().addCompartmentPiece('tv-bench', '')
    state().exitPieceEditor()
    state().beginGesture()
    state().moveSelected(300, 100)
    expect(wallOf(state().scene, cabinet('cab-1'))).toBe('back')
    expect(cabinet('cab-1').positionX).toBe(300)
    state().moveSelected(1700, 300)
    expect(wallOf(state().scene, cabinet('cab-1'))).toBe('right')
    state().dropSelected(0, 1300)
    state().endGesture()
    expect(wallOf(state().scene, cabinet('cab-1'))).toBe('front')
    expectSaves()
  })

  it('turns to the next wall, slides with the arrow keys and ignores a push off the wall', () => {
    state().addCompartmentPiece('tv-bench', '')
    state().exitPieceEditor()
    state().rotateSelected()
    expect(wallOf(state().scene, cabinet('cab-1'))).toBe('left')
    const turned = cabinet('cab-1')
    state().nudgeSelected(10, 0)
    expect(cabinet('cab-1')).toBe(turned)
    state().nudgeSelected(0, 10)
    expect(cabinet('cab-1').positionZ).toBe(turned.positionZ + 10)
  })

  it('keeps its back on the wall in another depth', () => {
    state().addCompartmentPiece('tv-bench', '')
    state().updateSelectedDesign(compartmentPieceOf({ ...createStarterSpec('tv-bench'), depthMm: 550 }))
    expect(backGapMm(cabinet('cab-1'))).toBe(0)
  })

  it('goes to the nearest wall with room when it is taken off the floor', () => {
    const standing = compartmentPieceOf({ ...createStarterSpec('tv-bench'), mountingHeightMm: 0 })
    startWith({ cabinets: [at('cab-1', standing, 200, 900)] })
    state().selectCabinet('cab-1')
    state().updateSelectedDesign(bench)
    expect(wallOf(state().scene, cabinet('cab-1'))).toBe('front')
    startWith({
      cabinets: [at('cab-1', { ...standing, spec: { ...standing.spec, heightMm: 300 } }, -1100, -1300), at('cab-2', upper(1200), -1400, -1340)]
    })
    state().selectCabinet('cab-1')
    state().updateSelectedDesign(compartmentPieceOf({ ...bench.spec, heightMm: 300, mountingHeightMm: 1500 }))
    expect(designMustHangOnWall(cabinet('cab-1').design)).toBe(true)
    expectSound('hung where a wall cabinet hangs')
  })

  it('says that no wall has room', () => {
    const standing = compartmentPieceOf({ ...createStarterSpec('tv-bench'), widthMm: 1400, mountingHeightMm: 0 })
    startWith({
      room: { widthMm: 2000, lengthMm: 2000, wallHeightMm: 2600 },
      cabinets: [
        at('cab-1', standing, 0, 0),
        at('cab-2', upper(1200), -100, -840),
        { ...at('cab-3', upper(1200), 100, 840), rotationDeg: 180 },
        { ...at('cab-4', upper(1200), 840, -100), rotationDeg: 270 },
        { ...at('cab-5', upper(1200), -840, 100), rotationDeg: 90 }
      ]
    })
    const before = state().scene
    expectSound('the full room')
    state().selectCabinet('cab-1')
    state().updateSelectedDesign(compartmentPieceOf({ ...standing.spec, mountingHeightMm: 1500 }))
    expect(state().gateNotice).toMatchObject({ reason: 'no-wall' })
    expect(state().scene).toBe(before)
  })

  it('opens where it stands and goes to a wall at its next move', () => {
    const floating = at('cab-1', bench, 100, 200)
    const moves: Readonly<Record<string, () => void>> = {
      drag: () => state().moveSelected(150, 250),
      drop: () => state().dropSelected(-300, 100),
      nudge: () => state().nudgeSelected(1, 0),
      rotate: () => state().rotateSelected(),
      width: () => state().updateSelectedDesign(compartmentPieceOf({ ...bench.spec, widthMm: 1700 })),
      depth: () => state().updateSelectedDesign(compartmentPieceOf({ ...bench.spec, depthMm: 500 })),
      height: () => state().updateSelectedDesign(designWithMountingHeightMm(bench, 500)!),
      arrow: () => state().moveSelectedVertically(700)
    }
    for (const [name, move] of Object.entries(moves)) {
      startWith({ cabinets: [floating] })
      state().loadProject(parseProject(serializeProject(state().scene, createEmptyQuote(), METADATA)), 'C:\\k\\Los.mebo')
      expect(cabinet('cab-1')).toEqual(floating)
      state().selectCabinet('cab-1')
      state().updateSelectedDesign(compartmentPieceOf({ ...bench.spec, name: 'Tv' }))
      expect(cabinet('cab-1').positionZ).toBe(200)
      move()
      expectSound(name)
      expect(state().scene).not.toBe(state().savedScene)
    }
    startWith({ cabinets: [floating] })
    state().selectCabinet('cab-1')
    state().duplicateSelected()
    expect(wallOf(state().scene, cabinet('cab-2'))).not.toBeNull()
    state().updateRoom({ widthMm: 3000, lengthMm: 1000, wallHeightMm: 2600 })
    expect(state().scene.room.lengthMm === 1000 ? wallOf(state().scene, cabinet('cab-1')) : 'refused').not.toBeNull()
  })
})

function random(seed: number): (max: number) => number {
  let value = seed
  return (max) => {
    value = (Math.imul(value, 1103515245) + 12345) >>> 0
    return Math.floor((value / 2 ** 32) * max)
  }
}

describe('random steps with hanging pieces', () => {
  let offersTaken = 0

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('keep every back on a wall, and the project opens again (seed %i)', (seed) => {
    const pick = random(seed * 7919)
    const seen = new Map<string, number>()
    let hangingSteps = 0
    for (let step = 1; step <= 500; step += 1) {
      const { scene } = state()
      const pieces = hangingPieces()
      const pool = pieces.length > 0 && pick(3) > 0 ? pieces : scene.cabinets
      const chosen = pool[pick(Math.max(1, pool.length))]
      if (chosen !== undefined) {
        state().selectCabinet(chosen.id)
      }
      const point = (): [number, number] => [pick(5000) - 2500, pick(4000) - 2000]
      const design = chosen?.design
      const spec = design !== undefined && isCompartmentPieceDesign(design) ? design.spec : null
      const actions: Readonly<Record<string, () => void>> = {
        starter: () => {
          if (scene.cabinets.length < 14) {
            const kinds: readonly PieceStarter[] = ['tv-bench', 'tv-bench', 'bookcase']
            state().addCompartmentPiece(pieces.length === 0 ? 'tv-bench' : kinds[pick(3)], '')
            state().exitPieceEditor()
          }
        },
        kitchen: () => {
          if (scene.cabinets.length < 14) {
            state().addCabinet((['base-cabinet', 'wall-cabinet', 'tall-cabinet'] as const)[pick(3)])
          }
        },
        lineUp: () => state().acceptLineUp(),
        drag: () => {
          state().beginGesture()
          for (let frame = 0; frame < 4; frame += 1) {
            state().moveSelected(...point())
            expectSound(`step ${step}, a drag frame`)
          }
          if (pick(5) === 0) {
            state().cancelGesture()
          } else {
            state().dropSelected(...point())
            state().endGesture()
          }
        },
        rotate: () => state().rotateSelected(),
        nudge: () => state().nudgeSelected(pick(61) - 30, pick(61) - 30),
        distance: () => state().setSelectedDistance(pick(2) === 0 ? 'left' : 'right', pick(3000)),
        width: () => design !== undefined && state().updateSelectedDesign(designWithWidthMm(design, 300 + pick(1500))),
        depth: () => spec !== null && state().updateSelectedDesign(compartmentPieceOf({ ...spec, depthMm: 280 + pick(400) })),
        height: () => spec !== null && state().updateSelectedDesign(compartmentPieceOf({ ...spec, heightMm: 300 + pick(500) })),
        mounting: () => {
          const hung = design === undefined ? null : designWithMountingHeightMm(design, 1 + pick(2000))
          if (hung !== null) {
            state().updateSelectedDesign(hung)
          }
        },
        arrow: () => {
          state().beginGesture()
          state().moveSelectedVertically(pick(2200))
          expectSound(`step ${step}, the arrow`)
          state().updateSelectedDesign(cabinet(chosen.id).design)
          state().endGesture()
        },
        floor: () =>
          spec !== null &&
          state().updateSelectedDesign(
            compartmentPieceOf({ ...spec, onPlinth: false, mountingHeightMm: spec.mountingHeightMm > 0 ? 0 : 1 + pick(1500) })
          ),
        duplicate: () => scene.cabinets.length < 14 && state().duplicateSelected(),
        room: () =>
          state().updateRoom({ widthMm: 3000 + pick(2500), lengthMm: 2500 + pick(2000), wallHeightMm: 2600 }),
        remove: () => scene.cabinets.length > 7 && state().deleteSelected(),
        undo: () => state().undo(),
        redo: () => state().redo()
      }
      const names = Object.keys(actions)
      const name = pieces.length === 0 && pick(2) === 0 ? 'starter' : names[pick(names.length)]
      actions[name]()
      expectSound(`step ${step}, ${name}`)
      if ((state().gateNotice?.offer ?? null) !== null && pick(2) === 0) {
        const offered = state().scene
        state().acceptRowOffer()
        expectSound(`step ${step}, the offer`)
        offersTaken += state().scene === offered ? 0 : 1
      }
      if (state().scene !== scene) {
        seen.set(name, (seen.get(name) ?? 0) + 1)
      }
      if (step % 10 === 0) {
        expectSaves()
      }
      hangingSteps += hangingPieces().length > 0 ? 1 : 0
    }
    expect(hangingSteps).toBeGreaterThan(200)
    for (const name of ['drag', 'rotate', 'nudge', 'distance', 'width', 'depth', 'mounting', 'arrow', 'floor', 'duplicate', 'room']) {
      expect(seen.get(name) ?? 0, `${name} changed something`).toBeGreaterThan(0)
    }
  })

  it('took row offers on the way', () => expect(offersTaken).toBeGreaterThan(5))
})
