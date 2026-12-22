import { describe, expect, it } from 'vitest'
import { computePlinths } from '@core/plinthLayout'
import { computeWorktops } from '@core/worktopLayout'
import { add, backRow, placed, sceneOf, spanZ, unit } from './placementFixtures'

describe('an L made by the placement rules', () => {
  const back = sceneOf(backRow(-2000, 600, 600, 600, 600, 600, 390), undefined, 100)
  const corner = placed(add(back, unit('cab-7'), { wallId: 'right' }))
  const scene = placed(add(corner.scene, unit('cab-8'), { besideId: 'cab-7' })).scene

  it('starts the side row 50 mm in front of the back row', () => {
    expect(corner.wallId).toBe('right')
    expect(spanZ(scene, 'cab-7')).toEqual([-890, -290])
    expect(spanZ(scene, 'cab-8')).toEqual([-290, 310])
  })

  it('covers the dead corner with the back worktop', () => {
    const slabs = computeWorktops(scene, 38)
    expect(slabs).toHaveLength(2)
    expect(slabs[0].rect).toMatchObject({ minX: -2000, maxX: 2000 })
    expect(slabs[1].rect).toMatchObject({ minZ: -910, maxZ: 310 })
  })

  it('lets the plinths meet in the corner', () => {
    const along = computePlinths(scene).filter((strip) => strip.memberIds.length > 1)
    expect(along).toHaveLength(2)
    expect(along[0].rect.maxX).toBe(2000)
    expect(along[1].rect.minZ).toBe(along[0].rect.maxZ)
  })
})
