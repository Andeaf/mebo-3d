import { describe, expect, it } from 'vitest'
import { createEmptyQuote } from '@core/customerQuote/types'
import type { CabinetBuild } from '@core/catalog/parts'
import { convertToLoosePanels } from '@core/compartment/convert'
import { divide, setContent, setDoors } from '@core/compartment/edit'
import { generateCompartmentPiece } from '@core/compartment/generate'
import type { CompartmentPieceSpec } from '@core/compartment/spec'
import { createStarterSpec, PIECE_STARTERS } from '@core/compartment/starters'
import { buildCuttingList } from '@core/cuttingList'
import {
  clampCustomPieceSpec,
  generateCustomPiece,
  movePanel,
  nudgePanel,
  validateCustomPieceSpec,
  type CustomPieceSpec
} from '@core/customPiece'
import { commitPieceEdit, interiorFitPending } from '@core/customPieceFit'
import { snapElementMove } from '@core/elementSnap'
import { describeFronts } from '@core/geometry/fronts'
import { panelGrainAxis, type Panel } from '@core/panel'
import { parseProject, serializeProject } from '@core/project'
import { createEmptyScene } from '@core/scene'
import { rowOf, totalOf, tvBench, wardrobe } from './compartmentFixtures'

const OAK = 'front-oak-18'

function loose(spec: CompartmentPieceSpec): CustomPieceSpec {
  const converted = convertToLoosePanels(spec, OAK)
  if (!converted.ok) {
    throw new Error(converted.problem.code)
  }
  return converted.spec
}

const isDrawerPart = (panel: Panel): boolean => panel.role.startsWith('drawer-')

function inLooseOrder(build: CabinetBuild): readonly Panel[] {
  return [...build.panels.filter((panel) => !isDrawerPart(panel)), ...build.panels.filter(isDrawerPart)]
}

const pieces: readonly (readonly [string, CompartmentPieceSpec])[] = [
  ['the TV bench', tvBench()],
  ['the TV bench with upright grain', tvBench('vertical')],
  ['the wardrobe', wardrobe()],
  ['a wardrobe of 2000', wardrobe(2000)],
  ['a wardrobe of 1801 with horizontal grain', { ...wardrobe(1801), frontGrain: 'horizontal' }],
  ['a wardrobe without doors', setDoors(wardrobe(2000), ['c-2', 'c-3', 'c-4'], 0)],
  ['rows of drawers', drawerRows()],
  ...PIECE_STARTERS.map((starter) => [`the starter ${starter}`, createStarterSpec(starter)] as const)
]

function drawerRows(): CompartmentPieceSpec {
  const { spec, selectedIds } = divide({ ...createStarterSpec('empty'), widthMm: 1001 }, ['c-1'], 3, 'rows')
  return setContent(spec, selectedIds, () => ({ type: 'drawers', count: 2 }))
}

