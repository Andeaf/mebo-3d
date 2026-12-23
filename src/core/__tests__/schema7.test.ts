import { describe, expect, it } from 'vitest'
import { createEmptyQuote } from '@core/customerQuote/types'
import { convertToLoosePanels } from '@core/compartment/convert'
import { buildCuttingList } from '@core/cuttingList'
import { duplicatePanel, generateCustomPiece, removePanel, type CustomPieceSpec } from '@core/customPiece'
import { parseProject, serializeProject, PROJECT_SCHEMA_VERSION } from '@core/project'
import type { SceneDesign } from '@core/scene'
import { tvBench, wardrobe } from './compartmentFixtures'
import { sceneInARow } from './cutListFixtures'
import { withPlainPieceIds, withoutSchema7Fields } from './sceneFixtures'

function loose(widthMm?: number): CustomPieceSpec {
  const converted = convertToLoosePanels(wardrobe(widthMm), 'front-oak-18')
  if (!converted.ok) {
    throw new Error(converted.problem.code)
  }
  return converted.spec
}

const used = (spec: CustomPieceSpec): Record<string, number> =>
  Object.fromEntries(
    buildCuttingList(generateCustomPiece(spec)).hardware.map(({ materialId, quantity }) => [materialId, quantity])
  )
const doorsOf = (spec: CustomPieceSpec) => spec.panels.filter((panel) => panel.role === 'door')

type Json = Record<string, unknown>
const sceneOf = (spec: CustomPieceSpec): SceneDesign =>
  sceneInARow([{ kind: 'custom-piece', spec }], { room: { widthMm: 9000, lengthMm: 5000, wallHeightMm: 2600 } })
const text = (spec: CustomPieceSpec): string =>
  serializeProject(sceneOf(spec), createEmptyQuote(), {
    projectName: 'x',
    createdAt: '2026-12-23T08:00:00.000Z',
    modifiedAt: '2026-12-23T08:00:00.000Z',
    appVersion: '0'
  })
const firstPanel = (document: Json): Json =>
  (document.scene as { cabinets: { design: { spec: { panels: Json[] } } }[] }).cabinets[0].design.spec.panels[0]

describe('the hardware of a door in a converted piece', () => {
  it('is with the door, and nothing of it is left in the list of the piece', () => {
    const spec = loose()
    expect(doorsOf(spec).map((door) => door.hardware)).toEqual(
      Array.from({ length: 3 }, () => [
        { materialId: 'hinge-standard', quantity: 5, lengthMm: null },
        { materialId: 'handle-standard', quantity: 1, lengthMm: null }
      ])
    )
    expect(spec.panels.filter((panel) => panel.role !== 'door' && panel.hardware.length > 0)).toEqual([])
    expect(spec.hardware.map((row) => row.materialId).sort()).toEqual(['rail-support-pair', 'wardrobe-rail'].sort())
  })

  it.each([1800, 2000])('goes with each deleted door of a wardrobe of %d, and only that', (widthMm) => {
    let spec = loose(widthMm)
    const before = used(spec)
    doorsOf(spec).forEach((door, index) => {
      spec = removePanel(spec, door.id)
      const now = used(spec)
      expect(now['hinge-standard'] ?? 0).toBe(before['hinge-standard'] - 5 * (index + 1))
      expect(now['handle-standard'] ?? 0).toBe(before['handle-standard'] - (index + 1))
    })
    expect(used(spec)).toEqual({ ...before, 'hinge-standard': undefined, 'handle-standard': undefined })
  })

  it('leaves the handles of drawers alone', () => {
    const converted = convertToLoosePanels(tvBench(), 'front-oak-18')
    const spec = converted.ok ? converted.spec : null
    expect(spec?.panels.flatMap((panel) => panel.hardware)).toEqual([])
    expect(spec === null ? null : used(spec)['handle-standard']).toBe(3)
  })

  it('comes with a copy of the door, so deleting the copy costs what it added', () => {
    const spec = loose()
    const copy = duplicatePanel(spec, doorsOf(spec)[0].id)
    if (copy === null) {
      throw new Error('no copy')
    }
    expect(used(copy.spec)['hinge-standard']).toBe(20)
    expect(used(removePanel(copy.spec, copy.panelId))).toEqual(used(spec))
  })
})

describe('schema 6 → 7', () => {
  it('round-trips the hardware of a door', () => {
    const spec = loose()
    expect(parseProject(text(spec)).scene).toEqual(sceneOf(spec))
  })

  it('leaves the hardware of an older converted piece in its list', () => {
    const spec = loose()
    const older: CustomPieceSpec = {
      ...spec,
      panels: spec.panels.map((panel) => ({ ...panel, hardware: [] })),
      hardware: [{ materialId: 'hinge-standard', quantity: 15, lengthMm: null }, ...spec.hardware]
    }
    const document = JSON.parse(text(older)) as Json
    withoutSchema7Fields(document)
    document.schemaVersion = 6
    const read = parseProject(JSON.stringify(document))
    expect(read.schemaVersion).toBe(PROJECT_SCHEMA_VERSION)
    expect(withPlainPieceIds(read.scene)).toEqual(sceneOf(older))
    firstPanel(document).hardware = []
    expect(() => parseProject(JSON.stringify(document))).toThrow(
      /spec\.panels\[0\]\.hardware is not a known field in schema 6/
    )
  })

  it.each([
    ['a missing list', (panel: Json) => delete panel.hardware, /panels\[0\]\.hardware is missing/],
    [
      'a quantity of nothing',
      (panel: Json) => (panel.hardware = [{ materialId: 'hinge-standard', quantity: 0, lengthMm: null }]),
      /panels\[0\]\.hardware\[0\]\.quantity must be an integer/
    ]
  ])('refuses %s', (_name, edit, message) => {
    const document = JSON.parse(text(loose())) as Json
    edit(firstPanel(document))
    expect(() => parseProject(JSON.stringify(document))).toThrow(message)
  })
})
