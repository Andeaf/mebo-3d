import { describe, expect, it } from 'vitest'
import { createDefaultDesign } from '@core/catalog/registry'
import { designWithWidthMm } from '@core/design'
import { distanceFromWall, dragInRow, resizeInRow, resizeRoom, setDistanceFromWall, wallOf, type PlacementResult } from '@core/placement'
import type { PlacedCabinet, SceneDesign } from '@core/scene'
import {
  backRow,
  find,
  isLegalScene,
  onBack,
  onSide,
  placed,
  refusal,
  sceneOf,
  spanX,
  spansX,
  spanZ,
  unit,
  ROOM
} from './placementFixtures'

function resize(scene: SceneDesign, id: string, widthMm: number): PlacementResult {
  const cabinet = find(scene, id)
  return resizeInRow(scene, { ...cabinet, design: designWithWidthMm(cabinet.design, widthMm) })
}

function drag(scene: SceneDesign, id: string, x: number, z = -1220): SceneDesign {
  const next = dragInRow(scene, id, x, z)
  if (next === null) {
    throw new Error('the drag was held')
  }
  expect(isLegalScene(next)).toBe(true)
  return next
}

describe('A3: widening', () => {
  it('keeps the left edge and moves the cabinets to the right', () => {
    const next = placed(resize(sceneOf(backRow(-2000, 600, 600, 800, 600, 600)), 'cab-3', 900)).scene
    expect(spansX(next)).toEqual([[-2000, -1400], [-1400, -800], [-800, 100], [100, 700], [700, 1300]])
  })

  it('uses up a gap first', () => {
    const [a, b] = backRow(-2000, 600, 800)
    const c = onBack(unit('cab-3'), -450, 600)
    const next = placed(resize(sceneOf([a, b, c]), 'cab-2', 900)).scene
    expect(spansX(next)).toEqual([[-2000, -1400], [-1400, -500], [-450, 150]])
    expect(find(next, 'cab-3')).toBe(c)
  })

  it('keeps the right edge and moves the rest left when the right is full', () => {
    const next = placed(resize(sceneOf(backRow(-1000, 600, 800, 1000, 600)), 'cab-2', 1000)).scene
    expect(spansX(next)).toEqual([[-1200, -600], [-600, 400], [400, 1400], [1400, 2000]])
  })

  it('refuses with the missing mm when neither side has room', () => {
    const scene = sceneOf(backRow(-2000, 600, 600, 800, 1200, 740))
    expect(refusal(resize(scene, 'cab-3', 900))).toEqual({ ok: false, reason: 'space', missingMm: 40, offer: null, wallId: null })
    expect(resize(scene, 'cab-3', 860).ok).toBe(true)
    expect(resize(scene, 'cab-3', 861).ok).toBe(false)
  })

  it('never pushes a row into the dead corner of an L', () => {
    const row = backRow(-2000, 600, 600, 800, 1000, 300)
    const side = onSide(unit('side'), 'right', -890, 600)
    const scene = sceneOf([...row, side])
    expect(spanX(scene, 'cab-5')).toEqual([1000, 1300])
    expect(refusal(resize(scene, 'cab-3', 900)).missingMm).toBe(10)
    expect(spanX(placed(resize(scene, 'cab-5', 390)).scene, 'cab-5')).toEqual([1000, 1390])
    expect(refusal(resize(scene, 'cab-5', 400)).missingMm).toBe(10)
    expect(placed(resize(sceneOf(row), 'cab-3', 900)).ok).toBe(true)
  })

  it('keeps the wall as the limit for a row that already stands past the dead corner', () => {
    const scene = sceneOf([...backRow(-2000, 1200, 1200, 1100), onSide(unit('side'), 'right', -890, 600)])
    expect(spanX(scene, 'cab-3')).toEqual([400, 1500])
    expect(spanX(placed(resize(scene, 'cab-1', 1100)).scene, 'cab-3')).toEqual([300, 1400])
    expect(spanX(placed(resize(scene, 'cab-3', 1200)).scene, 'cab-3')).toEqual([400, 1600])
  })

  it('moves hanging cabinets only when a tall one hits them', () => {
    const tall = onBack(unit('tall', 'tall-cabinet'), -1400, 600)
    const upper = onBack(unit('upper', 'wall-cabinet'), -800, 600)
    const over = onBack(unit('over', 'wall-cabinet'), -2000, 600)
    const scene = sceneOf([onBack(unit('base'), -2000, 600), tall, upper, over])
    const next = placed(resize(scene, 'base', 700)).scene
    expect(spanX(next, 'tall')).toEqual([-1300, -700])
    expect(spanX(next, 'upper')).toEqual([-700, -100])
    expect(find(next, 'over')).toBe(over)
  })

  it('pushes hanging neighbours, never a tall cabinet', () => {
    const scene = sceneOf([
      onBack(unit('a', 'wall-cabinet'), -1000, 600),
      onBack(unit('b', 'wall-cabinet'), -400, 600),
      onBack(unit('tall', 'tall-cabinet'), 250, 600)
    ])
    const right = placed(resize(scene, 'a', 650)).scene
    expect([spanX(right, 'a'), spanX(right, 'b'), spanX(right, 'tall')]).toEqual([[-1000, -350], [-350, 250], [250, 850]])
    const left = placed(resize(scene, 'b', 700)).scene
    expect([spanX(left, 'a'), spanX(left, 'b')]).toEqual([[-1100, -500], [-500, 200]])
  })
})

