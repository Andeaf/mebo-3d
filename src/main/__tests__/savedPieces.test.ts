import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compartmentPieceOf } from '../../core/design'
import { createStarterSpec } from '../../core/compartment/starters'
import { serializeSavedPieces, type SavedPieceChange } from '../../core/savedPieces'
import type { SavedPiecesResult } from '../../preload/api'
import { createSavedPiecesStore } from '../savedPieces'

let dir: string
const at = (name: string): string => join(dir, name)
const listing = async (): Promise<string[]> => (await fs.readdir(dir)).sort()

const put = (id: string, widthMm: number, name = 'Kast'): SavedPieceChange => ({
  type: 'put',
  piece: {
    id,
    design: compartmentPieceOf({ ...createStarterSpec('bookcase', name), widthMm }),
    frontMaterialId: null,
    kindName: 'Maatwerkstuk',
    starterNames: ['Boekenkast'],
    unchangedSince: null
  }
})

const namesOf = (result: SavedPiecesResult): readonly string[] | string =>
  result.status === 'ready' ? result.pieces.map(({ name }) => name) : result.status

beforeEach(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), 'mebo-saved-pieces-'))
})

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true })
})

describe('saved pieces store', () => {
  it('starts empty without making a file, and gives a development run its own file', async () => {
    const store = createSavedPiecesStore(dir, true)
    expect(await store.read()).toEqual({ status: 'ready', pieces: [], damagedPath: null })
    expect(await listing()).toEqual([])
    await store.change(put('a', 1000))
    await createSavedPiecesStore(dir, false).change(put('b', 1100))
    expect(await listing()).toEqual(['saved-pieces-dev.json', 'saved-pieces.json'])
    expect(namesOf(await createSavedPiecesStore(dir, true).read())).toEqual(['Kast'])
  })

  it('keeps every piece of saves that follow each other without waiting, each with its own name', async () => {
    const store = createSavedPiecesStore(dir, true)
    const results = await Promise.all([1000, 1100, 1200, 1300].map((mm) => store.change(put(`p-${mm}`, mm))))
    expect(namesOf(results[3])).toEqual(['Kast (4)', 'Kast (3)', 'Kast (2)', 'Kast'])
    expect(namesOf(await createSavedPiecesStore(dir, true).read())).toHaveLength(4)
    expect(await listing()).toEqual(['saved-pieces.json'])
  })

  it('is busy until the last change is on disk', async () => {
    const store = createSavedPiecesStore(dir, true)
    void store.change(put('a', 1000))
    void store.change({ type: 'rename', id: 'a', name: 'Hal' })
    expect(store.isIdle()).toBe(false)
    await store.whenIdle()
    expect(store.isIdle()).toBe(true)
    expect(await fs.readFile(at('saved-pieces.json'), 'utf-8')).toContain('"name": "Hal"')
  })

  it('does not write when nothing changes', async () => {
    const store = createSavedPiecesStore(dir, true)
    await store.change(put('a', 1000))
    const old = new Date('2020-01-01')
    await fs.utimes(at('saved-pieces.json'), old, old)
    await store.change(put('a', 1000))
    await store.change(put('b', 1000))
    await store.change({ type: 'remove', id: 'x' })
    expect((await fs.stat(at('saved-pieces.json'))).mtime).toEqual(old)
  })

  it('sets a damaged file aside, byte for byte, never over an earlier one, and goes on', async () => {
    const store = createSavedPiecesStore(dir, true)
    await fs.writeFile(at('saved-pieces.json'), '{ first')
    expect(await store.read()).toEqual({ status: 'ready', pieces: [], damagedPath: at('saved-pieces-damaged.json') })
    expect(await store.read()).toEqual({ status: 'ready', pieces: [], damagedPath: null })
    await fs.writeFile(at('saved-pieces.json'), '{ second')
    const saved = await store.change(put('a', 1000))
    expect(saved).toMatchObject({ status: 'ready', damagedPath: at('saved-pieces-damaged-2.json') })
    expect(namesOf(saved)).toEqual(['Kast'])
    expect(await fs.readFile(at('saved-pieces-damaged.json'), 'utf-8')).toBe('{ first')
    expect(await fs.readFile(at('saved-pieces-damaged-2.json'), 'utf-8')).toBe('{ second')
  })

  it.each([
    ['list', { savedPiecesVersion: 2 }],
    ['project schema', { schemaVersion: 99 }]
  ])('leaves a file with a newer %s alone', async (_what, newer) => {
    const text = JSON.stringify({ ...JSON.parse(serializeSavedPieces([])), ...newer })
    await fs.writeFile(at('saved-pieces.json'), text)
    const store = createSavedPiecesStore(dir, true)
    expect(await store.read()).toEqual({ status: 'newer' })
    expect(await store.change(put('a', 1000))).toEqual({ status: 'newer' })
    expect(await fs.readFile(at('saved-pieces.json'), 'utf-8')).toBe(text)
    expect(await listing()).toEqual(['saved-pieces.json'])
  })

  it('reports a failed write, keeps the old file, and can save again afterwards', async () => {
    const store = createSavedPiecesStore(dir, true)
    await store.change(put('a', 1000))
    await fs.mkdir(at('saved-pieces.json.tmp'))
    expect(await store.change(put('b', 1100))).toMatchObject({ status: 'failed' })
    expect(namesOf(await store.read())).toEqual(['Kast'])
    await fs.rmdir(at('saved-pieces.json.tmp'))
    expect(namesOf(await store.change(put('b', 1100)))).toEqual(['Kast (2)', 'Kast'])
  })

  it('reports a file it cannot read without writing over it', async () => {
    await fs.mkdir(at('saved-pieces.json'))
    const store = createSavedPiecesStore(dir, true)
    expect(await store.read()).toMatchObject({ status: 'failed' })
    expect(await store.change(put('a', 1000))).toMatchObject({ status: 'failed' })
    expect(await listing()).toEqual(['saved-pieces.json'])
  })

  it('refuses a change that would make the file unreadable', async () => {
    const store = createSavedPiecesStore(dir, true)
    expect(await store.change(put('a', 9000))).toMatchObject({ status: 'failed' })
    expect(await store.change({ type: 'clear' })).toMatchObject({ status: 'failed' })
    expect(await listing()).toEqual([])
  })
})
