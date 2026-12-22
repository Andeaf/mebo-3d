import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRecoveryStore } from '../recovery'
import { recoveryFileNames } from '../recoveryFiles'

let dir: string

async function listing(): Promise<string[]> {
  return (await fs.readdir(dir)).sort()
}

beforeEach(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), 'mebo-recovery-'))
})

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true })
})

describe('recovery store', () => {
  it('uses different files for the installed app and a development run', async () => {
    await createRecoveryStore(dir, true).write('installed')
    await createRecoveryStore(dir, false).write('dev')
    expect(await listing()).toEqual(['recovery-dev.json', 'recovery.json'])
    await createRecoveryStore(dir, false).remove()
    expect(await listing()).toEqual(['recovery.json'])
  })

  it('reads none, then what was written, and leaves no temporary file', async () => {
    const store = createRecoveryStore(dir, true)
    expect(await store.read()).toEqual({ status: 'none' })
    expect(await store.write('one')).toEqual({ ok: true })
    expect(await store.write('two')).toEqual({ ok: true })
    expect(await store.read()).toEqual({ status: 'found', text: 'two' })
    expect(await listing()).toEqual(['recovery.json'])
  })

  it('never brings the file back when a remove follows writes that are still running', async () => {
    const store = createRecoveryStore(dir, true)
    const big = 'x'.repeat(2_000_000)
    void store.write(big)
    void store.write(big)
    void store.remove()
    expect(store.isIdle()).toBe(false)
    await store.whenIdle()
    expect(store.isIdle()).toBe(true)
    expect(await listing()).toEqual([])
  })

  it('removes a temporary file left by a crash, and removing nothing is fine', async () => {
    await fs.writeFile(join(dir, 'recovery.json.tmp'), 'half')
    const store = createRecoveryStore(dir, true)
    expect(await store.remove()).toEqual({ ok: true })
    expect(await store.remove()).toEqual({ ok: true })
    expect(await listing()).toEqual([])
  })

  it('moves a damaged file aside, byte for byte, over an older one', async () => {
    const { recovery, damaged } = recoveryFileNames(true)
    await fs.writeFile(join(dir, damaged), 'older')
    await fs.writeFile(join(dir, recovery), '{ half')
    const store = createRecoveryStore(dir, true)
    expect(await store.setAside()).toEqual({ ok: true, path: join(dir, damaged) })
    expect(await listing()).toEqual([damaged])
    expect(await fs.readFile(join(dir, damaged), 'utf-8')).toBe('{ half')
  })

  it('reports a file it cannot read, and still moves it aside', async () => {
    await fs.mkdir(join(dir, 'recovery.json'))
    const store = createRecoveryStore(dir, true)
    expect((await store.read()).status).toBe('unreadable')
    expect((await store.setAside()).ok).toBe(true)
    expect(await listing()).toEqual(['recovery-damaged.json'])
  })

  it('neither overwrites nor deletes a damaged file it could not move, until it can', async () => {
    const { recovery, damaged } = recoveryFileNames(true)
    await fs.writeFile(join(dir, recovery), '{ half')
    await fs.mkdir(join(dir, damaged, 'inside'), { recursive: true })
    const store = createRecoveryStore(dir, true)
    expect(await store.setAside()).toMatchObject({ ok: false, path: join(dir, recovery) })
    expect((await store.write('new')).ok).toBe(false)
    expect((await store.remove()).ok).toBe(false)
    expect(await fs.readFile(join(dir, recovery), 'utf-8')).toBe('{ half')
    await fs.rm(join(dir, damaged), { recursive: true })
    expect((await store.write('new')).ok).toBe(true)
    expect(await fs.readFile(join(dir, damaged), 'utf-8')).toBe('{ half')
    expect(await fs.readFile(join(dir, recovery), 'utf-8')).toBe('new')
  })

  it('reports a write that fails instead of throwing', async () => {
    const result = await createRecoveryStore(join(dir, 'missing'), true).write('text')
    expect(result.ok).toBe(false)
  })
})
