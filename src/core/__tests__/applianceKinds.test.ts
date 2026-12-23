import { describe, expect, it } from 'vitest'
import { buildCuttingList } from '@core/cuttingList'
import {
  createDefaultDishwasherSpaceParams,
  generateDishwasherSpace,
  DISHWASHER_SPACE_LIMITS
} from '@core/catalog/dishwasherSpace'
import {
  createDefaultFridgeColumnParams,
  generateFridgeColumn,
  FRIDGE_COLUMN_LIMITS
} from '@core/catalog/fridgeColumn'
import {
  createDefaultOvenHobCabinetParams,
  generateOvenHobCabinet,
  OVEN_HOB_CABINET_LIMITS
} from '@core/catalog/ovenHobCabinet'
import type { ApplianceVisual, CabinetBuild } from '@core/catalog/parts'
import { createDefaultDesign, CABINET_KINDS } from '@core/catalog/registry'
import { generateCabinet } from '@core/design'
import {
  createDefaultSinkCabinetParams,
  generateSinkCabinet,
  SINK_CABINET_LIMITS
} from '@core/catalog/sinkCabinet'
import { liftedAppliances, worktopLiftMm } from '@core/geometry/appliances'
import type { PriceDatabase } from '@core/materials'
import { calculateQuote } from '@core/pricing'
import { createDefaultRoom } from '@core/room'
import type { PlacedCabinet, SceneDesign } from '@core/scene'
import type { Box3 } from '@core/units'
import { createDefaultWorktopSettings } from '@core/worktop'
import { computeWorktops } from '@core/worktopLayout'
import { WHITE } from './sceneFixtures'

type Axis = 'x' | 'y' | 'z'
const AXES: readonly Axis[] = ['x', 'y', 'z']

function from(box: Box3, axis: Axis): number {
  return box.center[axis] - box.size[axis] / 2
}

function to(box: Box3, axis: Axis): number {
  return box.center[axis] + box.size[axis] / 2
}

function boxesIntersect(a: Box3, b: Box3): boolean {
  return AXES.every((axis) => Math.min(to(a, axis), to(b, axis)) - Math.max(from(a, axis), from(b, axis)) > 0.01)
}

function panelY(build: CabinetBuild, id: string): [number, number] {
  const panel = build.panels.find((candidate) => candidate.id === id)
  if (panel === undefined) {
    throw new Error(`no panel ${id}`)
  }
  return [from(panel.box, 'y'), to(panel.box, 'y')]
}

function appliancesOf(build: CabinetBuild, kind: ApplianceVisual['kind']): ApplianceVisual[] {
  return (build.appliances ?? []).filter((appliance) => appliance.kind === kind)
}

const range = (limit: { readonly min: number; readonly max: number }): number[] => [limit.min, limit.max]

const everyBuild: CabinetBuild[] = [
  ...range(SINK_CABINET_LIMITS.widthMm).flatMap((widthMm) =>
    range(SINK_CABINET_LIMITS.heightMm).flatMap((heightMm) =>
      range(SINK_CABINET_LIMITS.depthMm).map((depthMm) =>
        generateSinkCabinet({ ...createDefaultSinkCabinetParams(), widthMm, heightMm, depthMm })
      )
    )
  ),
  ...range(OVEN_HOB_CABINET_LIMITS.heightMm).flatMap((heightMm) =>
    range(OVEN_HOB_CABINET_LIMITS.depthMm).map((depthMm) =>
      generateOvenHobCabinet({ ...createDefaultOvenHobCabinetParams(), heightMm, depthMm })
    )
  ),
  ...range(FRIDGE_COLUMN_LIMITS.heightMm).map((heightMm) =>
    generateFridgeColumn({ ...createDefaultFridgeColumnParams(), heightMm })
  ),
  ...range(DISHWASHER_SPACE_LIMITS.widthMm).flatMap((widthMm) =>
    range(DISHWASHER_SPACE_LIMITS.heightMm).flatMap((heightMm) =>
      range(DISHWASHER_SPACE_LIMITS.depthMm).map((depthMm) =>
        generateDishwasherSpace({ ...createDefaultDishwasherSpaceParams(), widthMm, heightMm, depthMm })
      )
    )
  )
]