describe('narrowing', () => {
  it('closes the row, so there and back leaves no hole', () => {
    const start = sceneOf(backRow(-2000, 600, 600, 800, 600, 600))
    const wide = placed(resize(start, 'cab-3', 900)).scene
    expect(spansX(placed(resize(wide, 'cab-3', 800)).scene)).toEqual(spansX(start))
  })

  it('keeps the right edge of a row that ends against the right wall', () => {
    const start = sceneOf(backRow(-1000, 600, 800, 1000, 600))
    const wide = placed(resize(start, 'cab-2', 1000)).scene
    expect(spansX(placed(resize(wide, 'cab-2', 800)).scene)).toEqual(spansX(start))
  })

  it('leaves cabinets beyond a gap where they are', () => {
    const [a, b] = backRow(-2000, 600, 800)
    const c = onBack(unit('cab-3'), -450, 600)
    expect(spansX(placed(resize(sceneOf([a, b, c]), 'cab-2', 700)).scene)).toEqual([[-2000, -1400], [-1400, -700], [-450, 150]])
  })
})

describe('a new depth', () => {
  it('keeps the back on the wall', () => {
    const scene = sceneOf([onBack(unit('a'), 0, 600), onSide(unit('b'), 'left', 0, 600)])
    for (const [id, depthMm] of [['a', 400], ['a', 700], ['b', 400]] as const) {
      const cabinet = find(scene, id)
      const design = createDefaultDesign('base-cabinet')
      if (design.kind !== 'base-cabinet') {
        throw new Error('expected a base cabinet')
      }
      const next = placed(resizeInRow(scene, { ...cabinet, design: { ...design, params: { ...design.params, depthMm } } })).scene
      expect(wallOf(next, find(next, id))).toBe(id === 'a' ? 'back' : 'left')
      expect(id === 'a' ? spanX(next, id) : spanZ(next, id)).toEqual([0, 600])
    }
  })
})

