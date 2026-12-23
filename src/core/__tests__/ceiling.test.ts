import { describe, expect, it } from 'vitest'
import { cabinetsAboveCeiling } from '@core/ceiling'
import { compartmentPieceOf } from '@core/design'
import type { SceneDesign } from '@core/scene'
import { tvBench, wardrobe } from './compartmentFixtures'
import { sceneInARow } from './cutListFixtures'

const high = (wallHeightMm: number, plinthMm = 0, onPlinth = false): readonly (readonly [string, number])[] => {
  const scene = sceneInARow(
    [compartmentPieceOf({ ...wardrobe(), onPlinth }), compartmentPieceOf({ ...tvBench(), mountingHeightMm: 300 })],
    { room: { widthMm: 9000, lengthMm: 5000, wallHeightMm } }
  )
  const standing: SceneDesign = { ...scene, plinth: { ...scene.plinth, heightMm: plinthMm } }
  return cabinetsAboveCeiling(standing).map(({ placed, topMm }) => [placed.id, topMm])
}

describe('cabinets above the ceiling', () => {
  it('names a piece that is higher than the room, not one that just fits', () => {
    expect(high(2400)).toEqual([])
    expect(high(2399)).toEqual([['cab-1', 2400]])
  })

  it('counts the plinth under a piece that stands on it', () => {
    expect(high(2450, 100)).toEqual([])
    expect(high(2450, 100, true)).toEqual([['cab-1', 2500]])
  })
})
