import { describe, expect, it } from 'vitest'
import { convertToLoosePanels } from '@core/compartment/convert'
import {
  addPresetPanel,
  createDefaultCustomPieceSpec,
  editPanel,
  movePanel,
  panelExtent,
  removePanel,
  validateCustomPieceSpec,
  type CustomPanelSpec,
  type CustomPieceSpec
} from '@core/customPiece'
import { tvBench, wardrobe, FRONT } from './compartmentFixtures'
import { withPresets } from './drawerFixtures'

const carcass = withPresets(
  { ...createDefaultCustomPieceSpec('Kast'), widthMm: 1800, heightMm: 2400, depthMm: 600 },
  'side',
  'side',
  'top',
  'bottom',
  'back',
  'divider'
)
const divided = movePanel(carcass, 'panel-6', { x: 600, y: 18, z: 4 })

function shelfIn(spec: CustomPieceSpec, besideId: string | null = null): CustomPanelSpec {
  const change = addPresetPanel(spec, 'shelf', besideId)
  if (change === null) {
    throw new Error('refused')
  }
  expect(validateCustomPieceSpec(change.spec)).toEqual([])
  return change.spec.panels[change.spec.panels.length - 1]
}

const widthOf = (shelf: CustomPanelSpec): readonly [number, number] => {
  const { min, max } = panelExtent(shelf)
  return [min.x, max.x]
}

function clashes(spec: CustomPieceSpec, shelf: CustomPanelSpec): readonly string[] {
  const own = panelExtent(shelf)
  return spec.panels
    .filter((panel) => {
      const other = panelExtent(panel)
      return (['x', 'y', 'z'] as const).every(
        (axis) => Math.min(own.max[axis], other.max[axis]) - Math.max(own.min[axis], other.min[axis]) > 0.01
      )
    })
    .map((panel) => panel.id)
}

describe('the shelf preset fits one compartment', () => {
  it('takes the widest one when nothing is selected, never through the divider', () => {
    const shelf = shelfIn(divided)
    expect(widthOf(shelf)).toEqual([619, 1781])
    expect(shelf).toMatchObject({ widthMm: 574, originMm: { y: 1191, z: 6 } })
    expect(clashes(divided, shelf)).toEqual([])
  })

  it('takes the one of the selected shelf, in its tallest free gap', () => {
    const left = movePanel(
      { ...divided, panels: [...divided.panels, { ...shelfIn(divided), lengthMm: 580 }] },
      'panel-7',
      { x: 19, y: 500, z: 6 }
    )
    const shelf = shelfIn(left, 'panel-7')
    expect(widthOf(shelf)).toEqual([19, 599])
    expect(shelf.originMm.y).toBe((518 + 2382) / 2 - 9)
  })

  it('fans out in the same compartment on repeated clicks', () => {
    let spec = divided
    let selected: string | null = null
    for (let i = 0; i < 3; i += 1) {
      const change = addPresetPanel(spec, 'shelf', selected)
      if (change === null) {
        throw new Error('refused')
      }
      expect(clashes(spec, change.spec.panels[change.spec.panels.length - 1])).toEqual([])
      spec = change.spec
      selected = change.panelId
    }
    const shelves = spec.panels.slice(6)
    expect(shelves.map(widthOf)).toEqual([[619, 1781], [619, 1781], [619, 1781]])
    expect(new Set(shelves.map((shelf) => shelf.originMm.y)).size).toBe(3)
  })

  it('goes to the widest one when a side, a divider or the back is selected', () => {
    for (const id of ['panel-1', 'panel-6', 'panel-5']) {
      expect(widthOf(shelfIn(divided, id)), id).toEqual([619, 1781])
    }
    expect(widthOf(shelfIn(divided, 'panel-99'))).toEqual([619, 1781])
  })

  it('stays under a fixed shelf that ends the divider', () => {
    const half = editPanel(divided, 'panel-6', { lengthMm: 1000 })
    const roof: CustomPanelSpec = {
      ...half.panels[2],
      id: 'panel-7',
      role: 'fixed-shelf',
      originMm: { x: 18, y: 1018, z: 0 }
    }
    const spec = { ...half, panels: [...half.panels, roof] }
    expect(widthOf(shelfIn(spec))).toEqual([19, 1781])
    const below = movePanel(
      { ...spec, panels: [...spec.panels, { ...shelfIn(spec), id: 'panel-8', lengthMm: 500 }] },
      'panel-8',
      { x: 19, y: 300, z: 6 }
    )
    const shelf = shelfIn(below, 'panel-8')
    expect(widthOf(shelf)).toEqual([19, 599])
    expect(clashes(below, shelf)).toEqual([])
    expect(shelf.originMm.y).toBe((318 + 1018) / 2 - 9)
  })

  it('does not squeeze under the dividers of a piece without a bottom', () => {
    const open = removePanel(divided, 'panel-4')
    expect(widthOf(shelfIn(open))).toEqual([619, 1781])
  })

  it('takes the next compartment when the widest is full', () => {
    const block: CustomPanelSpec = {
      ...divided.panels[5],
      id: 'panel-7',
      orientation: 'xz',
      role: 'shelf',
      thicknessMm: 60,
      lengthMm: 1160,
      widthMm: 500
    }
    const full = {
      ...divided,
      heightMm: 100,
      panels: [
        ...divided.panels.flatMap((panel) =>
          panel.orientation === 'yz' ? [{ ...panel, lengthMm: 100, originMm: { ...panel.originMm, y: 0 } }] : []
        ),
        { ...block, originMm: { x: 620, y: 17, z: 10 } },
        { ...block, id: 'panel-8', thicknessMm: 18, originMm: { x: 620, y: 80, z: 10 } }
      ]
    }
    expect(widthOf(shelfIn(full))).toEqual([19, 599])
  })

  it('fits the compartment of a drawer, a door or a shelf of a converted piece', () => {
    const bench = convertToLoosePanels(tvBench(), FRONT)
    const closet = convertToLoosePanels(wardrobe(2000), FRONT)
    if (!bench.ok || !closet.ok) {
      throw new Error('refused')
    }
    expect(widthOf(shelfIn(bench.spec, 'drawer-2'))).toEqual([813, 1587])
    const loose = closet.spec
    const door = loose.panels.filter((panel) => panel.role === 'door')[2]
    const middle = shelfIn(loose, door.id)
    expect(middle.lengthMm).toBe(640.6)
    expect(middle.originMm.x).toBeCloseTo(679.667, 2)
    expect(clashes(loose, middle)).toEqual([])
    const third = shelfIn(loose, 'drawer-4')
    expect(third.originMm.x).toBeCloseTo(1340.333, 2)
    expect(third.originMm.y).toBe(Math.round((570 + 180 + 2382) / 2 - 9))
  })

  it('spans the piece while there is no upright', () => {
    const bare = removePanel(removePanel(removePanel(divided, 'panel-1'), 'panel-2'), 'panel-6')
    expect(widthOf(shelfIn(bare))).toEqual([1, 1799])
  })
})