describe.each(pieces)('%s as loose panels', (_name, spec) => {
  const before = generateCompartmentPiece(spec, OAK)
  const converted = loose(spec)
  const after = generateCustomPiece(converted)

  it('has the same panels with the same sizes, bands, materials and grain, in the same place', () => {
    const expected = inLooseOrder(before)
    expect(after.panels.map(rowOf)).toEqual(expected.map(rowOf))
    expect(after.panels.map((panel) => panel.materialId)).toEqual(expected.map((panel) => panel.materialId))
    expect(after.panels.map(panelGrainAxis)).toEqual(expected.map(panelGrainAxis))
    after.panels.forEach((panel, index) => {
      for (const axis of ['x', 'y', 'z'] as const) {
        expect(panel.box.center[axis], `${panel.id} ${axis}`).toBeCloseTo(expected[index].box.center[axis], 6)
        expect(panel.box.size[axis], `${panel.id} ${axis}`).toBe(expected[index].box.size[axis])
      }
    })
    expect(after.boundingSizeMm.z).toBeCloseTo(before.boundingSizeMm.z, 9)
  })

  it('has the same hardware and the same price', () => {
    expect(buildCuttingList(after).hardware).toEqual(buildCuttingList(before).hardware)
    expect(totalOf(after)).toBeCloseTo(totalOf(before), 9)
  })

  it('has the same handles, and no handle on an inner drawer', () => {
    const handles = (build: CabinetBuild): number =>
      describeFronts(build).filter((front) => front.handle !== null).length
    expect(handles(after)).toBe(handles(before))
    expect(after.panels.filter((panel) => panel.noHandle === true)).toHaveLength(
      before.panels.filter((panel) => panel.noHandle === true).length
    )
  })

  it('is a valid piece at rest: the clamp, the fit and the file leave it alone', () => {
    expect(validateCustomPieceSpec(converted)).toEqual([])
    expect(clampCustomPieceSpec(converted)).toEqual(converted)
    expect(interiorFitPending(converted)).toBe(false)
    const scene = {
      ...createEmptyScene(),
      cabinets: [
        {
          id: 'cab-1',
          design: { kind: 'custom-piece' as const, spec: converted },
          positionX: 0,
          positionZ: 0,
          rotationDeg: 0 as const,
          frontMaterialId: null,
          pieceId: 'piece-1'
        }
      ]
    }
    const text = serializeProject(scene, createEmptyQuote(), {
      projectName: 'x',
      createdAt: '2026-12-22T08:00:00.000Z',
      modifiedAt: '2026-12-22T08:00:00.000Z',
      appVersion: '0'
    })
    expect(parseProject(text).scene).toEqual(scene)
  })
})

describe('after the conversion', () => {
  it.each([1800, 2000])('moving one shelf of a wardrobe of %d changes nothing else', (widthMm) => {
    const converted = loose(wardrobe(widthMm))
    const shelf = converted.panels.find((panel) => panel.role === 'shelf')
    if (shelf === undefined) {
      throw new Error('no shelf')
    }
    const { originMm } = snapElementMove(
      converted,
      shelf.id,
      { ...shelf.originMm, y: shelf.originMm.y + 131 },
      'snap'
    )
    for (const moved of [
      movePanel(converted, shelf.id, originMm),
      nudgePanel(converted, shelf.id, { y: 1 })
    ]) {
      const next = clampCustomPieceSpec(commitPieceEdit(converted, moved))
      const place = next.panels.find((panel) => panel.id === shelf.id)?.originMm
      expect(place?.y).not.toBe(shelf.originMm.y)
      expect(Number.isInteger(place?.y)).toBe(true)
      expect({
        ...next,
        panels: next.panels.map((panel) =>
          panel.id === shelf.id ? { ...panel, originMm: shelf.originMm } : panel
        )
      }).toEqual(converted)
    }
  })

  it('writes the front material into the panels', () => {
    const converted = loose(wardrobe())
    expect(converted.panels.filter((panel) => panel.role === 'door').map((panel) => panel.materialId)).toEqual([
      OAK,
      OAK,
      OAK
    ])
    expect(converted.drawers.map((drawer) => [drawer.frontMaterialId, drawer.insetMm, drawer.roundSizes])).toEqual(
      Array.from({ length: 4 }, () => [OAK, 20, true])
    )
  })

  it('refuses more than the loose panel editor holds', () => {
    const ids = ['c-2', 'c-3', 'c-4']
    const drawers = setContent(setDoors(wardrobe(), ids, 0), ids, () => ({ type: 'drawers', count: 5 }))
    expect(convertToLoosePanels(drawers, OAK)).toEqual({
      ok: false,
      problem: { code: 'drawers', max: 12, has: 15 }
    })
    const shelves = divide(createStarterSpec('empty'), ['c-1'], 5, 'columns')
    expect(
      convertToLoosePanels(setContent(shelves.spec, shelves.selectedIds, () => ({ type: 'shelves', count: 12 })), OAK)
    ).toEqual({ ok: false, problem: { code: 'panels', max: 60, has: 69 } })
  })
})
