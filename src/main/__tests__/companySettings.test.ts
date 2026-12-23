import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEmptySettings, serializeCompanySettings, type CompanySettings } from '../../core/companySettings'
import { createCompanySettingsStore } from '../companySettings'

const FILE = 'company-settings.json'
let folder = ''

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'mebo-company-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

const filled: CompanySettings = {
  ...createEmptySettings(),
  company: { ...createEmptySettings().company, name: 'Voorbeeldbedrijf' },
  lastQuoteNumber: '2026-014'
}
const raw = (settings: CompanySettings): unknown => JSON.parse(serializeCompanySettings(settings))

describe('company-settings.json', () => {
  it('starts empty without writing anything', async () => {
    const answer = await createCompanySettingsStore(folder, true).read()
    expect(answer).toEqual({ status: 'ready', settings: createEmptySettings(), damagedPath: null })
    expect(readdirSync(folder)).toEqual([])
  })

  it('keeps what was written, in one file without leftovers', async () => {
    const store = createCompanySettingsStore(folder, true)
    await Promise.all([store.write(raw(createEmptySettings())), store.write(raw(filled))])
    expect(await createCompanySettingsStore(folder, true).read()).toMatchObject({ settings: filled })
    expect(readdirSync(folder)).toEqual([FILE])
  })

  it('refuses a wrong value and leaves the file alone', async () => {
    const store = createCompanySettingsStore(folder, true)
    await store.write(raw(filled))
    const before = readFileSync(join(folder, FILE), 'utf-8')
    const wrong = { ...filled, pricing: { ...filled.pricing, boardMarkup: 100_001 } }
    expect(await store.write(raw(wrong))).toMatchObject({ status: 'failed' })
    expect(readFileSync(join(folder, FILE), 'utf-8')).toBe(before)
  })

  it('sets a damaged file aside and starts empty', async () => {
    writeFileSync(join(folder, FILE), '{ half')
    const answer = await createCompanySettingsStore(folder, true).read()
    expect(answer).toMatchObject({ status: 'ready', settings: createEmptySettings() })
    expect(readFileSync(join(folder, 'company-settings-damaged.json'), 'utf-8')).toBe('{ half')
  })

  it('leaves a newer file alone, also when something is saved', async () => {
    const newer = JSON.stringify({ settingsVersion: 2, future: true })
    writeFileSync(join(folder, FILE), newer)
    const store = createCompanySettingsStore(folder, true)
    expect(await store.read()).toEqual({ status: 'newer' })
    expect(await store.write(raw(filled))).toEqual({ status: 'newer' })
    expect(readFileSync(join(folder, FILE), 'utf-8')).toBe(newer)
  })

  it('reads the old file when a write stopped before the rename', async () => {
    const store = createCompanySettingsStore(folder, true)
    await store.write(raw(filled))
    writeFileSync(join(folder, `${FILE}.tmp`), '{ half')
    expect(await store.read()).toMatchObject({ status: 'ready', settings: filled })
  })

  it('keeps the development file apart', async () => {
    await createCompanySettingsStore(folder, false).write(raw(filled))
    expect(readdirSync(folder)).toEqual(['company-settings-dev.json'])
  })
})
