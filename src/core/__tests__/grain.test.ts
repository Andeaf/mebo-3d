import { describe, expect, it } from 'vitest'
import { CABINET_KINDS, createDefaultDesign } from '@core/catalog/registry'
import { generateCabinet } from '@core/design'
import { panelGrainAxis, turnGrain, type Panel } from '@core/panel'

const OAK = 'melamine-oak-18'

const front: Panel = {
  id: 'front-1',
  role: 'front',
  materialId: OAK,
  lengthMm: 396,
  widthMm: 799.5,
  thicknessMm: 18,
  edgeBanding: { materialId: 'abs-edge', edges: ['length-1'] },
  box: { center: { x: 0, y: 0, z: 0 }, size: { x: 799.5, y: 396, z: 18 } }
}

describe('grain in the core', () => {
  it.each(CABINET_KINDS)('every panel of a %s is cut with its length along the grain', (kind) => {
    for (const panel of generateCabinet(createDefaultDesign(kind), OAK).panels) {
      expect(panel.box.size[panelGrainAxis(panel)], panel.id).toBeCloseTo(panel.lengthMm, 6)
    }
  })

  it.each(CABINET_KINDS)('every front of a %s stands upright', (kind) => {
    const fronts = generateCabinet(createDefaultDesign(kind), OAK).panels.filter(
      (panel) => panel.materialId === OAK
    )
    expect(fronts.map(panelGrainAxis)).toEqual(fronts.map(() => 'y'))
  })

  it('turning swaps length and width and keeps each edge where it is', () => {
    const turned = turnGrain(front, 'x')
    expect(panelGrainAxis(turned)).toBe('x')
    expect([turned.lengthMm, turned.widthMm]).toEqual([799.5, 396])
    expect(turned.edgeBanding?.edges).toEqual(['width-1'])
    expect(turned.box).toEqual(front.box)
    expect(turnGrain(turned, 'y')).toEqual(front)
  })
})
