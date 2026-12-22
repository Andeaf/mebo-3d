import { describe, expect, it } from 'vitest'
import { createDefaultBaseCabinetParams, type DoorCount } from '@core/cabinet'
import { createDefaultDrawerCabinetParams } from '@core/catalog/drawerCabinet'
import { createDefaultDrawerDoorCabinetParams } from '@core/catalog/drawerDoorCabinet'
import type { CabinetBuild } from '@core/catalog/parts'
import { createDefaultDesign } from '@core/catalog/registry'
import { generateCabinet, type CabinetDesign } from '@core/design'
import { createDefaultSinkCabinetParams } from '@core/catalog/sinkCabinet'
import { createDefaultTallCabinetParams } from '@core/catalog/tallCabinet'
import { createDefaultWallCabinetParams } from '@core/catalog/wallCabinet'
import { createDefaultCustomPieceSpec, type CustomPieceSpec } from '@core/customPiece'
import { describeFronts, type FrontMotion } from '@core/geometry/fronts'
import { drawer, withPresets } from './drawerFixtures'

function buildOf(design: CabinetDesign): CabinetBuild {
  return generateCabinet(design, 'front-blue-18')
}

function pricedHandles(build: CabinetBuild): number {
  return build.hardware
    .filter((item) => item.materialId === 'handle-standard')
    .reduce((total, item) => total + item.quantity, 0)
}

function drawnHandles(build: CabinetBuild): number {
  return describeFronts(build).filter((front) => front.handle !== null).length
}

const HINGED: Record<DoorCount, FrontMotion[]> = {
  0: [],
  1: ['hinge-left'],
  2: ['hinge-left', 'hinge-right']
}

const cases: [string, CabinetDesign, FrontMotion[], number][] = [
  ...([0, 1, 2] as const).flatMap((doorCount): [string, CabinetDesign, FrontMotion[], number][] => [
    [
      `base, ${doorCount} doors`,
      { kind: 'base-cabinet', params: { ...createDefaultBaseCabinetParams(), doorCount } },
      HINGED[doorCount],
      doorCount
    ],
    [
      `wall, ${doorCount} doors`,
      { kind: 'wall-cabinet', params: { ...createDefaultWallCabinetParams(), doorCount } },
      HINGED[doorCount],
      doorCount
    ],
    [
      `tall, ${doorCount} doors`,
      { kind: 'tall-cabinet', params: { ...createDefaultTallCabinetParams(), doorCount } },
      HINGED[doorCount],
      doorCount
    ],
    [
      `drawer over ${doorCount} doors`,
      { kind: 'drawer-door-cabinet', params: { ...createDefaultDrawerDoorCabinetParams(), doorCount } },
      [...HINGED[doorCount], 'slide'],
      doorCount + 1
    ]
  ]),
  ...([1, 2] as const).map((doorCount): [string, CabinetDesign, FrontMotion[], number] => [
    `sink, ${doorCount} doors`,
    {
      kind: 'sink-cabinet',
      params: { ...createDefaultSinkCabinetParams(), widthMm: 600, doorCount }
    },
    HINGED[doorCount],
    doorCount
  ]),
  ...[1, 2, 3, 4].map((drawerCount): [string, CabinetDesign, FrontMotion[], number] => [
    `${drawerCount} drawers`,
    { kind: 'drawer-cabinet', params: { ...createDefaultDrawerCabinetParams(), drawerCount } },
    Array.from({ length: drawerCount }, () => 'slide'),
    drawerCount
  ]),
  ['oven and hob', createDefaultDesign('oven-hob-cabinet'), ['fixed'], 0],
  [
    'fridge column',
    createDefaultDesign('fridge-column'),
    ['hinge-left', 'hinge-left', 'hinge-left'],
    3
  ],
  ['dishwasher space', createDefaultDesign('dishwasher-space'), ['fixed'], 1]
]

