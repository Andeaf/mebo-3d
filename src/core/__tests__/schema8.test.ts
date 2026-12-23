import { describe, expect, it } from 'vitest'
import { createEmptyQuote } from '@core/customerQuote/types'
import { createStarterSpec } from '@core/compartment/starters'
import { buildCuttingList } from '@core/cuttingList'
import { createDefaultCustomPieceSpec } from '@core/customPiece'
import { compartmentPieceOf, designDoorHinge, designWithDoorHinge, generateCabinet, type CabinetDesign } from '@core/design'
import { createDefaultDesign, CABINET_KINDS } from '@core/catalog/registry'
import { describeFronts } from '@core/geometry/fronts'
import { parseProject, serializeProject, PROJECT_SCHEMA_VERSION, type ProjectMetadata } from '@core/project'
import { quoteForScene } from '@core/scenePricing'
import type { SceneDesign } from '@core/scene'
import { sceneInARow, SHIPPED } from './cutListFixtures'
import { withPlainPieceIds, withoutSchema8Fields } from './sceneFixtures'

const metadata: ProjectMetadata = {
  projectName: 'Keuken',
  createdAt: '2026-12-23T08:00:00.000Z',
  modifiedAt: '2026-12-23T09:00:00.000Z',
  appVersion: '0.13.0'
}

type Json = Record<string, unknown>
const cabinetsOf = (document: Json): Json[] => (document.scene as { cabinets: Json[] }).cabinets
const paramsOf = (cabinet: Json): Json => (cabinet.design as { params: Json }).params

const WITH_DOORS = ['base-cabinet', 'wall-cabinet', 'tall-cabinet', 'drawer-door-cabinet', 'sink-cabinet', 'fridge-column'] as const

type KitchenDesign = Extract<CabinetDesign, { params: unknown }>

function singleDoor(kind: (typeof WITH_DOORS)[number]): KitchenDesign {
  const design = createDefaultDesign(kind)
  return (
    'doorCount' in design.params
      ? { kind, params: { ...design.params, doorCount: 1, widthMm: 600 } }
      : design
  ) as KitchenDesign
}

const row = sceneInARow(
  [
    ...CABINET_KINDS.map((kind) => createDefaultDesign(kind)),
    { kind: 'custom-piece', spec: createDefaultCustomPieceSpec('Kast') },
    compartmentPieceOf(createStarterSpec('wardrobe', 'Garderobe'))
  ],
  { room: { widthMm: 10000, lengthMm: 5000, wallHeightMm: 2600 } }
)
const scene: SceneDesign = {
  ...row,
  cabinets: row.cabinets.map((cabinet) => ({ ...cabinet, positionX: cabinet.positionX - 5000 }))
}

function schema7(edit: (cabinets: Json[]) => void = () => {}): string {
  const document = JSON.parse(serializeProject(scene, createEmptyQuote(), metadata)) as Json
  withoutSchema8Fields(document)
  document.schemaVersion = 7
  edit(cabinetsOf(document))
  return JSON.stringify(document)
}