describe('sink cabinet', () => {
  it('is a base carcass without a shelf, with two doors', () => {
    const build = generateSinkCabinet(createDefaultSinkCabinetParams())
    expect(build.panels.map((panel) => panel.id)).toEqual([
      'side-left',
      'side-right',
      'bottom',
      'stretcher-front',
      'stretcher-back',
      'back',
      'door-1',
      'door-2'
    ])
    expect(build.hardware).toEqual([
      { materialId: 'hinge-standard', quantity: 4 },
      { materialId: 'handle-standard', quantity: 2 }
    ])
  })

  it('shows a sink and a tap standing on the worktop', () => {
    const build = generateSinkCabinet(createDefaultSinkCabinetParams())
    const [sink] = appliancesOf(build, 'sink')
    expect(sink).toEqual({
      kind: 'sink',
      on: 'worktop',
      box: { center: { x: 400, y: 723, z: 310 }, size: { x: 560, y: 6, z: 380 } }
    })
    const tap = appliancesOf(build, 'tap')
    expect(tap.map((part) => part.on)).toEqual(['worktop', 'worktop'])
    expect(Math.min(...tap.map((part) => from(part.box, 'y')))).toBe(720)
    expect(Math.max(...tap.map((part) => to(part.box, 'y')))).toBe(1000)
  })
})

describe('oven and hob cabinet', () => {
  const build = generateOvenHobCabinet(createDefaultOvenHobCabinetParams())

  it('fills the 720 face: 2 + filler 118 + 3 + oven 595 + 2', () => {
    expect(panelY(build, 'front-1')).toEqual([2, 120])
    const [oven] = appliancesOf(build, 'oven')
    expect([from(oven.box, 'y'), to(oven.box, 'y')]).toEqual([123, 718])
  })

  it('has a shelf under a 590 niche below the stretchers', () => {
    expect(panelY(build, 'fixed-shelf')).toEqual([94, 112])
    expect(panelY(build, 'stretcher-front')).toEqual([702, 720])
  })

  it('has one fixed filler front and no hardware', () => {
    expect(build.hardware).toEqual([])
    expect(build.panels.filter((panel) => panel.role === 'front')).toHaveLength(1)
    expect(build.panels.some((panel) => panel.role === 'door')).toBe(false)
  })

  it('takes all extra height in the filler', () => {
    const high = generateOvenHobCabinet({ ...createDefaultOvenHobCabinetParams(), heightMm: 900 })
    expect(panelY(high, 'front-1')).toEqual([2, 300])
    expect(panelY(high, 'fixed-shelf')).toEqual([274, 292])
  })

  it('has the hob on the worktop', () => {
    expect(appliancesOf(build, 'hob')).toEqual([
      {
        kind: 'hob',
        on: 'worktop',
        box: { center: { x: 300, y: 723, z: 280 }, size: { x: 580, y: 6, z: 510 } }
      }
    ])
  })
})

describe('fridge column', () => {
  const build = generateFridgeColumn(createDefaultFridgeColumnParams())

  it('fills the 2100 face: 2 + 700 + 3 + 1101 + 3 + 289 + 2', () => {
    expect(panelY(build, 'door-1')).toEqual([2, 702])
    expect(panelY(build, 'door-2')).toEqual([705, 1806])
    expect(panelY(build, 'door-3')).toEqual([1809, 2098])
  })

  it('has a fixed shelf on a 1780 niche', () => {
    expect(panelY(build, 'fixed-shelf')).toEqual([1798, 1816])
  })

  it('hangs its fronts on 2 + 3 + 2 hinges, a handle each', () => {
    expect(build.hardware).toEqual([
      { materialId: 'hinge-standard', quantity: 7 },
      { materialId: 'handle-standard', quantity: 3 }
    ])
  })

  it('has the fridge inside the niche', () => {
    const [fridge] = appliancesOf(build, 'fridge')
    expect(fridge.on).toBe('carcass')
    expect(from(fridge.box, 'y')).toBe(18)
    expect(to(fridge.box, 'y')).toBeLessThan(1798)
  })
})

