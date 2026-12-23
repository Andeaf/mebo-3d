import { describe, expect, it } from 'vitest'
import { createEmptyQuote } from '@core/customerQuote/types'
import { createDefaultDesign } from '@core/catalog/registry'
import { generateCabinet } from '@core/design'
import { FRONT_ROLES } from '@core/geometry/fronts'
import { parsePriceDatabase } from '@core/materials'
import { parseProject, serializeProject, ProjectParseError, type ProjectMetadata } from '@core/project'
import { createEmptyScene, type SceneDesign } from '@core/scene'
import { quoteForScene } from '@core/scenePricing'
import schema4 from './fixtures/schema4.json'
import { withoutSchema5Fields } from './sceneFixtures'

const db = parsePriceDatabase(schema4.prices)

const metadata: ProjectMetadata = {
  projectName: 'Keuken',
  createdAt: '2026-12-22T08:00:00.000Z',
  modifiedAt: '2026-12-22T09:00:00.000Z',
  appVersion: '0.13.0'
}

function schema4With(edit: (scene: Record<string, unknown>) => void): string {
  const file = structuredClone(schema4.file)
  edit(file.scene as unknown as Record<string, unknown>)
  return JSON.stringify(file)
}

const scene: SceneDesign = {
  ...createEmptyScene(),
  room: { widthMm: 5000, lengthMm: 4000, wallHeightMm: 2600 },
  frontMaterialId: 'front-sage-18',
  plinth: { heightMm: 120, materialId: 'plinth-dark-18' },
  cabinets: (
    ['sink-cabinet', 'oven-hob-cabinet', 'fridge-column', 'dishwasher-space'] as const
  ).map((kind, index) => ({
    id: `cab-${index + 1}`,
    design: createDefaultDesign(kind),
    positionX: -2000 + index * 900,
    positionZ: 0,
    rotationDeg: 0,
    frontMaterialId: index === 1 ? 'front-oak-18' : null,
    pieceId: null
  }))
}

describe('schema 4 → 5', () => {
  it('keeps the price of a file with every kind and mixed materials, to the cent', () => {
    const loaded = parseProject(JSON.stringify(schema4.file)).scene
    const quote = quoteForScene(loaded, db)
    expect(quote.totalEur).toBeCloseTo(schema4.totalEur, 9)
    quote.cabinets.forEach((entry, index) =>
      expect(entry.quote.totalEur).toBeCloseTo(schema4.cabinetsEur[index], 9)
    )
    expect(quote.missingMaterialIds).toEqual([])
  })

  it('takes the most used carcass board as the front, and keeps the others as their own', () => {
    const loaded = parseProject(JSON.stringify(schema4.file)).scene
    expect(loaded.frontMaterialId).toBe('mdf-18')
    expect(loaded.plinth).toEqual({ heightMm: 0, materialId: 'melamine-white-18' })
    expect(loaded.cabinets.map((cabinet) => cabinet.frontMaterialId)).toEqual([
      null,
      null,
      'melamine-white-18',
      'hpl-18',
      'melamine-white-18',
      'hpl-18',
      null
    ])
  })

  it('uses white melamine when no catalogue cabinet says otherwise', () => {
    const loaded = parseProject(schema4With((old) => (old.cabinets = []))).scene
    expect(loaded.frontMaterialId).toBe('melamine-white-18')
  })

  it('refuses the new fields in a schema 4 file, and a thickness it could not hold', () => {
    const refused = (edit: (old: Record<string, unknown>) => void, message: RegExp): void => {
      expect(() => parseProject(schema4With(edit))).toThrow(ProjectParseError)
      expect(() => parseProject(schema4With(edit))).toThrow(message)
    }
    refused((old) => (old.plinth = {}), /scene\.plinth is not a known field in schema 4/)
    refused((old) => (old.frontMaterialId = 'x'), /scene\.frontMaterialId is not a known field in schema 4/)
    refused((old) => {
      old.cabinets = [{ id: 'cab-1', frontMaterialId: null, pieceId: null }]
    }, /cabinet cab-1: scene\.cabinets\[0\]\.frontMaterialId is not a known field in schema 4/)
    refused((old) => {
      old.worktop = { ...(old.worktop as object), thicknessMm: 80 }
    }, /scene\.worktop\.thicknessMm/)
  })
})

describe('schema 5', () => {
  it('gives a new project a plinth of 100 mm, an older file none', () => {
    expect(createEmptyScene().plinth.heightMm).toBe(100)
    expect(parseProject(JSON.stringify(schema4.file)).scene.plinth.heightMm).toBe(0)
  })

  it('round-trips the four new kinds, their fronts and the plinth byte-identically', () => {
    const text = serializeProject(scene, createEmptyQuote(), metadata)
    const document = parseProject(text)
    expect(document.scene).toEqual(scene)
    expect(serializeProject(document.scene, document.quote, document.metadata)).toBe(text)
  })

  it('refuses a bad plinth and a bad front, naming the field', () => {
    const edited = (edit: (old: Record<string, unknown>) => void): string => {
      const document = JSON.parse(serializeProject(scene, createEmptyQuote(), metadata)) as { scene: Record<string, unknown> }
      edit(document.scene)
      return JSON.stringify(document)
    }
    expect(() => parseProject(edited((s) => delete s.plinth))).toThrow(/scene\.plinth is missing/)
    expect(() => parseProject(edited((s) => (s.plinth = { heightMm: 500, materialId: 'a' })))).toThrow(
      /scene\.plinth\.heightMm must be between 0 and 200 \(got 500\)/
    )
    expect(() => parseProject(edited((s) => (s.frontMaterialId = 3)))).toThrow(/scene\.frontMaterialId/)
  })

  it('has a helper that really gives the older shape', () => {
    const document = JSON.parse(serializeProject(scene, createEmptyQuote(), metadata)) as Record<string, unknown>
    withoutSchema5Fields(document)
    expect(Object.keys(document.scene as object)).toEqual(['room', 'worktop', 'cabinets'])
  })
})

describe('front material', () => {
  it('replaces the fronts of a catalogue cabinet and nothing else', () => {
    const design = createDefaultDesign('drawer-door-cabinet')
    const white = generateCabinet(design, 'melamine-white-18')
    const oak = generateCabinet(design, 'front-oak-18')
    expect(oak.hardware).toEqual(white.hardware)
    oak.panels.forEach((panel, index) => {
      const isFront = FRONT_ROLES.includes(panel.role)
      expect(panel).toEqual({
        ...white.panels[index],
        materialId: isFront ? 'front-oak-18' : white.panels[index].materialId
      })
    })
  })
})
