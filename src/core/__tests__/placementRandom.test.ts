import { describe, expect, it } from 'vitest'
import { CABINET_KINDS } from '@core/catalog/registry'
import { clampDesign, designFootprintSize, designWidthLimits, designWithWidthMm } from '@core/design'
import { placedCabinetRect } from '@core/footprint'
import {
  acceptOffer,
  dragInRow,
  placeNew,
  resizeInRow,
  resizeRoom,
  setDistanceFromWall,
  type PlacementResult
} from '@core/placement'
import type { PlacedCabinet, SceneDesign } from '@core/scene'
import { backRow, find, isLegalScene, onBack, onSide, refusal, sceneOf, unit, ROOM } from './placementFixtures'

function random(seed: number): (max: number) => number {
  let value = seed
  return (max) => {
    value = (Math.imul(value, 1103515245) + 12345) >>> 0
    return Math.floor((value / 2 ** 32) * max)
  }
}

describe('random steps', () => {
  it.each([1, 2, 3, 4, 5, 6])('never overlap, never leave the room, and never touch the input (seed %i)', (seed) => {
    const pick = random(seed)
    let scene = sceneOf([], { ...ROOM, widthMm: 3000 + pick(5) * 500 }, seed % 2 === 0 ? 100 : 0)
    let accepted = 0
    let refused = 0
    for (let step = 1; step <= 300; step += 1) {
      const cabinets = scene.cabinets
      const some = cabinets[pick(Math.max(1, cabinets.length))]
      const before = JSON.stringify(scene)
      const action = some === undefined ? 0 : pick(8)
      let result: PlacementResult | null = null
      let next: SceneDesign | null = null
      if (action <= 1 && cabinets.length < 22) {
        const added = unit(`cab-${step}`, CABINET_KINDS[pick(CABINET_KINDS.length)])
        const target = {
          besideId: some === undefined || pick(2) === 0 ? null : some.id,
          wallId: pick(3) === 0 ? (['back', 'right', 'front', 'left'] as const)[pick(4)] : null,
          matchBelow: pick(3) > 0
        }
        result = placeNew(scene, added, target)
        if (result.offer !== null) {
          const design = clampDesign(designWithWidthMm(added.design, result.offer.widthMm))
          const taken = acceptOffer(scene, { ...added, design }, result.offer)
          expect(taken.ok && isLegalScene(taken.scene)).toBe(true)
        }
      } else if (action <= 3 && some !== undefined) {
        const limits = designWidthLimits(some.design)
        const widthMm = limits === null ? 600 : limits.min + pick(limits.max - limits.min + 1)
        result = resizeInRow(scene, { ...some, design: clampDesign(designWithWidthMm(some.design, widthMm)) })
      } else if (action <= 5 && some !== undefined) {
        next = dragInRow(scene, some.id, pick(5000) - 2500, pick(4000) - 2000)
      } else if (action === 6 && some !== undefined) {
        result = setDistanceFromWall(scene, some.id, pick(2) === 0 ? 'left' : 'right', pick(3000))
      } else if (some !== undefined) {
        if (pick(4) === 0) {
          result = resizeRoom(scene, { ...ROOM, widthMm: 2500 + pick(2500), lengthMm: 2500 + pick(1500) })
        } else {
          next = { ...scene, cabinets: cabinets.filter((cabinet) => cabinet.id !== some.id) }
        }
      }
      expect(JSON.stringify(scene)).toBe(before)
      const after = result === null ? next : result.ok ? result.scene : null
      if (after === null) {
        refused += 1
        continue
      }
      accepted += 1
      if (!isLegalScene(after)) {
        throw new Error(`step ${step} (action ${action}) broke the scene: ${before}`)
      }
      expect(new Set(after.cabinets.map((cabinet) => cabinet.id)).size).toBe(after.cabinets.length)
      scene = after
    }
    expect(accepted).toBeGreaterThan(100)
    expect(refused).toBeGreaterThan(5)
  })
})

function onLongerWall(scene: SceneDesign, extraMm: number, atLeft: boolean): SceneDesign {
  const shift = atLeft ? extraMm / 2 : -extraMm / 2
  return {
    ...scene,
    room: { ...scene.room, widthMm: scene.room.widthMm + extraMm },
    cabinets: scene.cabinets.map((cabinet) => ({ ...cabinet, positionX: cabinet.positionX + shift }))
  }
}

