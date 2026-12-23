import { describe, expect, it } from 'vitest'
import { divide, setPartSize } from '@core/compartment/edit'
import { convertToLoosePanels } from '@core/compartment/convert'
import { createStarterSpec, PIECE_STARTERS, type PieceStarter } from '@core/compartment/starters'
import type { CompartmentPieceSpec } from '@core/compartment/spec'
import { addDrawer, addPresetPanel, createDefaultCustomPieceSpec, duplicatePanel, removePanel, type CustomPieceSpec } from '@core/customPiece'
import { compartmentPieceOf } from '@core/design'
import { PROJECT_SCHEMA_VERSION } from '@core/project'
import {
  applyChange,
  copyOfSavedPiece,
  decodeSavedPieceChange,
  finishPiece,
  NewerSavedPiecesError,
  parseSavedPieces,
  pieceContent,
  searchPieces,
  serializeSavedPieces,
  uniqueName,
  type FinishedPiece,
  type PieceDesign,
  type SavedPiece
} from '@core/savedPieces'

const STARTER_NAMES = ['Kledingkast', 'Wardrobe', 'Dulap', 'Boekenkast', 'Maatwerkstuk']
const DAY = (day: number): string => `2026-03-0${day}T10:00:00.000Z`

const compartments = (spec: Partial<CompartmentPieceSpec> = {}, starter: PieceStarter = 'bookcase'): PieceDesign =>
  compartmentPieceOf({ ...createStarterSpec(starter, 'Kast'), ...spec })

function panelSpec(name = 'Kast'): CustomPieceSpec {
  return addPresetPanel(addPresetPanel(createDefaultCustomPieceSpec(name), 'side')!.spec, 'side')!.spec
}
const panels = (spec: CustomPieceSpec = panelSpec()): PieceDesign => ({ kind: 'custom-piece', spec })

const finished = (id: string, design: PieceDesign, more: Partial<FinishedPiece> = {}): FinishedPiece => ({
  id,
  design,
  frontMaterialId: null,
  kindName: 'Maatwerkstuk',
  starterNames: STARTER_NAMES,
  unchangedSince: null,
  ...more
})

const entry = (id: string, name: string, savedAt: string, design = compartments({ widthMm: 1000 })): SavedPiece => ({
  id,
  name,
  savedAt,
  frontMaterialId: null,
  design
})

const names = (pieces: readonly SavedPiece[]): string[] => pieces.map(({ name }) => name)

