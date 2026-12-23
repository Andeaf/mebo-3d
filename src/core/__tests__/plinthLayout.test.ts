import { describe, expect, it } from 'vitest'
import { createDefaultBaseCabinetParams } from '@core/cabinet'
import { createDefaultDesign, CABINET_KINDS, type CabinetKind } from '@core/catalog/registry'
import { designStandsOnPlinth } from '@core/design'
import { createDefaultCustomPieceSpec } from '@core/customPiece'
import { rectsOverlap, type FloorRect } from '@core/footprint'
import { computePlinths, type PlinthStrip } from '@core/plinthLayout'
import { createDefaultRoom } from '@core/room'
import type { PlacedCabinet, RotationDegrees, SceneDesign } from '@core/scene'
import { createDefaultWorktopSettings } from '@core/worktop'
import { WHITE } from './sceneFixtures'

const DARK = 'plinth-dark-18'

function base(
  id: string,
  positionX: number,
  positionZ: number,
  rotationDeg: RotationDegrees = 0,
  size: { widthMm?: number; depthMm?: number } = {}
): PlacedCabinet {
  return {
    id,
    design: { kind: 'base-cabinet', params: { ...createDefaultBaseCabinetParams(), ...size } },
    positionX,
    positionZ,
    rotationDeg,
    frontMaterialId: null, pieceId: null
  }
}

function ofKind(kind: CabinetKind, id: string, positionX: number, positionZ: number): PlacedCabinet {
  return { id, design: createDefaultDesign(kind), positionX, positionZ, rotationDeg: 0, frontMaterialId: null, pieceId: null }
}

function piece(id: string, positionX: number, positionZ: number, mountingHeightMm: number): PlacedCabinet {
  return {
    id,
    design: {
      kind: 'custom-piece',
      spec: {
        ...createDefaultCustomPieceSpec('Blok'),
        widthMm: 600,
        heightMm: 720,
        depthMm: 560,
        mountingHeightMm
      }
    },
    positionX,
    positionZ,
    rotationDeg: 0,
    frontMaterialId: null, pieceId: null
  }
}

function sceneOf(cabinets: readonly PlacedCabinet[], heightMm = 100): SceneDesign {
  return {
    room: createDefaultRoom(),
    worktop: createDefaultWorktopSettings(),
    frontMaterialId: WHITE,
    plinth: { heightMm, materialId: DARK },
    cabinets
  }
}

function stripsOf(cabinets: readonly PlacedCabinet[], heightMm = 100): readonly PlinthStrip[] {
  const strips = computePlinths(sceneOf(cabinets, heightMm))
  for (let i = 0; i < strips.length; i += 1) {
    for (let j = i + 1; j < strips.length; j += 1) {
      expect(rectsOverlap(strips[i].rect, strips[j].rect)).toBe(false)
    }
  }
  expect(strips.map((strip) => strip.id)).toEqual(strips.map((_, index) => `plinth-${index + 1}`))
  return strips
}

function rectsOf(cabinets: readonly PlacedCabinet[]): FloorRect[] {
  return stripsOf(cabinets).map((strip) => strip.rect)
}

const backRun: readonly PlacedCabinet[] = [
  base('cab-1', -1700, -1220),
  base('cab-2', -1100, -1220),
  base('cab-3', -500, -1220)
]

const BACK_STRIP: FloorRect = { minX: -2000, maxX: -200, minZ: -1008, maxZ: -990 }
const BACK_RETURN: FloorRect = { minX: -218, maxX: -200, minZ: -1500, maxZ: -1008 }

describe('one run', () => {
  it('has a strip 50 behind the carcass front and a return at the open end, none at the wall', () => {
    expect(stripsOf(backRun)).toEqual([
      {
        id: 'plinth-1',
        materialId: DARK,
        rect: BACK_STRIP,
        heightMm: 100,
        axis: 'x',
        lengthMm: 1800,
        memberIds: ['cab-1', 'cab-2', 'cab-3']
      },
      {
        id: 'plinth-2',
        materialId: DARK,
        rect: BACK_RETURN,
        heightMm: 100,
        axis: 'z',
        lengthMm: 492,
        memberIds: ['cab-3']
      }
    ])
  })

  it('has none at height 0', () => {
    expect(stripsOf(backRun, 0)).toEqual([])
    expect(stripsOf([], 100)).toEqual([])
  })

  it('has a return at both ends when it stands free, on the right side for every rotation', () => {
    const cases: [RotationDegrees, FloorRect[]][] = [
      [
        0,
        [
          { minX: -300, maxX: 300, minZ: 212, maxZ: 230 },
          { minX: -300, maxX: -282, minZ: -280, maxZ: 212 },
          { minX: 282, maxX: 300, minZ: -280, maxZ: 212 }
        ]
      ],
      [
        90,
        [
          { minX: 212, maxX: 230, minZ: -300, maxZ: 300 },
          { minX: -280, maxX: 212, minZ: -300, maxZ: -282 },
          { minX: -280, maxX: 212, minZ: 282, maxZ: 300 }
        ]
      ],
      [
        180,
        [
          { minX: -300, maxX: 300, minZ: -230, maxZ: -212 },
          { minX: -300, maxX: -282, minZ: -212, maxZ: 280 },
          { minX: 282, maxX: 300, minZ: -212, maxZ: 280 }
        ]
      ],
      [
        270,
        [
          { minX: -230, maxX: -212, minZ: -300, maxZ: 300 },
          { minX: -212, maxX: 280, minZ: -300, maxZ: -282 },
          { minX: -212, maxX: 280, minZ: 282, maxZ: 300 }
        ]
      ]
    ]
    for (const [rotationDeg, rects] of cases) {
      expect(rectsOf([base('cab-1', 0, 0, rotationDeg)])).toEqual(rects)
    }
  })

  it('two rows with a gap between them are two strips, each with its returns', () => {
    const strips = stripsOf([base('cab-1', -1700, -1220), base('cab-2', -900, -1220)])
    expect(strips.map((strip) => strip.lengthMm)).toEqual([600, 492, 600, 492, 492])
  })

  it('the return follows the depth of the cabinet at that end', () => {
    const strips = stripsOf([base('cab-1', -300, -280), base('cab-2', 300, -350, 0, { depthMm: 700 })])
    expect(strips.map((strip) => strip.lengthMm)).toEqual([1200, 492, 632])
  })
})

