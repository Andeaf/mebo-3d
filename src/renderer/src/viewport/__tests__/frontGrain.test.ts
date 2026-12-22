import { describe, expect, it } from 'vitest'
import type { CabinetBuild } from '@core/catalog/parts'
import { CABINET_KINDS, createDefaultDesign } from '@core/catalog/registry'
import { convertToLoosePanels } from '@core/compartment/convert'
import { resizePiece, setContent, setDoors } from '@core/compartment/edit'
import { generateCompartmentPiece } from '@core/compartment/generate'
import type { CompartmentPieceSpec } from '@core/compartment/spec'
import { createStarterSpec, PIECE_STARTERS } from '@core/compartment/starters'
import {
  addDrawer,
  addPresetPanel,
  createDefaultCustomPieceSpec,
  generateCustomPiece,
  type CustomPieceSpec
} from '@core/customPiece'
import { generateCabinet } from '@core/design'
import { FRONT_ROLES } from '@core/geometry/fronts'
import { GeneratedGeometry } from '@core/geometry/GeometrySource'
import { FRONT_GRAINS, type FrontGrain, type Panel } from '@core/panel'
import { cabinetParts, type Part } from '../cabinetParts'

const OAK = 'front-oak-18'
const AXIS = { vertical: 'y', horizontal: 'x' } as const

const isFront = (panel: Panel): boolean => FRONT_ROLES.includes(panel.role)

function drawnFronts(build: CabinetBuild): readonly (readonly [Panel, Part])[] {
  const { body, fronts } = cabinetParts(new GeneratedGeometry(build).describe(), null, false, 0)
  return build.panels.filter(isFront).map((panel) => {
    const drawn = [...body, ...fronts].find((part) => part.box === panel.box)
    if (drawn === undefined) {
      throw new Error(`${panel.id} is not drawn`)
    }
    return [panel, drawn]
  })
}

function expectGrain(build: CabinetBuild, grain: FrontGrain, least: number): void {
  const fronts = drawnFronts(build)
  expect(fronts.length).toBeGreaterThanOrEqual(least)
  const along = AXIS[grain]
  const across = along === 'x' ? 'y' : 'x'
  for (const [panel, drawn] of fronts) {
    expect(panel.materialId, panel.id).toBe(OAK)
    expect(drawn.grain, panel.id).toBe(along)
    expect(panel.lengthMm, panel.id).toBeCloseTo(drawn.box.size[along], 6)
    expect(panel.widthMm, panel.id).toBeCloseTo(drawn.box.size[across], 6)
  }
}

const wardrobe = createStarterSpec('wardrobe')
const innerDrawers = setContent(setDoors(createStarterSpec('empty'), ['c-1'], 2), ['c-1'], () => ({
  type: 'drawers',
  count: 3
}))
const pieces: readonly (readonly [string, CompartmentPieceSpec, number])[] = [
  ...PIECE_STARTERS.map(
    (starter) =>
      [`starter ${starter}`, createStarterSpec(starter), starter === 'wardrobe' || starter === 'tv-bench' ? 1 : 0] as const
  ),
  ['wardrobe of 2000', resizePiece(wardrobe, { widthMm: 2000 }), 6],
  ['cabinet with inner drawers', innerDrawers, 5]
]

function converted(spec: CompartmentPieceSpec): CustomPieceSpec {
  const result = convertToLoosePanels(spec, OAK)
  if (!result.ok) {
    throw new Error(result.problem.code)
  }
  return result.spec
}

describe('an oak front is drawn along the direction it is cut in', () => {
  it.each(CABINET_KINDS)('catalogue: %s', (kind) => {
    expectGrain(generateCabinet(createDefaultDesign(kind), OAK), 'vertical', 1)
  })

  describe.each(FRONT_GRAINS)('%s', (frontGrain) => {
    it.each(pieces)('%s, in compartments', (_name, spec, least) => {
      expectGrain(generateCompartmentPiece({ ...spec, frontGrain }, OAK), frontGrain, least)
    })

    it.each(pieces)('%s, as loose panels', (_name, spec, least) => {
      expectGrain(generateCustomPiece(converted({ ...spec, frontGrain })), frontGrain, least)
    })

    it('a loose front panel and a loose drawer', () => {
      const front = addPresetPanel(createDefaultCustomPieceSpec(''), 'front')?.spec
      const both = front === undefined ? undefined : addDrawer(front)?.spec
      if (both === undefined) {
        throw new Error('refused')
      }
      const isTurned = frontGrain === 'horizontal'
      const spec: CustomPieceSpec = {
        ...both,
        panels: both.panels.map((panel) => ({ ...panel, materialId: OAK, grain: isTurned ? 'width' : 'length' })),
        drawers: both.drawers.map((drawer) => ({ ...drawer, frontMaterialId: OAK, frontGrain }))
      }
      expectGrain(generateCustomPiece(spec), frontGrain, 2)
    })
  })
})