describe('what is saved when a piece is finished', () => {
  it('saves a changed starter and a piece of panels, newest first', () => {
    const one = finishPiece([], finished('a', compartments({ widthMm: 1000 })), DAY(1))
    const two = finishPiece(one, finished('b', panels(panelSpec('Bank'))), DAY(2))
    expect(two.map(({ id, name, savedAt }) => [id, name, savedAt])).toEqual([
      ['b', 'Bank', DAY(2)],
      ['a', 'Kast', DAY(1)]
    ])
  })

  it('saves neither an empty piece nor an unchanged starter, whatever language its name is in', () => {
    const none: readonly SavedPiece[] = []
    expect(finishPiece(none, finished('a', panels(createDefaultCustomPieceSpec('Mijn stuk'))), DAY(1))).toBe(none)
    for (const starter of PIECE_STARTERS) {
      for (const name of ['', 'Wardrobe', 'Dulap']) {
        expect(finishPiece(none, finished('a', compartments({ name }, starter)), DAY(1))).toBe(none)
      }
    }
  })

  it('saves a starter with an own name or an own front', () => {
    expect(finishPiece([], finished('a', compartments({ name: 'Hal' })), DAY(1))).toHaveLength(1)
    const own = finished('a', compartments({ name: 'Dulap' }), { frontMaterialId: 'front-oak-18' })
    expect(finishPiece([], own, DAY(1))[0].frontMaterialId).toBe('front-oak-18')
  })

  it('saves nothing that is identical to another entry, but a different front is different', () => {
    const list = [entry('a', 'Kast', DAY(1))]
    expect(finishPiece(list, finished('b', compartments({ widthMm: 1000, name: 'Anders' })), DAY(2))).toBe(list)
    const oak = finished('b', compartments({ widthMm: 1000 }), { frontMaterialId: 'front-oak-18' })
    expect(names(finishPiece(list, oak, DAY(2)))).toEqual(['Kast (2)', 'Kast'])
  })

  it('updates the own entry in place, moves it to the front and renews the date', () => {
    const list = [entry('b', 'Bank', DAY(2), panels()), entry('a', 'Kast', DAY(1))]
    const next = finishPiece(list, finished('a', compartments({ widthMm: 1100 })), DAY(3))
    expect(next.map(({ id, savedAt }) => [id, savedAt])).toEqual([['a', DAY(3)], ['b', DAY(2)]])
    expect(next[0].design.spec.widthMm).toBe(1100)
    expect(finishPiece(next, finished('a', compartments({ widthMm: 1100 })), DAY(4))).toBe(next)
  })

  it('keeps the own entry when the piece becomes equal to another one or to its starter', () => {
    const list = [entry('b', 'Bank', DAY(2)), entry('a', 'Kast', DAY(1), compartments({ widthMm: 1100 }))]
    expect(finishPiece(list, finished('a', compartments({ widthMm: 1000 })), DAY(3))).toBe(list)
    expect(finishPiece(list, finished('a', compartments({ name: '' })), DAY(3))).toBe(list)
  })

  it('follows the name of the piece only when that name changed', () => {
    const list = applyChange([entry('a', 'Kast', DAY(1))], { type: 'rename', id: 'a', name: 'Hal' }, DAY(2))
    const wider = finishPiece(list, finished('a', compartments({ widthMm: 1100 })), DAY(3))
    expect(names(wider)).toEqual(['Hal'])
    const named = finishPiece(wider, finished('a', compartments({ widthMm: 1100, name: 'Zolder' })), DAY(4))
    expect(names(named)).toEqual(['Zolder'])
    const unnamed = finishPiece(named, finished('a', compartments({ widthMm: 1100, name: '' })), DAY(5))
    expect(names(unnamed)).toEqual(['Maatwerkstuk'])
  })

  it('leaves an unchanged copy alone, and saves a changed one beside its original', () => {
    const original = entry('a', 'Kast', DAY(1))
    const copy = copyOfSavedPiece(original)
    expect(copy.design.spec.name).toBe('Kast')
    const moved = [{ ...original, design: compartments({ widthMm: 1200 }) }]
    expect(finishPiece(moved, finished('b', copy.design, { unchangedSince: 'listed' }), DAY(2))).toBe(moved)
    const changed = finishPiece([original], finished('b', compartments({ widthMm: 1500 })), DAY(2))
    expect(names(changed)).toEqual(['Kast (2)', 'Kast'])
    expect(changed[1]).toBe(original)
    const again = finishPiece(changed, finished('b', compartments({ widthMm: 1600 })), DAY(3))
    expect(names(again)).toEqual(['Kast (2)', 'Kast'])
  })

  it('does not put an older project back over a newer entry, but saves an old piece that has none', () => {
    const list = [entry('a', 'Kast', DAY(1), compartments({ widthMm: 1300 }))]
    const old = finished('a', compartments({ widthMm: 1000 }), { unchangedSince: 'opened' })
    expect(finishPiece(list, old, DAY(2))).toBe(list)
    expect(finishPiece([], old, DAY(2))).toHaveLength(1)
  })

  it('updates the entry when a piece became loose panels', () => {
    const spec = { ...createStarterSpec('bookcase', 'Kast'), widthMm: 1000 }
    const converted = convertToLoosePanels(spec, 'melamine-white-18')
    if (!converted.ok) {
      throw new Error('not converted')
    }
    const next = finishPiece([entry('a', 'Kast', DAY(1))], finished('a', panels(converted.spec)), DAY(2))
    expect(next.map(({ id, design }) => [id, design.kind])).toEqual([['a', 'custom-piece']])
  })
})

describe('the content of a piece', () => {
  const content = (design: PieceDesign): string => pieceContent({ design, frontMaterialId: null })

  it('ignores the ids of compartments, but not their sizes', () => {
    const spec = divide(createStarterSpec('empty', 'Kast'), ['c-1'], 2, 'columns').spec
    const renumbered: unknown = JSON.parse(JSON.stringify(spec).replace(/"c-(\d)"/g, '"c-1$1"'))
    const other = compartmentPieceOf(renumbered as CompartmentPieceSpec)
    expect(content(other)).toBe(content(compartmentPieceOf(spec)))
    expect(content(compartmentPieceOf(setPartSize(spec, 'c-2', 400)))).not.toBe(content(other))
  })

  it('ignores the ids and the order of panels', () => {
    const spec = addDrawer(panelSpec())!.spec
    const [first] = spec.panels
    const copy = duplicatePanel(spec, first.id)!.spec
    const back = { ...copy.panels.at(-1)!, originMm: first.originMm }
    const swapped = removePanel({ ...copy, panels: [...copy.panels.slice(0, -1), back] }, first.id)
    expect(swapped.panels.map(({ id }) => id)).not.toEqual(spec.panels.map(({ id }) => id))
    expect(content(panels(swapped))).toBe(content(panels(spec)))
    expect(content(panels({ ...spec, depthMm: spec.depthMm + 1 }))).not.toBe(content(panels(spec)))
  })
})