describe('A5: dragging', () => {
  const row = sceneOf(backRow(-2000, 600, 800, 600))

  it('reorders when the centre passes the neighbour', () => {
    expect(drag(row, 'cab-1', -1000)).toMatchObject({ cabinets: row.cabinets })
    const next = drag(row, 'cab-1', -999)
    expect(spansX(next)).toEqual([[-1200, -600], [-2000, -1200], [-600, 0]])
    expect(find(next, 'cab-3')).toBe(find(row, 'cab-3'))
    expect(dragInRow(row, 'cab-1', -1700, -1220)).toBe(row)
    expect(spansX(drag(row, 'cab-3', -1001))).toEqual([[-2000, -1400], [-800, 0], [-1400, -800]])
  })

  it('slides freely along a free wall, exact to the mm', () => {
    const alone = sceneOf([onBack(unit('a'), 0, 600)])
    expect(spanX(drag(alone, 'a', 437), 'a')).toEqual([137, 737])
    expect(spanX(drag(alone, 'a', 5000), 'a')).toEqual([1400, 2000])
  })

  it('keeps its wall until the centre is more than 300 closer to another', () => {
    const alone = sceneOf([onBack(unit('a'), -1700, 600)])
    const stays = drag(alone, 'a', -1800, -1000)
    expect(wallOf(stays, find(stays, 'a'))).toBe('back')
    const moves = drag(alone, 'a', -1900, -900)
    expect(wallOf(moves, find(moves, 'a'))).toBe('left')
    expect(spanZ(moves, 'a')).toEqual([-1200, -600])
  })

  it('leaves the wall when pulled more than 500 off it', () => {
    const alone = sceneOf([onBack(unit('a'), 0, 600)])
    expect(wallOf(alone, find(drag(alone, 'a', 300, -720), 'a'))).toBe('back')
    const free = find(drag(alone, 'a', 300, -719), 'a')
    expect(free).toMatchObject({ positionX: 300, positionZ: -719, rotationDeg: 0 })
  })

  it('pushes neighbours aside when it joins the row on another wall', () => {
    const scene = sceneOf([onSide(unit('s'), 'left', 400, 600), ...backRow(-800, 600, 600)])
    const next = drag(scene, 's', -190, -1300)
    expect(spanX(next, 's')).toEqual([-200, 400])
    expect([spanX(next, 'cab-1'), spanX(next, 'cab-2')]).toEqual([[-800, -200], [400, 1000]])
  })

  it('snaps a wall cabinet to the edges of the units below', () => {
    const scene = sceneOf([onBack(unit('b'), -1400, 600), onBack(unit('w', 'wall-cabinet', 450), 500, 450)])
    expect(spanX(drag(scene, 'w', -1385 + 225, -1340), 'w')).toEqual([-1400, -950])
    expect(spanX(drag(scene, 'w', -820 - 225, -1340), 'w')).toEqual([-1250, -800])
    expect(spanX(drag(scene, 'w', -1360 + 225, -1340), 'w')).toEqual([-1360, -910])
  })

  it('does not reorder into the dead corner of an L', () => {
    const scene = sceneOf([...backRow(-10, 600, 800), onSide(unit('side'), 'right', -890, 600)])
    expect(spanX(scene, 'cab-2')).toEqual([590, 1390])
    const next = drag(scene, 'cab-1', 1900)
    expect([spanX(next, 'cab-1'), spanX(next, 'cab-2')]).toEqual([[790, 1390], [-10, 790]])
  })

  it('can still be dragged into a front zone', () => {
    const room = { ...ROOM, widthMm: 2000 }
    const cabinets: PlacedCabinet[] = [0, 1, 2].map((index) => onSide(unit(`l${index}`), 'left', -1500 + 600 * index, 600, room))
    const scene = sceneOf([...cabinets, onSide(unit('d'), 'left', 300, 600, room)], room)
    const next = drag(scene, 'd', 900, -200)
    expect(wallOf(next, find(next, 'd'))).toBe('right')
    expect(spanZ(next, 'd')).toEqual([-500, 100])
  })
})

