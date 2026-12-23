import { describe, expect, it } from 'vitest'
import { createEmptyQuote } from '@core/customerQuote/types'
import { convertToLoosePanels } from '@core/compartment/convert'
import { setHinge } from '@core/compartment/edit'
import type { CompartmentPieceSpec } from '@core/compartment/spec'
import { buildCutList, type CabinetRef, type CutList } from '@core/cutList/cutList'
import { clampCustomPieceSpec, resizeEnvelope, validateCustomPieceSpec, type CustomPieceSpec } from '@core/customPiece'
import {
  compartmentPieceOf,
  designStandsOnPlinth,
  designWorktopEligible,
  generateCabinet,
  type CabinetDesign
} from '@core/design'
import { placedVerticalInterval } from '@core/footprint'
import { describeFronts } from '@core/geometry/fronts'
import { computePlinths } from '@core/plinthLayout'
import { parseProject, serializeProject } from '@core/project'
import type { SceneDesign } from '@core/scene'
import { quoteForScene } from '@core/scenePricing'
import { computeWorktops } from '@core/worktopLayout'
import { createDefaultDesign } from '@core/catalog/registry'
import { sceneInARow, SHIPPED } from './cutListFixtures'
import { tvBench, wardrobe } from './compartmentFixtures'

const OAK = 'front-oak-18'

function loose(spec: CompartmentPieceSpec): CustomPieceSpec {
  const converted = convertToLoosePanels(spec, OAK)
  if (!converted.ok) {
    throw new Error(converted.problem.code)
  }
  return converted.spec
}

const sceneOf = (design: CabinetDesign): SceneDesign =>
  sceneInARow([createDefaultDesign('base-cabinet'), design, createDefaultDesign('drawer-cabinet')], {
    room: { widthMm: 9000, lengthMm: 5000, wallHeightMm: 2600 }
  })

const pieces: readonly (readonly [string, CompartmentPieceSpec])[] = [
  ['the TV bench', { ...tvBench(), mountingHeightMm: 300 }],
  ['the wardrobe', wardrobe()],
  ['a wardrobe of 2000', wardrobe(2000)],
  ['a wardrobe on the plinth', { ...wardrobe(), onPlinth: true }],
  ['a wardrobe of 2000 on the plinth, horizontal grain', { ...wardrobe(2000), onPlinth: true, frontGrain: 'horizontal' }],
  ['a wardrobe with all doors hinged right', setHinge(wardrobe(), ['c-2', 'c-3', 'c-4'], 'right')]
]

function comparable(list: CutList): CutList {
  const ofOneKind = <T extends { readonly cabinets: readonly CabinetRef[] }>(rows: readonly T[]): readonly T[] =>
    rows.map((row) => ({ ...row, cabinets: row.cabinets.map((ref) => ({ ...ref, kind: 'custom-piece' as const })) }))
  return {
    perCabinet: ofOneKind(list.perCabinet),
    combined: ofOneKind(list.combined),
    worktops: ofOneKind(list.worktops),
    hardware: list.hardware.map((row) => ({ ...row, quantity: Number(row.quantity.toFixed(6)) }))
  }
}

describe.each(pieces)('%s in a kitchen, converted', (_name, spec) => {
  const before = sceneOf(compartmentPieceOf(spec))
  const after = sceneOf({ kind: 'custom-piece', spec: loose(spec) })

  it('costs the same and leaves the plinths, the worktops and the heights as they were', () => {
    expect(quoteForScene(after, SHIPPED).totalEur).toBeCloseTo(quoteForScene(before, SHIPPED).totalEur, 9)
    expect(computePlinths(after)).toEqual(computePlinths(before))
    expect(computeWorktops(after, 38)).toEqual(computeWorktops(before, 38))
    expect(placedVerticalInterval(after.cabinets[1], 100)).toEqual(placedVerticalInterval(before.cabinets[1], 100))
    expect(designStandsOnPlinth(after.cabinets[1].design)).toBe(spec.onPlinth)
    expect(designWorktopEligible(after.cabinets[1].design)).toBe(false)
  })

  it('has the same doors: how they open, on which side, and where the handle is', () => {
    const frontsOf = (scene: SceneDesign) => {
      const build = generateCabinet(scene.cabinets[1].design, OAK)
      return describeFronts(build).map((front) => ({
        role: build.panels.find((panel) => panel.id === front.panelId)?.role,
        motion: front.motion,
        handle: front.handle
      }))
    }
    const wanted = frontsOf(before)
    const found = frontsOf(after)
    expect(found.map(({ role, motion }) => [role, motion]).sort()).toEqual(
      wanted.map(({ role, motion }) => [role, motion]).sort()
    )
    for (const role of ['door', 'drawer-front']) {
      const handlesOf = (fronts: typeof wanted) => fronts.filter((front) => front.role === role)
      handlesOf(wanted).forEach((front, index) => {
        const twin = handlesOf(found)[index]
        expect(twin.motion).toBe(front.motion)
        expect(twin.handle === null).toBe(front.handle === null)
        for (const axis of ['x', 'y', 'z'] as const) {
          expect(twin.handle?.center[axis] ?? 0).toBeCloseTo(front.handle?.center[axis] ?? 0, 6)
          expect(twin.handle?.size[axis] ?? 0).toBeCloseTo(front.handle?.size[axis] ?? 0, 6)
        }
      })
    }
  })

  it('has the same cutting list, apart from the kind of the piece', () => {
    expect(comparable(buildCutList(after, SHIPPED))).toEqual(comparable(buildCutList(before, SHIPPED)))
  })

  it('round-trips through the file', () => {
    const text = serializeProject(after, createEmptyQuote(), {
      projectName: 'x',
      createdAt: '2026-12-22T08:00:00.000Z',
      modifiedAt: '2026-12-22T08:00:00.000Z',
      appVersion: '0'
    })
    expect(parseProject(text).scene.cabinets[1].design).toEqual(after.cabinets[1].design)
  })
})

describe('a loose piece on the plinth', () => {
  const standing = loose({ ...wardrobe(), onPlinth: true })

  it('leaves the plinth when it is hung, and a hanging piece on the plinth is refused', () => {
    const hung = { ...standing, mountingHeightMm: 500 }
    expect(clampCustomPieceSpec(hung).onPlinth).toBe(false)
    expect(validateCustomPieceSpec(hung)).toEqual(['onPlinth must be false while the piece hangs'])
  })

  it('stays on it, with its hinges, through a resize', () => {
    const wider = clampCustomPieceSpec(resizeEnvelope(standing, { widthMm: 1900 }))
    expect(wider.onPlinth).toBe(true)
    expect(wider.panels.map((panel) => panel.hinge)).toEqual(standing.panels.map((panel) => panel.hinge))
  })

  it('carries a hinge into the build only when it has one', () => {
    const [first, ...rest] = standing.panels
    const build = generateCabinet({ kind: 'custom-piece', spec: { ...standing, panels: [first, ...rest] } }, OAK)
    for (const [index, panel] of standing.panels.entries()) {
      expect('hinge' in build.panels[index]).toBe(panel.hinge !== null)
    }
    expect(standing.panels.filter((panel) => panel.hinge !== null).map((panel) => panel.role)).toEqual([
      'door',
      'door',
      'door'
    ])
  })
})
