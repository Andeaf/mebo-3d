import { describe, expect, it } from 'vitest'
import { designWithMountingHeightMm } from '@core/design'
import {
  addPresetPanel,
  clampCustomPieceSpec,
  createDefaultCustomPieceSpec,
  editDrawer,
  editPanel,
  moveDrawer,
  movePanel,
  nudgeDrawer,
  nudgePanel,
  resizeEnvelope,
  withMountingHeight,
  type CustomPanelSpec,
  type CustomPieceSpec
} from '@core/customPiece'
import { snapElementMove } from '@core/elementSnap'
import { drawer } from './drawerFixtures'

const door: CustomPanelSpec = {
  id: 'panel-1',
  role: 'door',
  materialId: 'melamine-white-18',
  lengthMm: 396.4,
  widthMm: 599.5,
  thicknessMm: 18,
  edgeBanding: null,
  grain: 'length',
  hinge: null,
  hardware: [],
  orientation: 'xy',
  originMm: { x: 604.5, y: 2.3, z: 400 }
}
const other: CustomPanelSpec = { ...door, id: 'panel-2', originMm: { x: 1.5, y: 2.3, z: 400 } }
const loose = drawer({ originMm: { x: 100.5, y: 50.5 }, widthMm: 599.5, heightMm: 149.7 })
const spec: CustomPieceSpec = {
  ...createDefaultCustomPieceSpec(''),
  widthMm: 1205.5,
  mountingHeightMm: 300.5,
  panels: [door, other],
  drawers: [loose, { ...loose, id: 'drawer-2' }]
}

const doorOf = (next: CustomPieceSpec): CustomPanelSpec => next.panels[0]

describe('whole millimetres are set where the value is set', () => {
  it.each([
    ['lengthMm', 397],
    ['widthMm', 500],
    ['thicknessMm', 19]
  ] as const)('the panel field %s rounds what is typed, and only that', (field, whole) => {
    const next = editPanel(spec, 'panel-1', { [field]: whole + 0.4 })
    expect(next).toEqual({ ...spec, panels: [{ ...door, [field]: whole }, other] })
  })

  it.each(['x', 'y', 'z'] as const)('the panel position %s rounds alone', (axis) => {
    const next = editPanel(spec, 'panel-1', { originMm: { ...door.originMm, [axis]: 20.4 } })
    expect(doorOf(next).originMm).toEqual({ ...door.originMm, [axis]: 20 })
    expect(next.panels[1]).toBe(other)
  })

  it('a pick rounds nothing', () => {
    expect(editPanel(spec, 'panel-1', { role: 'front' })).toEqual({
      ...spec,
      panels: [{ ...door, role: 'front' }, other]
    })
    expect(editDrawer(spec, 'drawer-1', { boxMaterialId: 'mdf-18' }).drawers[0]).toEqual({
      ...loose,
      boxMaterialId: 'mdf-18'
    })
  })

  it('the drawer fields round what is typed', () => {
    expect(editDrawer(spec, 'drawer-1', { widthMm: 500.6 }).drawers[0]).toEqual({ ...loose, widthMm: 501 })
    expect(editDrawer(spec, 'drawer-1', { heightMm: 200.4 }).drawers[0]).toEqual({ ...loose, heightMm: 200 })
    expect(editDrawer(spec, 'drawer-1', { originMm: { x: 10.4, y: 50.5 } }).drawers[0].originMm).toEqual({
      x: 10,
      y: 50.5
    })
    expect(editDrawer(spec, 'drawer-1', { originMm: { x: 100.5, y: 10.4 } }).drawers[0].originMm).toEqual({
      x: 100.5,
      y: 10
    })
    expect(editDrawer(spec, 'drawer-1', { widthMm: 500 }).drawers[1]).toBe(spec.drawers[1])
  })

  it('the hanging height rounds, typed or with the arrow', () => {
    expect(withMountingHeight(spec, 450.6).mountingHeightMm).toBe(451)
    expect(withMountingHeight(spec, 300.5)).toEqual(spec)
    expect(designWithMountingHeightMm({ kind: 'custom-piece', spec }, 450.6)).toEqual({
      kind: 'custom-piece',
      spec: { ...spec, mountingHeightMm: 451 }
    })
  })

  it('a resize rounds the size that is typed and lets the parts follow by the same amount', () => {
    const next = resizeEnvelope(spec, { widthMm: 1305.6 })
    expect(next.widthMm).toBe(1306)
    expect(doorOf(next).widthMm).toBe(700)
    expect(next.panels[1]).toEqual(other)
    expect(next.heightMm).toBe(600)
    expect(resizeEnvelope(spec, { heightMm: 700.4 })).toMatchObject({ widthMm: 1205.5, heightMm: 700 })
    expect(resizeEnvelope(spec, { depthMm: 500.4 })).toMatchObject({ widthMm: 1205.5, depthMm: 500 })
  })

  it('a move and an arrow key round the axis they move along', () => {
    expect(doorOf(movePanel(spec, 'panel-1', { ...door.originMm, x: 10.4 })).originMm).toEqual({
      ...door.originMm,
      x: 10
    })
    expect(doorOf(nudgePanel(spec, 'panel-1', { y: 1 })).originMm).toEqual({ ...door.originMm, y: 3 })
    expect(moveDrawer(spec, 'drawer-1', { x: 100.5, y: 20.6 }).drawers[0].originMm).toEqual({ x: 100.5, y: 21 })
    expect(nudgeDrawer(spec, 'drawer-1', { x: 10 }).drawers[0].originMm).toEqual({ x: 111, y: 50.5 })
  })

  it.each(['snap', 'free'] as const)('a drag along one axis (%s) leaves the fraction on the others', (mode) => {
    const attempted = { ...door.originMm, y: 104.4 }
    expect(snapElementMove(spec, 'panel-1', attempted, mode).originMm).toEqual({
      ...door.originMm,
      y: mode === 'free' ? 104 : 100
    })
  })

  it('the clamp keeps a legal piece as it is, and pulls in only what lies outside', () => {
    expect(clampCustomPieceSpec(spec)).toEqual(spec)
    const outside = { ...spec, panels: [{ ...door, originMm: { ...door.originMm, x: 700.3 } }, other] }
    expect(clampCustomPieceSpec(outside)).toEqual({
      ...outside,
      panels: [{ ...door, originMm: { ...door.originMm, x: 606 } }, other]
    })
  })

  it('a preset in an ordinary piece still stands on whole millimetres', () => {
    const odd: CustomPieceSpec = { ...createDefaultCustomPieceSpec(''), widthMm: 1201, heightMm: 601 }
    for (const preset of ['shelf', 'divider'] as const) {
      const added = addPresetPanel(odd, preset)?.spec.panels[0]
      expect(Object.values(added?.originMm ?? { x: 0.5 }).every(Number.isInteger), preset).toBe(true)
    }
  })
})