describe('names', () => {
  const list = [entry('a', 'Kast', DAY(1)), entry('b', 'Kast (2)', DAY(1))]

  it('counts on from a taken name', () => {
    expect(uniqueName('Bank', list)).toBe('Bank')
    expect(uniqueName('kast', list)).toBe('kast (3)')
    expect(uniqueName('Kast (2)', list)).toBe('Kast (3)')
    expect(uniqueName('Kast (7)', list)).toBe('Kast (7)')
  })

  it('stays within 60 characters', () => {
    const long = 'x'.repeat(60)
    expect(uniqueName(long, [entry('a', long, DAY(1))])).toBe(`${'x'.repeat(56)} (2)`)
    expect(uniqueName(`${'x'.repeat(59)}\u{1F6AA}`, [])).toBe('x'.repeat(59))
  })
})

describe('changing the list', () => {
  const list = [entry('b', 'Bank', DAY(3), panels()), entry('a', 'Kast', DAY(1))]

  it('renames to a free name and ignores an empty or unknown one', () => {
    const rename = (id: string, name: string): readonly SavedPiece[] =>
      applyChange(list, { type: 'rename', id, name }, DAY(4))
    expect(names(rename('a', ' Hal '))).toEqual(['Bank', 'Hal'])
    expect(rename('a', 'Hal')[1].savedAt).toBe(DAY(1))
    expect(names(rename('a', 'Bank'))).toEqual(['Bank', 'Bank (2)'])
    expect([rename('a', '  '), rename('a', 'Kast'), rename('x', 'Hal')]).toEqual([list, list, list])
  })

  it('removes and puts back in the same place', () => {
    const three = [...list, entry('c', 'Tafel', DAY(1), compartments({ widthMm: 700 }))]
    const without = applyChange(three, { type: 'remove', id: 'a' }, DAY(4))
    expect(names(without)).toEqual(['Bank', 'Tafel'])
    expect(applyChange(without, { type: 'restore', entry: three[1] }, DAY(5))).toEqual(three)
    expect(applyChange(list, { type: 'remove', id: 'x' }, DAY(4))).toBe(list)
  })

  it('puts a removed entry back beside one that was saved again meanwhile', () => {
    const without = applyChange(list, { type: 'remove', id: 'a' }, DAY(4))
    const again = applyChange(without, { type: 'put', piece: finished('a', compartments({ widthMm: 800 })) }, DAY(5))
    const both = applyChange(again, { type: 'restore', entry: list[1] }, DAY(6))
    expect(names(both)).toEqual(['Kast', 'Bank', 'Kast (2)'])
    expect(parseSavedPieces(serializeSavedPieces(both))).toEqual(both)
  })
})