describe('what stands on a plinth', () => {
  it('is every floor kind, no hanging kind and no custom piece', () => {
    expect(CABINET_KINDS.filter((kind) => !designStandsOnPlinth(createDefaultDesign(kind)))).toEqual([
      'wall-cabinet'
    ])
    expect(designStandsOnPlinth(piece('cab-1', 0, 0, 0).design)).toBe(false)
  })

  it('a dishwasher space and a tall cabinet count in the run', () => {
    const run = [
      ofKind('tall-cabinet', 'cab-1', -1700, -1220),
      ofKind('dishwasher-space', 'cab-2', -1100, -1220),
      ofKind('fridge-column', 'cab-3', -500, -1220)
    ]
    expect(rectsOf(run)).toEqual([BACK_STRIP, BACK_RETURN])
  })

  it('hanging cabinets and hanging pieces get none and close no end', () => {
    const hanging = [
      ofKind('wall-cabinet', 'cab-4', -500, -1340),
      piece('cab-5', 100, -1220, 1400)
    ]
    expect(rectsOf([...backRun, ...hanging])).toEqual([BACK_STRIP, BACK_RETURN])
  })

  it('a custom piece on the floor gets none, but closes the end it touches', () => {
    expect(rectsOf([...backRun, piece('cab-4', 100, -1220, 0)])).toEqual([BACK_STRIP])
  })
})

describe('corners', () => {
  it('a row starting flush in front of another reaches back to its strip', () => {
    const side = [base('cab-4', -1720, -640, 90), base('cab-5', -1720, -40, 90)]
    expect(rectsOf([...backRun, ...side])).toEqual([
      BACK_STRIP,
      BACK_RETURN,
      { minX: -1508, maxX: -1490, minZ: -990, maxZ: 260 },
      { minX: -2000, maxX: -1508, minZ: 242, maxZ: 260 }
    ])
  })

  it('a row starting flush beside a row that fills the corner reaches its strip', () => {
    const side = [base('cab-1', -1720, -1200, 90), base('cab-2', -1720, -600, 90)]
    const back = [base('cab-3', -1140, -1220), base('cab-4', -540, -1220)]
    expect(rectsOf([...side, ...back])).toEqual([
      { minX: -1508, maxX: -1490, minZ: -1500, maxZ: -300 },
      { minX: -2000, maxX: -1508, minZ: -318, maxZ: -300 },
      { minX: -1490, maxX: -240, minZ: -1008, maxZ: -990 },
      { minX: -258, maxX: -240, minZ: -1500, maxZ: -1008 }
    ])
  })

  const backRow = (first: number): PlacedCabinet[] =>
    [-1435, -305, 825].map((x, index) =>
      base(`cab-${first + index}`, x, -1220, 0, { widthMm: 1130 })
    )
  const rightRow = (first: number): PlacedCabinet[] =>
    [-590, 10].map((z, index) => base(`cab-${first + index}`, 1720, z, 270))

  it('in a dead corner the lower number runs to the wall and the other butts against it', () => {
    expect(rectsOf([...backRow(1), ...rightRow(4)])).toEqual([
      { minX: -2000, maxX: 2000, minZ: -1008, maxZ: -990 },
      { minX: 1490, maxX: 1508, minZ: -990, maxZ: 310 },
      { minX: 1508, maxX: 2000, minZ: 292, maxZ: 310 }
    ])
    expect(rectsOf([...backRow(3), ...rightRow(1)])).toEqual([
      { minX: 1490, maxX: 1508, minZ: -1500, maxZ: 310 },
      { minX: 1508, maxX: 2000, minZ: 292, maxZ: 310 },
      { minX: -2000, maxX: 1490, minZ: -1008, maxZ: -990 }
    ])
  })

  it('something standing in the corner keeps the rows apart', () => {
    const block: PlacedCabinet = {
      ...piece('cab-9', 1700, -1220, 0),
      design: {
        kind: 'custom-piece',
        spec: { ...createDefaultCustomPieceSpec('Hoek'), widthMm: 500, heightMm: 720, depthMm: 500 }
      }
    }
    expect(stripsOf([...backRow(1), ...rightRow(4), block]).map((strip) => strip.lengthMm)).toEqual([
      3390, 492, 1200, 492, 492
    ])
  })

  it('gives the same strips for any array order', () => {
    const all = [...backRow(1), ...rightRow(4)]
    expect(stripsOf([...all].reverse())).toEqual(stripsOf(all))
  })
})
