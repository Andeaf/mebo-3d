import { describe, expect, it } from 'vitest'
import { compartmentPieceOf, designWithWidthMm } from '@core/design'
import { createStarterSpec } from '@core/compartment/starters'
import { dragInRow, lineUpAfter, resizeInRow, resizeRoom } from '@core/placement'
import type { PlacedCabinet, SceneDesign } from '@core/scene'
import { backRow, find, isLegalScene, onBack, onSide, placed, sceneOf, spanX, unit, ROOM } from './placementFixtures'

function wall(id: string, minX: number, widthMm: number): PlacedCabinet {
  return onBack(unit(id, 'wall-cabinet', widthMm), minX, widthMm)
}

function widened(scene: SceneDesign, id: string, widthMm: number): SceneDesign {
  const cabinet = find(scene, id)
  return placed(resizeInRow(scene, { ...cabinet, design: designWithWidthMm(cabinet.design, widthMm) })).scene
}

describe('lining up the wall cabinets', () => {
  const units = backRow(-2000, 600, 800, 600)
  const kitchen = sceneOf([...units, wall('w2', -1400, 800), wall('w3', -600, 600)])

  it('gives the table of the plan', () => {
    const next = widened(kitchen, 'cab-2', 900)
    expect([spanX(next, 'cab-2'), spanX(next, 'cab-3')]).toEqual([[-1400, -500], [-500, 100]])
    expect([spanX(next, 'w2'), spanX(next, 'w3')]).toEqual([[-1400, -600], [-600, 0]])
    const lineUp = lineUpAfter(kitchen, next)!
    expect(lineUp.count).toBe(2)
    expect(lineUp.base).toBe(kitchen)
    const after = lineUp.scene!
    expect(isLegalScene(after)).toBe(true)
    expect([spanX(after, 'cab-2'), spanX(after, 'cab-3')]).toEqual([[-1400, -500], [-500, 100]])
    expect([spanX(after, 'w2'), spanX(after, 'w3')]).toEqual([[-1400, -500], [-500, 100]])
    expect(lineUpAfter(kitchen, after)).toBeNull()
  })

  it('counts from the first scene when the widening goes on', () => {
    const twice = widened(widened(kitchen, 'cab-2', 900), 'cab-2', 1000)
    expect(lineUpAfter(widened(kitchen, 'cab-2', 900), twice)).toBeNull()
    expect(spanX(lineUpAfter(kitchen, twice)!.scene!, 'w3')).toEqual([-400, 200])
    expect(lineUpAfter(kitchen, widened(twice, 'cab-2', 800))).toBeNull()
  })

  it('follows a wall cabinet that spans two units', () => {
    const scene = sceneOf([...backRow(-2000, 500, 500), wall('w', -2000, 1000)])
    const after = lineUpAfter(scene, widened(scene, 'cab-1', 600))!
    expect(spanX(after.scene!, 'w')).toEqual([-2000, -900])
  })

  it('leaves out what did not line up, what the user changed and what left the wall', () => {
    const loose = sceneOf([...units, wall('w2', -1390, 780)])
    expect(lineUpAfter(loose, widened(loose, 'cab-2', 900))).toBeNull()
    expect(lineUpAfter(kitchen, widened(kitchen, 'w2', 700))?.count).toBe(1)
    const moved = dragInRow(kitchen, 'cab-3', 1720, 200)!
    expect(lineUpAfter(kitchen, moved)).toBeNull()
  })

  it('offers all or nothing when something is in the way', () => {
    const blocked = sceneOf([...kitchen.cabinets, wall('other', 50, 600)])
    expect(lineUpAfter(blocked, widened(blocked, 'cab-2', 900))).toMatchObject({ count: 2, scene: null })
  })

  it('offers nothing when a width is outside the limits', () => {
    const scene = sceneOf([...backRow(-2000, 600, 600), wall('w', -2000, 1200)])
    expect(lineUpAfter(scene, widened(scene, 'cab-1', 700))).toMatchObject({ count: 1, scene: null })
    const bench = {
      id: 'p',
      design: compartmentPieceOf({ ...createStarterSpec('tv-bench'), widthMm: 600, mountingHeightMm: 1400 }),
      frontMaterialId: null, pieceId: null
    }
    const piece = sceneOf([...backRow(-2000, 600, 600), onBack(bench, -2000, 600)])
    expect(lineUpAfter(piece, widened(piece, 'cab-1', 400))).toMatchObject({ count: 1, scene: null })
    expect(spanX(lineUpAfter(piece, widened(piece, 'cab-1', 700))!.scene!, 'p')).toEqual([-2000, -1300])
  })

  it('keeps the corner beside another row of wall cabinets free', () => {
    const side = onSide(unit('s', 'wall-cabinet'), 'right', -1000, 600)
    const scene = sceneOf([...backRow(0, 600, 1000), wall('w', 600, 1000), side])
    const next = widened(scene, 'cab-1', 700)
    expect(spanX(next, 'cab-2')).toEqual([700, 1700])
    expect(lineUpAfter(scene, next)).toMatchObject({ count: 1, scene: null })
  })

  it('works on the other walls and after a smaller room', () => {
    const side = (kind: 'base-cabinet' | 'wall-cabinet', id: string, minZ: number, widthMm: number): PlacedCabinet =>
      onSide(unit(id, kind, widthMm), 'left', minZ, widthMm)
    const scene = sceneOf([
      side('base-cabinet', 'a', 0, 600),
      side('base-cabinet', 'b', 600, 600),
      side('wall-cabinet', 'wa', 0, 600),
      side('wall-cabinet', 'wb', 600, 600)
    ])
    const lineUp = lineUpAfter(scene, widened(scene, 'a', 700))!
    expect(lineUp.count).toBeGreaterThan(0)
    expect(isLegalScene(lineUp.scene!)).toBe(true)
    expect(lineUpAfter(kitchen, placed(resizeRoom(kitchen, { ...ROOM, widthMm: 5000 })).scene)).toBeNull()
  })
})
