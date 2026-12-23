import { describe, expect, it } from 'vitest'
import { clampDesign, designFootprintSize, designWithWidthMm } from '@core/design'
import { createDefaultCustomPieceSpec } from '@core/customPiece'
import { acceptOffer, resizeInRow, setDistanceFromWall, type NewCabinet } from '@core/placement'
import type { RoomDesign } from '@core/room'
import type { PlacedCabinet, SceneDesign } from '@core/scene'
import {
  add,
  backRow,
  find,
  onBack,
  onSide,
  placed,
  refusal,
  sceneOf,
  spanX,
  spanZ,
  unit
} from './placementFixtures'

describe('A1: a new floor cabinet', () => {
  it('starts in the left corner of the back wall and continues to the right', () => {
    const first = placed(add(sceneOf([]), unit('a')))
    expect(find(first.scene, 'a')).toMatchObject({ positionX: -1700, positionZ: -1220, rotationDeg: 0 })
    expect(first.wallId).toBe('back')
    expect(spanX(placed(add(first.scene, unit('b'))).scene, 'b')).toEqual([-1400, -800])
  })

  it('goes flush right of the selected cabinet, else flush left', () => {
    const row = sceneOf(backRow(-2000, 600, 600, 800, 600, 600))
    expect(spanX(placed(add(row, unit('n'), { besideId: 'cab-5' })).scene, 'n')).toEqual([1200, 1800])
    const middle = sceneOf(backRow(-600, 600, 600))
    expect(spanX(placed(add(middle, unit('n'), { besideId: 'cab-1' })).scene, 'n')).toEqual([-1200, -600])
  })

  it('goes to a side wall 900 in front of a full back row', () => {
    const result = placed(add(sceneOf(backRow(-2000, 600, 600, 600, 600, 600, 600)), unit('n')))
    expect(result.wallId).toBe('left')
    expect(spanZ(result.scene, 'n')).toEqual([-40, 560])
    expect(find(result.scene, 'n').rotationDeg).toBe(90)
  })

  it('takes the wall shown in Front view first', () => {
    const result = placed(add(sceneOf([]), unit('n'), { wallId: 'front' }))
    expect(result.wallId).toBe('front')
    expect(spanX(result.scene, 'n')).toEqual([1400, 2000])
    expect(result.offer).toBeNull()
  })

  it('stands on the floor whatever hangs above, and beside a free-standing selection with its front aligned', () => {
    const upper = onBack(unit('u', 'wall-cabinet'), -2000, 600)
    expect(spanX(placed(add(sceneOf([upper]), unit('n'), { besideId: 'u' })).scene, 'n')).toEqual([-2000, -1400])
    const island: PlacedCabinet = { ...unit('i'), positionX: 0, positionZ: 300, rotationDeg: 0 }
    const beside = placed(add(sceneOf([island]), unit('n'), { besideId: 'i' }))
    expect(find(beside.scene, 'n')).toMatchObject({ positionX: 600, positionZ: 300, rotationDeg: 0 })
    expect(beside.wallId).toBeNull()
  })

  it('gives the missing mm when nothing is free anywhere', () => {
    const scene = blockedSides(backRow(-2000, 1200, 1200, 1200, 200))
    expect(refusal(add(scene, unit('n', 'base-cabinet', 900)))).toEqual({
      ok: false,
      reason: 'space',
      missingMm: 700,
      offer: null,
      wallId: null
    })
  })
})

function blockedSides(back: readonly PlacedCabinet[]): SceneDesign {
  const side = (name: 'left' | 'right'): PlacedCabinet[] => [
    onSide(unit(`${name}-1`, 'base-cabinet', 1200), name, -40, 1200),
    onSide(unit(`${name}-2`, 'base-cabinet', 340), name, 1160, 340)
  ]
  return sceneOf([...back, ...side('left'), ...side('right')])
}

const KITCHEN = [
  onBack(unit('fridge', 'fridge-column'), -2000, 600),
  onBack(unit('base'), -1400, 600),
  onBack(unit('sink', 'sink-cabinet'), -800, 800),
  onBack(unit('oven', 'oven-hob-cabinet'), 0, 600),
  onBack(unit('drawers', 'drawer-cabinet'), 600, 600)
]