describe('the file', () => {
  const front = { ...entry('c', 'Eiken', DAY(1)), frontMaterialId: 'gone-from-the-list' }
  const list = [entry('a', 'Kast', DAY(2)), entry('b', 'Bank', DAY(2), panels(addDrawer(panelSpec())!.spec)), front]
  const text = serializeSavedPieces(list)
  const changed = (edit: (file: Record<string, unknown>, first: Record<string, unknown>) => void): string => {
    const file = JSON.parse(text)
    edit(file, file.pieces[0])
    return JSON.stringify(file)
  }

  it('reads back what was written, unknown materials included', () => {
    expect(parseSavedPieces(text)).toEqual(list)
    expect(parseSavedPieces(serializeSavedPieces([]))).toEqual([])
  })

  it.each<[string, Parameters<typeof changed>[0], RegExp]>([
    ['an unknown key', (file) => (file.extra = 1), /extra is not a known field/],
    ['an unknown key in an entry', (_, first) => (first.position = 1), /pieces\[0\]\.position is not a known field/],
    ['a duplicate id', (_, first) => (first.id = 'b'), /pieces\[1\]\.id is a duplicate/],
    ['an empty id', (_, first) => (first.id = ''), /pieces\[0\]\.id must not be empty/],
    ['a blank name', (_, first) => (first.name = ' '), /name must not be empty/],
    ['a long name', (_, first) => (first.name = 'x'.repeat(61)), /at most 60/],
    ['a bad date', (_, first) => (first.savedAt = 'soon'), /savedAt must be an ISO 8601 date/],
    ['a missing front', (_, first) => delete first.frontMaterialId, /frontMaterialId is missing/],
    ['a version of nothing', (file) => (file.savedPiecesVersion = 0), /savedPiecesVersion must be/],
    ['a schema before pieces could be saved', (file) => (file.schemaVersion = 5), /schemaVersion must be/],
    ['no list', (file) => (file.pieces = {}), /pieces must be an array/]
  ])('refuses %s', (_name, edit, message) => {
    expect(() => parseSavedPieces(changed(edit))).toThrow(message)
  })

  it('refuses text that is not JSON, a kitchen cabinet and a front on a piece of panels', () => {
    expect(() => parseSavedPieces(text.slice(0, 40))).toThrow(/not valid JSON/)
    const cabinet = JSON.stringify({ design: { kind: 'base-cabinet' } })
    expect(() => parseSavedPieces(`{"savedPiecesVersion":1,"schemaVersion":${PROJECT_SCHEMA_VERSION},"pieces":[${cabinet}]}`)).toThrow()
    const withFront = JSON.parse(text)
    withFront.pieces[1].frontMaterialId = 'melamine-white-18'
    expect(() => parseSavedPieces(JSON.stringify(withFront))).toThrow(/must be null on a custom piece/)
  })

  it('tells a newer file from a damaged one', () => {
    const newerList = changed((file) => Object.assign(file, { savedPiecesVersion: 2, other: true }))
    const newerSchema = changed((file) => (file.schemaVersion = PROJECT_SCHEMA_VERSION + 1))
    expect(() => parseSavedPieces(newerList)).toThrow(NewerSavedPiecesError)
    expect(() => parseSavedPieces(newerSchema)).toThrow(NewerSavedPiecesError)
  })

  it.each([6, 7])('brings pieces of project schema %i up to date through the project migrations', (schema) => {
    const old = JSON.parse(text)
    old.schemaVersion = schema
    if (schema === 6) {
      for (const panel of old.pieces[1].design.spec.panels) {
        delete panel.hardware
      }
    }
    expect(parseSavedPieces(JSON.stringify(old))).toEqual(list)
  })

  it('refuses in an older schema what that schema did not have', () => {
    const old = JSON.parse(text)
    old.schemaVersion = 6
    expect(() => parseSavedPieces(JSON.stringify(old))).toThrow(/not a known field in schema 6/)
  })
})

describe('a change that arrives in the main process', () => {
  it('is read back as it was sent', () => {
    const put = { type: 'put' as const, piece: finished('a', panels(), { unchangedSince: 'opened' }) }
    const restore = { type: 'restore' as const, entry: entry('a', 'Kast', DAY(1)) }
    for (const change of [put, restore, { type: 'rename' as const, id: 'a', name: '' }, { type: 'remove' as const, id: 'a' }]) {
      expect(decodeSavedPieceChange(structuredClone(change))).toEqual(change)
    }
  })

  it('is refused when it would make the file unreadable', () => {
    expect(() => decodeSavedPieceChange({ type: 'clear' })).toThrow(/change\.type/)
    const wide = finished('a', compartments({ widthMm: 9000 }))
    expect(() => decodeSavedPieceChange({ type: 'put', piece: wide })).toThrow(/widthMm/)
  })
})

describe('searching', () => {
  const list = [entry('a', 'Bibliotecă hol', DAY(1)), entry('b', 'Dulap hol', DAY(1)), entry('c', 'Kast', DAY(1))]

  it('finds every word, without looking at capitals or accents', () => {
    expect(searchPieces(list, ' ')).toBe(list)
    expect(names(searchPieces(list, 'BIBLIOTECA'))).toEqual(['Bibliotecă hol'])
    expect(names(searchPieces(list, 'hol'))).toEqual(['Bibliotecă hol', 'Dulap hol'])
    expect(names(searchPieces(list, 'hol dul'))).toEqual(['Dulap hol'])
    expect(searchPieces(list, 'tafel')).toEqual([])
  })
})