describe('dishwasher space', () => {
  it('is one front with a handle and nothing else to cut or buy', () => {
    const build = generateDishwasherSpace(createDefaultDishwasherSpaceParams())
    expect(build.panels.map((panel) => [panel.id, panel.lengthMm, panel.widthMm])).toEqual([
      ['front-1', 716, 596]
    ])
    expect(build.hardware).toEqual([{ materialId: 'handle-standard', quantity: 1 }])
    expect(appliancesOf(build, 'dishwasher')).toHaveLength(1)
  })
})

describe('appliances', () => {
  it('never run through a panel, at the smallest and the largest size of every kind', () => {
    for (const build of everyBuild) {
      for (const appliance of build.appliances ?? []) {
        for (const panel of build.panels) {
          expect(boxesIntersect(appliance.box, panel.box)).toBe(false)
        }
      }
    }
  })

  it('stay within the width and in front of the rear face', () => {
    for (const build of everyBuild) {
      for (const { box } of build.appliances ?? []) {
        expect(from(box, 'x')).toBeGreaterThanOrEqual(0)
        expect(to(box, 'x')).toBeLessThanOrEqual(build.boundingSizeMm.x)
        expect(from(box, 'z')).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('never reach the cutting list, the hardware or the price', () => {
    const appliancePrices: PriceDatabase = {
      materials: ['sink', 'tap', 'oven', 'hob', 'fridge', 'dishwasher'].map((id) => ({
        id,
        name: id,
        category: 'hardware',
        priceUnit: 'piece',
        pricePerUnitEur: 1000
      }))
    }
    for (const kind of CABINET_KINDS) {
      const build = generateCabinet(createDefaultDesign(kind), WHITE)
      const bare: CabinetBuild = { ...build, appliances: [] }
      expect(buildCuttingList(build)).toEqual(buildCuttingList(bare))
      expect(calculateQuote(buildCuttingList(build), appliancePrices).totalEur).toBe(0)
    }
  })
})

describe('appliances on the worktop', () => {
  const sink: PlacedCabinet = {
    id: 'cab-1',
    design: createDefaultDesign('sink-cabinet'),
    positionX: 0,
    positionZ: 0,
    rotationDeg: 0,
    frontMaterialId: null, pieceId: null
  }
  const sceneWith = (enabled: boolean): SceneDesign => ({
    room: createDefaultRoom(),
    worktop: { ...createDefaultWorktopSettings(), enabled },
    frontMaterialId: WHITE,
    plinth: { heightMm: 100, materialId: WHITE },
    cabinets: [sink]
  })
  const build = generateCabinet(sink.design, WHITE)

  it.each([
    [12, 732],
    [38, 758],
    [60, 780]
  ])('sink and tap rest on a %i mm worktop', (thicknessMm, surfaceMm) => {
    const lift = worktopLiftMm(computeWorktops(sceneWith(true), thicknessMm), sink, 100)
    expect(lift).toBe(thicknessMm)
    const lifted = liftedAppliances(build.appliances ?? [], lift)
    expect(from(lifted[0].box, 'y')).toBe(surfaceMm)
    expect(from(lifted[1].box, 'y')).toBe(surfaceMm)
  })

  it('without a worktop they rest on the carcass', () => {
    const lift = worktopLiftMm(computeWorktops(sceneWith(false), 38), sink, 100)
    expect(lift).toBe(0)
    expect(liftedAppliances(build.appliances ?? [], lift)).toEqual(build.appliances)
  })

  it('lifts nothing that stands in the carcass', () => {
    const oven = generateCabinet(createDefaultDesign('oven-hob-cabinet'), WHITE)
    const lifted = liftedAppliances(oven.appliances ?? [], 38)
    expect(lifted[0]).toEqual(oven.appliances?.[0])
    expect(from(lifted[1].box, 'y')).toBe(758)
  })
})
