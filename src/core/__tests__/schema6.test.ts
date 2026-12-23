import { describe, expect, it } from 'vitest'
import { createEmptyQuote } from '@core/customerQuote/types'
import { compartmentPieceOf } from '@core/design'
import { createStarterSpec, PIECE_STARTERS } from '@core/compartment/starters'
import { addDrawer, addPresetPanel, createDefaultCustomPieceSpec } from '@core/customPiece'
import { parseProject, serializeProject, PROJECT_SCHEMA_VERSION, type ProjectMetadata } from '@core/project'
import { createEmptyScene, type PlacedCabinet, type SceneDesign } from '@core/scene'
import { withPlainPieceIds, withoutSchema6Fields } from './sceneFixtures'

const metadata: ProjectMetadata = {
  projectName: 'Slaapkamer',
  createdAt: '2026-12-22T08:00:00.000Z',
  modifiedAt: '2026-12-22T09:00:00.000Z',
  appVersion: '0.13.0'
}

const placed = (id: string, design: PlacedCabinet['design'], positionX: number): PlacedCabinet => ({
  id,
  design,
  positionX,
  positionZ: 0,
  rotationDeg: 0,
  frontMaterialId: null, pieceId: `${metadata.createdAt}/${id}`
})

const sceneWith = (cabinets: readonly PlacedCabinet[]): SceneDesign => ({
  ...createEmptyScene(),
  room: { widthMm: 9000, lengthMm: 5000, wallHeightMm: 2600 },
  cabinets
})

type Json = Record<string, unknown>
const documentOf = (scene: SceneDesign): Json => JSON.parse(serializeProject(scene, createEmptyQuote(), metadata)) as Json
const specOf = (document: Json): Json =>
  (document.scene as { cabinets: { design: { spec: Json } }[] }).cabinets[0].design.spec
const firstOf = (value: unknown): Json => (value as Json[])[0]

const loose = {
  ...addDrawer(addPresetPanel(createDefaultCustomPieceSpec('Kast'), 'side')!.spec)!.spec,
  hardware: [{ materialId: 'hinge-standard', quantity: 2, lengthMm: null }]
}
const looseScene = sceneWith([placed('cab-1', { kind: 'custom-piece', spec: loose }, 0)])

describe('schema 5 → 6', () => {
  const schema5 = (edit: (spec: Json) => void = () => {}): string => {
    const document = documentOf(looseScene)
    withoutSchema6Fields(document)
    document.schemaVersion = 5
    edit(specOf(document))
    return JSON.stringify(document)
  }

  it('gives an older loose piece the values it always had', () => {
    const document = parseProject(schema5())
    expect(document.schemaVersion).toBe(PROJECT_SCHEMA_VERSION)
    expect(withPlainPieceIds(document.scene)).toEqual(looseScene)
  })

  it.each([
    ['onPlinth', (spec: Json) => (spec.onPlinth = false)],
    ['panels[0].hinge', (spec: Json) => (firstOf(spec.panels).hinge = null)],
    ['panels[0].grain', (spec: Json) => (firstOf(spec.panels).grain = 'width')],
    ['drawers[0].insetMm', (spec: Json) => (firstOf(spec.drawers).insetMm = 0)],
    ['drawers[0].roundSizes', (spec: Json) => (firstOf(spec.drawers).roundSizes = true)],
    ['drawers[0].frontGrain', (spec: Json) => (firstOf(spec.drawers).frontGrain = 'horizontal')],
    ['hardware[0].lengthMm', (spec: Json) => (firstOf(spec.hardware).lengthMm = 500)]
  ])('refuses %s in a schema 5 file', (field, edit) => {
    expect(() => parseProject(schema5(edit))).toThrow(
      `cabinet cab-1: scene.cabinets[0].design.spec.${field} is not a known field in schema 5`
    )
  })
})

describe('a loose piece in the file', () => {
  it.each([
    ['another hinge side', (spec: Json) => (firstOf(spec.panels).hinge = 'top'), /panels\[0\]\.hinge must be one of left, right/],
    ['a missing hinge', (spec: Json) => delete firstOf(spec.panels).hinge, /panels\[0\]\.hinge is missing/],
    ['a missing plinth choice', (spec: Json) => delete spec.onPlinth, /spec\.onPlinth/],
    ['a plinth choice that is no boolean', (spec: Json) => (spec.onPlinth = 1), /spec\.onPlinth must be/],
    [
      'a hanging piece on the plinth',
      (spec: Json) => Object.assign(spec, { onPlinth: true, mountingHeightMm: 300 }),
      /onPlinth must be false while the piece hangs/
    ]
  ])('refuses %s', (_name, edit, message) => {
    const document = documentOf(looseScene)
    edit(specOf(document))
    expect(() => parseProject(JSON.stringify(document))).toThrow(message)
  })
})

describe('a compartment piece in the file', () => {
  const scene = sceneWith(
    PIECE_STARTERS.map((starter, index) =>
      placed(`cab-${index + 1}`, compartmentPieceOf(createStarterSpec(starter, starter)), -3500 + 2100 * index)
    )
  )

  it('round-trips every starter byte for byte', () => {
    const text = serializeProject(scene, createEmptyQuote(), metadata)
    const document = parseProject(text)
    expect(document.scene).toEqual(scene)
    expect(serializeProject(document.scene, document.quote, document.metadata)).toBe(text)
  })

  const edited = (edit: (spec: Json) => void): string => {
    const document = documentOf(scene)
    edit(specOf(document))
    return JSON.stringify(document)
  }

  it.each([
    ['an unknown field', (spec: Json) => (spec.colour = 'oak'), /spec\.colour is not a known field/],
    ['a missing grain', (spec: Json) => delete spec.frontGrain, /spec\.frontGrain is missing/],
    ['another grain', (spec: Json) => (spec.frontGrain = 'diagonal'), /frontGrain must be one of vertical, horizontal/],
    ['a width out of range', (spec: Json) => (spec.widthMm = 9000), /cabinet cab-1/],
    ['a root that is no object', (spec: Json) => (spec.root = 3), /spec\.root must be an object/]
  ])('refuses %s', (_name, edit, message) => {
    expect(() => parseProject(edited(edit))).toThrow(message)
  })

  it('names the place and stays short for a value of any size or depth', () => {
    const document = documentOf(scene)
    specOf(document).name = '#'
    const text = JSON.stringify(document).replace('"#"', '['.repeat(200_000) + ']'.repeat(200_000))
    expect(() => parseProject(text)).toThrow(/^cabinet cab-1: .*spec\.name must be a string \(got a list\)$/)
    expect(() => parseProject(edited((spec) => (spec.frontGrain = 'x'.repeat(100_000))))).toThrow(/^.{1,400}$/)
  })

  it('refuses a compartment number too large to count on from', () => {
    expect(() => parseProject(edited((spec) => ((spec.root as Json).id = 'c-99999999999999999999')))).toThrow(
      /cabinet cab-1/
    )
  })

  it('stops at a tree that is nested too deep instead of walking it', () => {
    const nested = (depth: number): Json =>
      depth === 0
        ? { id: 'c-900', content: { type: 'empty' }, doors: [] }
        : {
            id: `c-${1000 + depth}`,
            direction: 'columns',
            doors: [],
            parts: [
              { size: 'equal', content: nested(depth - 1) },
              { size: 'equal', content: { id: `c-${2000 + depth}`, content: { type: 'empty' }, doors: [] } }
            ]
          }
    expect(() => parseProject(edited((spec) => (spec.root = nested(500))))).toThrow(/cabinet cab-1/)
  })
})
