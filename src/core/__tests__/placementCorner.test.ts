import { describe, expect, it } from 'vitest'
import { compartmentPieceOf, designWidthLimits, designWithWidthMm, validateDesign } from '@core/design'
import { checkCompartmentPiece } from '@core/compartment/check'
import { createStarterSpec } from '@core/compartment/starters'
import { resizeInRow, resizeRoom, setDistanceFromWall, type PlacementResult } from '@core/placement'
import type { SceneDesign } from '@core/scene'
import { add, backRow, find, onBack, onSide, placed, refusal, sceneOf, unit, ROOM } from './placementFixtures'

function resize(scene: SceneDesign, id: string, widthMm: number): PlacementResult {
  const cabinet = find(scene, id)
  return resizeInRow(scene, { ...cabinet, design: designWithWidthMm(cabinet.design, widthMm) })
}

const AT_CORNER = { ok: false, reason: 'corner', offer: null }

describe('a refusal at a corner', () => {
  const plan = sceneOf([...backRow(-2000, 600, 600, 800, 600, 600), onSide(unit('side'), 'right', -890, 600)])

  it('gives the numbers of the plan', () => {
    expect(resize(plan, 'cab-3', 990).ok).toBe(true)
    expect(refusal(resize(plan, 'cab-3', 1000))).toEqual({ ...AT_CORNER, missingMm: 10, wallId: 'right' })
  })

  it('says corner up to the 50 mm that are kept free, and space beyond', () => {
    expect(refusal(resize(plan, 'cab-3', 1040))).toMatchObject({ reason: 'corner', missingMm: 50 })
    expect(refusal(resize(plan, 'cab-3', 1041))).toMatchObject({ reason: 'space', missingMm: 51, wallId: null })
  })

  it('names the left wall for a row against the left corner', () => {
    const row = backRow(-1390, 1200, 1200, 990)
    const scene = sceneOf([...row, onSide(unit('side'), 'left', -890, 600)])
    expect(refusal(resize(scene, 'cab-3', 1020))).toEqual({ ...AT_CORNER, missingMm: 30, wallId: 'left' })
  })

  it('names the back wall for a row on a side wall', () => {
    const scene = sceneOf([
      ...backRow(-2000, 1200, 1200, 990),
      onSide(unit('s1'), 'right', -890, 600),
      onSide(unit('s2', 'base-cabinet', 1200), 'right', -290, 1200),
      onSide(unit('s3', 'base-cabinet', 590), 'right', 910, 590)
    ])
    expect(refusal(resize(scene, 's1', 620))).toEqual({ ...AT_CORNER, missingMm: 20, wallId: 'back' })
  })

  it('says space at the bare wall, at a barrier and in the zone in front of the other row', () => {
    const bare = sceneOf(backRow(-2000, 600, 600, 800, 1200, 740))
    expect(refusal(resize(bare, 'cab-3', 900))).toMatchObject({ reason: 'space', missingMm: 40, wallId: null })
    const barrier = sceneOf([
      ...backRow(-2000, 1200, 1100),
      { ...unit('island'), positionX: 650, positionZ: -1000, rotationDeg: 0 }
    ])
    expect(refusal(resize(barrier, 'cab-2', 1190))).toMatchObject({ reason: 'space', missingMm: 40 })
    const zone = sceneOf([...backRow(-2000, 1200, 1000, 300), onSide(unit('side'), 'right', -900, 600)])
    expect(refusal(resize(zone, 'cab-2', 1070))).toMatchObject({ reason: 'space', missingMm: 30 })
  })

  it('says corner for a typed distance', () => {
    expect(refusal(setDistanceFromWall(plan, 'cab-5', 'right', 580))).toEqual({ ...AT_CORNER, missingMm: 30, wallId: 'right' })
    expect(refusal(setDistanceFromWall(plan, 'cab-5', 'right', 500))).toMatchObject({ reason: 'space', missingMm: null })
    expect(refusal(setDistanceFromWall(plan, 'cab-1', 'left', 200))).toEqual({ ...AT_CORNER, missingMm: 10, wallId: 'right' })
  })

  it('says corner for a new cabinet that only the 50 mm keep out', () => {
    const room = { ...ROOM, lengthMm: 2000 }
    const side = (id: string, at: 'left' | 'right'): ReturnType<typeof onSide> =>
      onSide(unit(id, 'base-cabinet', 1200), at, -390, 1200, room)
    const scene = sceneOf(
      [side('l', 'left'), side('r', 'right'), ...backRow(-1390, 1200, 1010).map((cabinet) => ({ ...cabinet, positionZ: -720 }))],
      room
    )
    const result = refusal(add(scene, unit('n')))
    expect(result).toMatchObject({ reason: 'corner', missingMm: 30, wallId: 'right' })
  })

  it('never says corner for a room size', () => {
    const smaller = refusal(resizeRoom(sceneOf([...plan.cabinets.slice(0, 5)]), { ...ROOM, widthMm: 3150 }))
    expect(smaller.reason).toBe('space')
  })
})

describe('the width of a compartment piece', () => {
  const upper = (widthMm: number) =>
    compartmentPieceOf({
      ...createStarterSpec('tv-bench'),
      widthMm,
      mountingHeightMm: 1400
    })

  it('takes the width of the unit below when its compartments allow it, and skips the unit otherwise', () => {
    const wide = sceneOf([onBack(unit('b', 'base-cabinet', 1200), -1000, 1200)])
    const over = placed(add(wide, { id: 'p', design: upper(1800), frontMaterialId: null, pieceId: null })).scene
    expect(find(over, 'p').design).toMatchObject({ spec: { widthMm: 1200 } })
    expect(find(over, 'p').positionX).toBe(-400)
    const narrow = sceneOf([onBack(unit('b', 'base-cabinet', 300), -1000, 300)])
    const beside = placed(add(narrow, { id: 'p', design: upper(1800), frontMaterialId: null, pieceId: null })).scene
    expect(find(beside, 'p').design).toMatchObject({ spec: { widthMm: 1800 } })
    expect(validateDesign(find(beside, 'p').design)).toEqual([])
  })

  it('is never offered at a width its compartments do not fit in', () => {
    const smallest = designWidthLimits(compartmentPieceOf(createStarterSpec('tv-bench')))!.min
    for (const freeMm of [300, smallest - 1, smallest, 900, 1500]) {
      const taken = 4000 - freeMm
      const row = backRow(-2000, 1200, 1200, taken - 2400 > 1200 ? 1200 : taken - 2400)
      const last = taken - 3600
      const cabinets = last > 0 ? [...row, onBack(unit('x', 'base-cabinet', last), 1600, last)] : row
      const bench = { ...createStarterSpec('tv-bench') }
      const result = add(sceneOf(cabinets), { id: 'p', design: compartmentPieceOf(bench), frontMaterialId: null, pieceId: null })
      if (result.offer !== null) {
        const offered = designWithWidthMm(compartmentPieceOf(bench), result.offer.widthMm)
        expect(offered.kind === 'compartment-piece' && checkCompartmentPiece(offered.spec)).toBeNull()
        expect(freeMm).toBeGreaterThanOrEqual(smallest)
      } else {
        expect(freeMm).toBeLessThan(smallest)
      }
    }
  })
})