describe('A2: a new wall cabinet', () => {
  it.each([0, 100])('hangs above the first uncovered base unit, as wide as it (plinth %i)', (plinthMm) => {
    let scene = sceneOf(KITCHEN, undefined, plinthMm)
    for (const id of ['w1', 'w2', 'w3']) {
      const result = placed(add(scene, unit(id, 'wall-cabinet'), { besideId: id === 'w1' ? 'drawers' : 'w1' }))
      expect(result.offer).toBeNull()
      scene = result.scene
    }
    expect([spanX(scene, 'w1'), spanX(scene, 'w2'), spanX(scene, 'w3')]).toEqual([
      [-1400, -800],
      [-800, 0],
      [0, 600]
    ])
    expect(['w1', 'w2', 'w3'].map((id) => find(scene, id).positionZ)).toEqual([-1340, -1340, -1340])
  })

  it('takes the first stretch free at its height when every unit is covered; tall cabinets block it', () => {
    const scene = sceneOf([
      onBack(unit('fridge', 'fridge-column'), -2000, 600),
      onBack(unit('base'), -1400, 600),
      onBack(unit('w1', 'wall-cabinet'), -1400, 600)
    ])
    expect(spanX(placed(add(scene, unit('w2', 'wall-cabinet'))).scene, 'w2')).toEqual([-800, -200])
  })

  it('clamps the adopted width and still aligns left', () => {
    const wide = onBack(unit('d', 'dishwasher-space'), -1000, 600)
    const narrow = { ...wide, design: designWithWidthMm(wide.design, 250), positionX: -875 }
    expect(spanX(placed(add(sceneOf([narrow]), unit('w', 'wall-cabinet'))).scene, 'w')).toEqual([-1000, -700])
  })

  it('a duplicate keeps its width: flush right, flush left, then the first free stretch', () => {
    const copy = unit('copy', 'wall-cabinet', 700)
    const at = (...cabinets: PlacedCabinet[]): readonly [number, number] =>
      spanX(
        placed(add(sceneOf([...KITCHEN, ...cabinets]), copy, { besideId: 'w', matchBelow: false })).scene,
        'copy'
      )
    const original = onBack(unit('w', 'wall-cabinet', 700), 0, 700)
    expect(at(original)).toEqual([700, 1400])
    const right = onBack(unit('r', 'wall-cabinet', 600), 700, 600)
    expect(at(original, right)).toEqual([-700, 0])
    const left = onBack(unit('l', 'wall-cabinet', 300), -300, 300)
    expect(at(original, right, left)).toEqual([-1400, -700])
  })

  it('never resizes a hanging custom piece', () => {
    const piece: NewCabinet = {
      id: 'p',
      design: {
        kind: 'custom-piece',
        spec: { ...createDefaultCustomPieceSpec(''), widthMm: 500, heightMm: 400, depthMm: 300, mountingHeightMm: 1500 }
      },
      frontMaterialId: null, pieceId: null
    }
    expect(spanX(placed(add(sceneOf(KITCHEN), piece)).scene, 'p')).toEqual([-1400, -900])
  })
})

describe('A4: the gap after a delete', () => {
  const row = sceneOf(backRow(-2000, 600, 600, 800, 600, 600).filter((cabinet) => cabinet.id !== 'cab-3'))

  it('is filled by the next cabinet that fits', () => {
    expect(spanX(placed(add(row, unit('n'))).scene, 'n')).toEqual([-800, -200])
  })

  it('is passed by for one that does not: the tight right corner', () => {
    const result = placed(add(row, unit('n', 'base-cabinet', 900)))
    expect(result.wallId).toBe('right')
    expect(spanZ(result.scene, 'n')).toEqual([-890, 10])
  })
})

describe('A6: corners', () => {
  const back = backRow(-2000, 1200, 800)

  it('starts the side row 610 from the corner and lets the back row grow to 1390', () => {
    const side = placed(add(sceneOf(back), unit('s'), { wallId: 'right' }))
    expect(side.wallId).toBe('right')
    expect(spanZ(side.scene, 's')).toEqual([-890, -290])
    const fits = placed(add(sceneOf([...side.scene.cabinets, onBack(unit('g1', 'base-cabinet', 790), 0, 790)]), unit('n')))
    expect(spanX(fits.scene, 'n')).toEqual([790, 1390])
    const tooFar = sceneOf([...side.scene.cabinets, onBack(unit('g1', 'base-cabinet', 791), 0, 791)])
    expect(placed(add(tooFar, unit('n'))).wallId).toBe('right')
  })

  it('leaves an open corner once the back row stands past 1390', () => {
    const past = sceneOf(backRow(-1390, 1200, 1200, 400))
    const only = placed(add(past, unit('s', 'base-cabinet', 700), { wallId: 'right' }))
    expect(spanZ(only.scene, 's')).toEqual([-40, 660])
  })

  it('makes room for a row on the left wall when the first cabinet is set 610 from it', () => {
    const moved = placed(setDistanceFromWall(sceneOf(back), 'cab-1', 'left', 610))
    expect([spanX(moved.scene, 'cab-1'), spanX(moved.scene, 'cab-2')]).toEqual([
      [-1390, -190],
      [-190, 610]
    ])
    const side = placed(add(moved.scene, unit('s'), { wallId: 'left' }))
    expect(spanZ(side.scene, 's')).toEqual([-890, -290])
  })
})

