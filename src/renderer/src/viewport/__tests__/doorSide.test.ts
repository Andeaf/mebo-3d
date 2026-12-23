import { describe, expect, it } from 'vitest'
import { createDefaultDesign, type CabinetKind } from '@core/catalog/registry'
import { setHinge } from '@core/compartment/edit'
import { createStarterSpec } from '@core/compartment/starters'
import {
  compartmentPieceOf,
  designDoorHinge,
  designWithDoorHinge,
  generateCabinet,
  type CabinetDesign
} from '@core/design'
import { describeFronts } from '@core/geometry/fronts'
import { GeneratedGeometry } from '@core/geometry/GeometrySource'
import type { HingeSide } from '@core/panel'
import { cabinetParts } from '../cabinetParts'
import { movedPoint } from '../partGeometry'

const KINDS: readonly CabinetKind[] = [
  'base-cabinet',
  'wall-cabinet',
  'tall-cabinet',
  'drawer-door-cabinet',
  'sink-cabinet',
  'fridge-column'
]
const FRONT = 'front-blue-18'
const outwards: Readonly<Record<HingeSide, -1 | 1>> = { left: -1, right: 1 }

function singleDoor(kind: CabinetKind): CabinetDesign {
  const design = createDefaultDesign(kind)
  return 'doorCount' in design.params
    ? ({ ...design, params: { ...design.params, widthMm: 500, doorCount: 1 } } as CabinetDesign)
    : design
}

function expectOpensTo(side: HingeSide, design: CabinetDesign): void {
  const build = generateCabinet(design, FRONT)
  const geometry = new GeneratedGeometry(build).describe()
  const open = cabinetParts(geometry, null, true, 0).fronts
  const doors = build.panels.filter((panel) => panel.role === 'door')
  expect(doors.length).toBeGreaterThan(0)
  for (const door of doors) {
    const { center, size } = door.box
    const handle = describeFronts(build).find((front) => front.panelId === door.id)?.handle
    expect(Math.sign((handle?.center.x ?? center.x) - center.x)).toBe(-outwards[side])
    const leaf = open.find((part) => part.box.center.x === center.x && part.box.center.y === center.y && part.outlined)
    const freeEdge = { ...center, x: center.x - (outwards[side] * size.x) / 2 }
    const opened = movedPoint(freeEdge, leaf?.motion ?? null)
    expect(Math.sign(opened.x - center.x)).toBe(outwards[side])
    expect(opened.z - center.z).toBeGreaterThan(size.x * 0.9)
  }
}

describe('the side a door opens to', () => {
  it.each(KINDS)('puts the handle opposite and the open leaf on that side: %s', (kind) => {
    const design = singleDoor(kind)
    expect(designDoorHinge(design)).toBe('left')
    expectOpensTo('left', design)
    expectOpensTo('right', designWithDoorHinge(design, 'right'))
  })

  it.each(['left', 'right'] as const)('keeps an open door within the width of the cabinet: %s', (side) => {
    const build = generateCabinet(designWithDoorHinge(singleDoor('base-cabinet'), side), FRONT)
    const geometry = new GeneratedGeometry(build).describe()
    const door = build.panels.find((panel) => panel.role === 'door')
    const leaf = cabinetParts(geometry, null, true, 0).fronts.find(
      (part) => part.outlined && part.box.center.x === door?.box.center.x
    )
    const { center, size } = leaf!.box
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        const corner = { ...center, x: center.x + (x * size.x) / 2, z: center.z + (z * size.z) / 2 }
        const opened = movedPoint(corner, leaf!.motion)
        expect(opened.x).toBeGreaterThanOrEqual(0)
        expect(opened.x).toBeLessThanOrEqual(500)
        expect(opened.z).toBeGreaterThanOrEqual(center.z - size.z / 2 - 0.001)
      }
    }
  })

  it('does the same for a compartment', () => {
    const spec = createStarterSpec('wardrobe')
    const ids = 'parts' in spec.root ? spec.root.parts.map((part) => part.content.id) : []
    expect(ids).toHaveLength(3)
    expectOpensTo('left', compartmentPieceOf(setHinge(spec, ids, 'left')))
    expectOpensTo('right', compartmentPieceOf(setHinge(spec, ids, 'right')))
  })
})