describe('the missing mm of random rows', () => {
  it('widening fits on a wall longer by exactly that many mm at one end, and not by one less', () => {
    const pick = random(11)
    let checked = 0
    for (let round = 0; round < 400; round += 1) {
      let x = -2000
      const cabinets: PlacedCabinet[] = []
      while (x < 1700) {
        const widthMm = 300 + pick(700)
        x += pick(3) === 0 ? pick(120) : 0
        if (x + widthMm > 2000) {
          break
        }
        cabinets.push(onBack(unit(`cab-${cabinets.length}`, 'base-cabinet', widthMm), x, widthMm))
        x += widthMm
      }
      const scene = sceneOf(cabinets)
      const target = cabinets[pick(cabinets.length)]
      const widened = (row: SceneDesign): PlacementResult => {
        const cabinet = find(row, target.id)
        const widthMm = Math.min(1200, designFootprintSize(target.design).widthMm + 1 + (round % 500))
        return resizeInRow(row, { ...cabinet, design: designWithWidthMm(cabinet.design, widthMm) })
      }
      const result = widened(scene)
      if (result.ok) {
        continue
      }
      const missing = refusal(result).missingMm!
      const fits = (mm: number): boolean =>
        [true, false].some((atLeft) => widened(onLongerWall(scene, mm, atLeft)).ok)
      expect(fits(missing)).toBe(true)
      expect(fits(missing - 1)).toBe(false)
      checked += 1
    }
    expect(checked).toBeGreaterThan(50)
  })

  it('a new cabinet fits when a neighbour gives exactly that many mm, and not with one less', () => {
    const pick = random(23)
    let checked = 0
    const sides = (['left', 'right'] as const).flatMap((side) => [
      onSide(unit(`${side}-1`, 'base-cabinet', 1200), side, -40, 1200),
      onSide(unit(`${side}-2`, 'base-cabinet', 340), side, 1160, 340)
    ])
    for (let round = 0; round < 200; round += 1) {
      const gap = pick(500)
      const widths = [1000 + pick(200), 1000 + pick(200)]
      const last = 4000 - gap - widths[0] - widths[1]
      const row = backRow(-2000, widths[0], widths[1])
      const scene = sceneOf([...row, onBack(unit('last', 'base-cabinet', last), 2000 - last, last), ...sides])
      const added = unit('n', 'base-cabinet', 900 + pick(100))
      const add = (current: SceneDesign): PlacementResult =>
        placeNew(current, added, { besideId: null, wallId: null, matchBelow: true })
      const refusedAdd = refusal(add(scene))
      expect(refusedAdd.reason).toBe('space')
      const missing = refusedAdd.missingMm!
      const giving = (mm: number): SceneDesign => {
        const kept = widths[1] - mm
        return {
          ...scene,
          cabinets: scene.cabinets.map((cabinet) =>
            cabinet.id === 'cab-2'
              ? onBack(unit('cab-2', 'base-cabinet', kept), -2000 + widths[0], kept)
              : cabinet
          )
        }
      }
      expect(add(giving(missing)).ok).toBe(true)
      expect(add(giving(missing - 1)).ok).toBe(false)
      checked += 1
    }
    expect(checked).toBe(200)
  })
})

describe('speed', () => {
  it('drags in a scene of 30 cabinets', () => {
    const room = { widthMm: 9000, lengthMm: 6000, wallHeightMm: 2600 }
    const back = Array.from({ length: 12 }, (_, index) => onBack(unit(`b${index}`), -4500 + 600 * index, 600, room))
    const upper = Array.from({ length: 10 }, (_, index) => onBack(unit(`w${index}`, 'wall-cabinet'), -4500 + 600 * index, 600, room))
    const side = Array.from({ length: 8 }, (_, index) => onSide(unit(`s${index}`), 'right', -2390 + 600 * index, 600, room))
    const scene = sceneOf([...back, ...upper, ...side], room)
    expect(isLegalScene(scene)).toBe(true)
    const frames = 400
    const started = performance.now()
    for (let frame = 0; frame < frames; frame += 1) {
      const next = dragInRow(scene, 'b0', -4200 + frame * 20, -2720)
      expect(next).not.toBeNull()
    }
    const perFrame = (performance.now() - started) / frames
    expect(perFrame).toBeLessThan(10)
    expect(placedCabinetRect(find(dragInRow(scene, 'b0', 3000, -2720)!, 'b1')).minX).toBe(-4500)
  })
})