describe('A7: the remainder of a row', () => {
  const full = sceneOf(backRow(-2000, 1200, 1200, 1200))

  it('is offered when the cabinet went to another wall, and one click puts it there', () => {
    const added = placed(add(full, unit('n'), { besideId: 'cab-3' }))
    expect(added.wallId).toBe('left')
    expect(spanZ(added.scene, 'n')).toEqual([-40, 560])
    expect(added.offer).toEqual({ wallId: 'back', fromMm: 1600, widthMm: 400 })
    const narrower = clampDesign(designWithWidthMm(unit('n').design, 400))
    const accepted = placed(acceptOffer(full, { ...unit('n'), design: narrower }, added.offer!))
    expect(accepted.wallId).toBe('back')
    expect(spanX(accepted.scene, 'n')).toEqual([1600, 2000])
  })

  it('is not offered under the minimum width or for a fixed width or a custom piece', () => {
    const until1750 = sceneOf(backRow(-2000, 1200, 1200, 1200, 150))
    expect(placed(add(until1750, unit('n'), { besideId: 'cab-4' })).offer).toBeNull()
    expect(placed(add(full, unit('n', 'oven-hob-cabinet'), { besideId: 'cab-3' })).offer).toBeNull()
    const piece: NewCabinet = {
      id: 'p',
      design: { kind: 'custom-piece', spec: createDefaultCustomPieceSpec('') },
      frontMaterialId: null, pieceId: null
    }
    expect(placed(add(full, piece, { besideId: 'cab-3' })).offer).toBeNull()
  })

  it('looks right of the selection, then left, and without a selection at the longest stretch', () => {
    const row = sceneOf([
      onBack(unit('a', 'base-cabinet', 1000), -1500, 1000),
      onBack(unit('b', 'base-cabinet', 1200), -500, 1200),
      onBack(unit('c', 'base-cabinet', 950), 700, 950)
    ])
    expect(placed(add(row, unit('n'), { besideId: 'c' })).offer).toEqual({ wallId: 'back', fromMm: 1650, widthMm: 350 })
    expect(placed(add(row, unit('n'), { besideId: 'a' })).offer).toEqual({ wallId: 'back', fromMm: -2000, widthMm: 500 })
    expect(placed(add(row, unit('n'), { besideId: 'b' })).offer).toBeNull()
    expect(placed(add(row, unit('n'))).offer).toEqual({ wallId: 'back', fromMm: -2000, widthMm: 500 })
  })

  it('comes with the refusal when nothing is free anywhere', () => {
    const scene = blockedSides(backRow(-2000, 1200, 1200, 1200))
    const offer = { wallId: 'back', fromMm: 1600, widthMm: 400 }
    expect(refusal(add(scene, unit('n', 'base-cabinet', 900), { besideId: 'cab-3' }))).toEqual({
      ok: false,
      reason: 'space',
      missingMm: 500,
      offer,
      wallId: null
    })
    expect(refusal(add(scene, unit('n'), { besideId: 'cab-3' }))).toEqual({
      ok: false,
      reason: 'front-zone',
      missingMm: null,
      offer,
      wallId: null
    })
  })

  it('refuses an offer that no longer fits', () => {
    expect(acceptOffer(full, unit('n'), { wallId: 'back', fromMm: 1600, widthMm: 400 }).ok).toBe(false)
  })
})

describe('A8: the front zone', () => {
  it('is named, without mm, in a room 1400 wide', () => {
    const narrow: RoomDesign = { widthMm: 1400, lengthMm: 3000, wallHeightMm: 2600 }
    const left = [0, 1, 2, 3, 4].map((index) =>
      onSide(unit(`cab-${index}`), 'left', -1500 + 600 * index, 600, narrow)
    )
    expect(refusal(add(sceneOf(left, narrow), unit('n'), { besideId: 'cab-4' }))).toEqual({
      ok: false,
      reason: 'front-zone',
      missingMm: null,
      offer: null,
      wallId: null
    })
  })

  it('blocks a cabinet in front of an island as well', () => {
    const island: PlacedCabinet = { ...unit('i', 'base-cabinet', 1200), positionX: -1000, positionZ: 0, rotationDeg: 180 }
    const result = placed(add(sceneOf([island]), unit('n')))
    expect(spanX(result.scene, 'n')).toEqual([-350, 250])
  })
})

describe('the missing mm are true', () => {
  it('freeing exactly that many mm makes the cabinet fit, one less does not', () => {
    const wide = unit('n', 'base-cabinet', 900)
    const scene = blockedSides(backRow(-2000, 1200, 1200, 1200))
    const missing = refusal(add(scene, wide)).missingMm!
    const freed = (mm: number): SceneDesign => {
      const last = find(scene, 'cab-3')
      const { widthMm } = designFootprintSize(last.design)
      return placed(resizeInRow(scene, { ...last, design: designWithWidthMm(last.design, widthMm - mm) })).scene
    }
    expect(spanX(placed(add(freed(missing), wide)).scene, 'n')).toEqual([1100, 2000])
    expect(add(freed(missing - 1), wide).ok).toBe(false)
  })
})