describe('schema 7 → 8', () => {
  it('opens an older project with the same geometry and the same price', () => {
    const read = parseProject(schema7())
    expect(read.schemaVersion).toBe(PROJECT_SCHEMA_VERSION)
    expect(withPlainPieceIds(read.scene)).toEqual(scene)
    expect(quoteForScene(read.scene, SHIPPED)).toEqual(quoteForScene(scene, SHIPPED))
    for (const { design } of read.scene.cabinets) {
      expect(designDoorHinge(design) ?? 'left').toBe('left')
    }
  })

  it('gives a piece the same id every time the same file is opened, and none to a cabinet', () => {
    const ids = parseProject(schema7()).scene.cabinets.map((cabinet) => cabinet.pieceId)
    expect(ids).toEqual(parseProject(schema7()).scene.cabinets.map((cabinet) => cabinet.pieceId))
    expect(ids.filter((id) => id !== null)).toHaveLength(2)
    expect(new Set(ids).size).toBe(3)
  })

  it('keeps different pieces apart in two files copied from the same project', () => {
    const idsOf = (name: string): (string | null)[] =>
      parseProject(
        schema7((cabinets) => {
          for (const cabinet of cabinets) {
            const { spec } = cabinet.design as { spec?: Json }
            if (spec !== undefined) {
              spec.name = name
            }
          }
        })
      ).scene.cabinets.flatMap(({ pieceId }) => (pieceId === null ? [] : [pieceId]))
    expect(new Set([...idsOf('Client A'), ...idsOf('Client B')]).size).toBe(4)
  })

  it.each([
    ['pieceId', (cabinets: Json[]) => (cabinets[0].pieceId = null)],
    ['design.params.doorHinge', (cabinets: Json[]) => (paramsOf(cabinets[0]).doorHinge = 'right')]
  ])('refuses %s in a schema 7 file', (field, edit) => {
    expect(() => parseProject(schema7(edit))).toThrow(
      `cabinet cab-1: scene.cabinets[0].${field} is not a known field in schema 7`
    )
  })
})

describe('schema 8 in the file', () => {
  const edited = (edit: (cabinets: Json[]) => void): string => {
    const document = JSON.parse(serializeProject(scene, createEmptyQuote(), metadata)) as Json
    edit(cabinetsOf(document))
    return JSON.stringify(document)
  }

  it.each([
    ['another hinge side', (cabinets: Json[]) => (paramsOf(cabinets[0]).doorHinge = 'top'), /doorHinge must be one of left, right/],
    ['a missing hinge side', (cabinets: Json[]) => delete paramsOf(cabinets[0]).doorHinge, /doorHinge/],
    ['a piece id on a kitchen cabinet', (cabinets: Json[]) => (cabinets[0].pieceId = 'x'), /pieceId must be null on base-cabinet/],
    ['a piece without an id', (cabinets: Json[]) => (cabinets[cabinets.length - 1].pieceId = null), /pieceId must be an id on compartment-piece/]
  ])('refuses %s', (_name, edit, message) => {
    expect(() => parseProject(edited(edit))).toThrow(message)
  })

  it('keeps a door on the right through save and open', () => {
    const turned = sceneInARow(WITH_DOORS.map((kind) => designWithDoorHinge(singleDoor(kind), 'right')), {
      room: { widthMm: 9000, lengthMm: 5000, wallHeightMm: 2600 }
    })
    expect(parseProject(serializeProject(turned, createEmptyQuote(), metadata)).scene).toEqual(turned)
  })
})

describe.each(WITH_DOORS)('the door side of a %s', (kind) => {
  const left = singleDoor(kind)
  const right = designWithDoorHinge(left, 'right') as KitchenDesign
  const doors = (design: CabinetDesign) =>
    describeFronts(generateCabinet(design, 'front-oak-18')).filter((front) => front.motion.startsWith('hinge'))

  it('moves the hinge and the handle to the other side', () => {
    expect(designDoorHinge(left)).toBe('left')
    expect(designDoorHinge(right)).toBe('right')
    expect(doors(left).length).toBeGreaterThan(0)
    for (const [index, door] of doors(left).entries()) {
      const other = doors(right)[index]
      expect([door.motion, other.motion]).toEqual(['hinge-left', 'hinge-right'])
      expect(door.handle!.center.x).toBeGreaterThan(300)
      expect(door.handle!.center.x + other.handle!.center.x).toBeCloseTo(600)
    }
  })

  it('changes nothing in the cutting list', () => {
    expect(buildCuttingList(generateCabinet(right, 'front-oak-18'))).toEqual(
      buildCuttingList(generateCabinet(left, 'front-oak-18'))
    )
  })

  it('leaves two doors as they are', () => {
    if ('doorCount' in right.params) {
      const pair = { kind, params: { ...right.params, doorCount: 2 } } as CabinetDesign
      expect(designDoorHinge(pair)).toBeNull()
      expect(doors(pair).map((door) => door.motion)).toEqual(['hinge-left', 'hinge-right'])
    }
  })
})