describe('the distance from the wall', () => {
  it('reads left and right as seen facing the wall', () => {
    const scene = sceneOf([
      onBack(unit('b'), -1400, 600),
      onSide(unit('l'), 'left', 100, 600),
      onSide(unit('r'), 'right', 100, 600)
    ])
    expect(distanceFromWall(scene, 'b')).toEqual({ fromLeftMm: 600, fromRightMm: 2800 })
    expect(distanceFromWall(scene, 'l')).toEqual({ fromLeftMm: 800, fromRightMm: 1600 })
    expect(distanceFromWall(scene, 'r')).toEqual({ fromLeftMm: 1600, fromRightMm: 800 })
  })

  it('is exact, and pushes neighbours', () => {
    const scene = sceneOf(backRow(-2000, 600, 600))
    expect(spansX(placed(setDistanceFromWall(scene, 'cab-1', 'left', 20)).scene)).toEqual([[-1980, -1380], [-1380, -780]])
    expect(spanX(placed(setDistanceFromWall(scene, 'cab-2', 'right', 20)).scene, 'cab-2')).toEqual([1380, 1980])
    const apart = sceneOf([onBack(unit('a'), -1000, 600), onBack(unit('b'), -300, 600)])
    expect(spansX(placed(setDistanceFromWall(apart, 'b', 'left', 900)).scene)).toEqual([[-1700, -1100], [-1100, -500]])
  })

  it('refuses with the mm that narrower neighbours would have to give', () => {
    const scene = sceneOf(backRow(-2000, 600, 600))
    expect(refusal(setDistanceFromWall(scene, 'cab-2', 'left', 580)).missingMm).toBe(20)
    expect(refusal(setDistanceFromWall(scene, 'cab-1', 'left', 2900)).missingMm).toBe(100)
    expect(refusal(setDistanceFromWall(scene, 'cab-1', 'left', -5)).missingMm).toBeNull()
  })

  it('stays out of the dead corner', () => {
    const scene = sceneOf([...backRow(-10, 600, 800), onSide(unit('side'), 'right', -890, 600)])
    expect(refusal(setDistanceFromWall(scene, 'cab-2', 'right', 609))).toMatchObject({ reason: 'corner', missingMm: 1, wallId: 'right' })
    expect(placed(setDistanceFromWall(scene, 'cab-2', 'right', 700)).ok).toBe(true)
  })
})

describe('another room size', () => {
  const kitchen = sceneOf([
    ...backRow(-2000, 600, 800, 600),
    onBack(unit('w', 'wall-cabinet'), -1400, 600),
    onSide(unit('r'), 'right', -890, 600),
    onSide(unit('l'), 'left', 0, 600),
    { ...unit('island'), positionX: 0, positionZ: 600, rotationDeg: 0 }
  ])

  it('keeps every cabinet on its wall and at its distance along it', () => {
    const next = placed(resizeRoom(kitchen, { ...ROOM, widthMm: 5000, lengthMm: 4000 })).scene
    expect([spanX(next, 'cab-1'), spanX(next, 'cab-2'), spanX(next, 'cab-3')]).toEqual([[-2500, -1900], [-1900, -1100], [-1100, -500]])
    expect(spanX(next, 'w')).toEqual([-1900, -1300])
    expect(spanZ(next, 'r')).toEqual([-1390, -790])
    expect(spanZ(next, 'l')).toEqual([-500, 100])
    expect(['cab-1', 'w', 'r', 'l', 'island'].map((id) => wallOf(next, find(next, id)))).toEqual(['back', 'back', 'right', 'left', null])
    expect(find(next, 'island')).toBe(find(kitchen, 'island'))
    expect(next.cabinets.map((cabinet) => cabinet.id)).toEqual(kitchen.cabinets.map((cabinet) => cabinet.id))
  })

  it('pulls a row that no longer fits along the wall, and refuses with the mm when it cannot', () => {
    const scene = sceneOf(backRow(-1400, 600, 800, 600))
    expect(spansX(placed(resizeRoom(scene, { ...ROOM, widthMm: 2400 })).scene)).toEqual([[-800, -200], [-200, 600], [600, 1200]].map(([from, to]) => [from, to]))
    const wide = sceneOf(backRow(-2000, 1200, 1200, 1200))
    expect(refusal(resizeRoom(wide, { ...ROOM, widthMm: 3000 }))).toEqual({ ok: false, reason: 'space', missingMm: 600, offer: null, wallId: null })
  })
})