describe('describeFronts', () => {
  it.each(cases)('%s: motion per front, handles drawn = handles priced', (_name, design, motions, handles) => {
    const build = buildOf(design)
    expect(describeFronts(build).map((front) => front.motion)).toEqual(motions)
    expect(drawnHandles(build)).toBe(handles)
    expect(pricedHandles(build)).toBe(handles)
  })

  it('puts every handle on the face of its own front, inside its outline', () => {
    for (const [, design] of cases) {
      const build = buildOf(design)
      for (const front of describeFronts(build)) {
        const panel = build.panels.find((candidate) => candidate.id === front.panelId)
        if (panel === undefined || front.handle === null) {
          continue
        }
        const { center, size } = front.handle
        expect(center.z - size.z / 2).toBe(design.kind === 'wall-cabinet' ? 338 : 578)
        for (const axis of ['x', 'y'] as const) {
          expect(Math.abs(center[axis] - panel.box.center[axis]) + size[axis] / 2).toBeLessThan(
            panel.box.size[axis] / 2
          )
        }
      }
    }
  })

  it('two doors: vertical handles beside the middle gap, near the top of a base cabinet', () => {
    expect(describeFronts(buildOf(createDefaultDesign('base-cabinet')))).toEqual([
      {
        panelId: 'door-1',
        motion: 'hinge-left',
        handle: { center: { x: 252.5, y: 598, z: 592 }, size: { x: 12, y: 160, z: 28 } }
      },
      {
        panelId: 'door-2',
        motion: 'hinge-right',
        handle: { center: { x: 347.5, y: 598, z: 592 }, size: { x: 12, y: 160, z: 28 } }
      }
    ])
  })

  it('a wall cabinet has them near the bottom, a tall one at hand height', () => {
    const wall = describeFronts(buildOf(createDefaultDesign('wall-cabinet')))
    expect(wall.map((front) => front.handle?.center.y)).toEqual([122, 122])
    const tall = describeFronts(buildOf(createDefaultDesign('tall-cabinet')))
    expect(tall.map((front) => front.handle?.center.y)).toEqual([1050, 1050])
  })

  it('a drawer has a horizontal handle in the middle of its width', () => {
    const [front] = describeFronts(
      buildOf({
        kind: 'drawer-cabinet',
        params: { ...createDefaultDrawerCabinetParams(), drawerCount: 1 }
      })
    )
    expect(front.handle).toEqual({ center: { x: 300, y: 672, z: 592 }, size: { x: 160, y: 12, z: 28 } })
  })
})

describe('describeFronts on a custom piece', () => {
  const twoFronts = (): CustomPieceSpec => {
    const one = withPresets(createDefaultCustomPieceSpec('Kast'), 'side', 'front')
    const narrowed = one.panels.map((panel) =>
      panel.role === 'front' ? { ...panel, widthMm: 500 } : panel
    )
    return withPresets({ ...one, panels: narrowed }, 'front')
  }

  const withHandles = (spec: CustomPieceSpec, quantity: number): CabinetBuild =>
    buildOf({
      kind: 'custom-piece',
      spec: { ...spec, hardware: [{ materialId: 'handle-standard', quantity, lengthMm: null }] }
    })

  it('knows no hinge side: a front is fixed, and has no handle when none is priced', () => {
    const fronts = describeFronts(buildOf({ kind: 'custom-piece', spec: twoFronts() }))
    expect(fronts.map((front) => front.motion)).toEqual(['fixed', 'fixed'])
    expect(fronts.map((front) => front.handle)).toEqual([null, null])
  })

  it('draws the priced handles, one per front, never more than priced', () => {
    expect(drawnHandles(withHandles(twoFronts(), 1))).toBe(1)
    expect(drawnHandles(withHandles(twoFronts(), 2))).toBe(2)
    expect(drawnHandles(withHandles(twoFronts(), 5))).toBe(2)
  })

  it('a drawer brings its own handle, whatever the hardware list says', () => {
    const spec: CustomPieceSpec = {
      ...createDefaultCustomPieceSpec('Lades'),
      drawers: [drawer(), drawer({ id: 'drawer-2', originMm: { x: 2, y: 155 } })]
    }
    const build = buildOf({ kind: 'custom-piece', spec })
    expect(describeFronts(build).map((front) => front.motion)).toEqual(['slide', 'slide'])
    expect(drawnHandles(build)).toBe(2)
    expect(pricedHandles(build)).toBe(2)
  })
})
