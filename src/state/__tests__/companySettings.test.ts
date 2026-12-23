import { describe, expect, it } from 'vitest'
import { createEmptySettings, type CompanySettings } from '@core/companySettings'
import {
  createCompanySettingsState,
  type CompanySettingsAnswer,
  type CompanySettingsPort
} from '@state/companySettings'

const named = (name: string) => (settings: CompanySettings): CompanySettings => ({
  ...settings,
  company: { ...settings.company, name }
})
const ready = (settings = createEmptySettings(), damagedPath: string | null = null): CompanySettingsAnswer => ({
  status: 'ready',
  settings,
  damagedPath
})
const failed = (message: string, damagedPath: string | null = null): CompanySettingsAnswer => ({
  status: 'failed',
  message,
  damagedPath
})

async function opened(write: CompanySettingsPort['write']) {
  const written: CompanySettings[] = []
  const store = createCompanySettingsState({
    read: async () => ready(),
    write: (settings) => {
      written.push(settings)
      return write(settings)
    }
  })
  await store.getState().read()
  return { store, written }
}

describe('company settings in the app', () => {
  it('shows a change at once and writes it', async () => {
    const { store, written } = await opened(async (settings) => ready(settings))
    const saving = store.getState().change(named('Voorbeeldbedrijf'))
    expect(store.getState().settings.company.name).toBe('Voorbeeldbedrijf')
    expect(await saving).toBe(true)
    expect(written.map(({ company }) => company.name)).toEqual(['Voorbeeldbedrijf'])
  })

  it('writes nothing when nothing changed', async () => {
    const { store, written } = await opened(async (settings) => ready(settings))
    expect(await store.getState().change((settings) => settings)).toBe(true)
    expect(written).toEqual([])
  })

  it.each<CompanySettingsAnswer>([{ status: 'newer' }, failed('EBUSY: locked')])(
    'changes nothing while the file is $status',
    async (answer) => {
      let writes = 0
      const store = createCompanySettingsState({
        read: async () => answer,
        write: async (settings) => {
          writes += 1
          return ready(settings)
        }
      })
      expect(await store.getState().change(named('Voorbeeldbedrijf'))).toBe(false)
      await store.getState().read()
      expect(store.getState().status).toBe(answer.status)
      expect(await store.getState().change(named('Voorbeeldbedrijf'))).toBe(false)
      expect(store.getState().settings).toEqual(createEmptySettings())
      expect(writes).toBe(0)
    }
  )

  it('can be read again after a failed read', async () => {
    const answers = [failed('EBUSY: locked'), ready(named('Voorbeeldbedrijf')(createEmptySettings()))]
    const store = createCompanySettingsState({ read: async () => answers.shift()!, write: async () => ready() })
    await store.getState().read()
    await store.getState().read()
    expect(store.getState()).toMatchObject({ status: 'ready', settings: { company: { name: 'Voorbeeldbedrijf' } } })
  })

  it('keeps what was typed when saving fails, and saves all of it with the next change', async () => {
    let broken = true
    const { store, written } = await opened(async (settings) => (broken ? Promise.reject(new Error('ENOSPC: full')) : ready(settings)))
    expect(await store.getState().change(named('Voorbeeldbedrijf'))).toBe(false)
    expect(store.getState()).toMatchObject({
      status: 'ready',
      saveError: 'ENOSPC: full',
      settings: { company: { name: 'Voorbeeldbedrijf' } }
    })
    broken = false
    expect(await store.getState().change((settings) => ({ ...settings, lastQuoteNumber: '2026-001' }))).toBe(true)
    expect(store.getState().saveError).toBeNull()
    expect(written.at(-1)).toMatchObject({ company: { name: 'Voorbeeldbedrijf' }, lastQuoteNumber: '2026-001' })
  })

  it('reports no error when a later change was saved', async () => {
    let failFirst: (answer: CompanySettingsAnswer) => void = () => undefined
    let calls = 0
    const { store } = await opened((settings) => {
      calls += 1
      return calls === 1
        ? new Promise((resolve) => {
            failFirst = resolve
          })
        : Promise.resolve(ready(settings))
    })
    const first = store.getState().change(named('Voorbeeld'))
    await store.getState().change(named('Voorbeeldbedrijf'))
    failFirst(failed('EBUSY: locked'))
    expect(await first).toBe(false)
    expect(store.getState().saveError).toBeNull()
  })

  it('stops editing when the file turns out to be newer', async () => {
    const { store } = await opened(async () => ({ status: 'newer' }))
    expect(await store.getState().change(named('Voorbeeldbedrijf'))).toBe(false)
    expect(store.getState().status).toBe('newer')
  })

  it.each([ready(createEmptySettings(), 'C:/damaged.json'), failed('EBUSY: locked', 'C:/damaged.json')])(
    'names the damaged file found by a $status read or write until it is dismissed',
    async (answer) => {
      const atRead = createCompanySettingsState({ read: async () => answer, write: async () => ready() })
      await atRead.getState().read()
      const { store: atWrite } = await opened(async () => answer)
      await atWrite.getState().change(named('Voorbeeldbedrijf'))
      for (const store of [atRead, atWrite]) {
        expect(store.getState().damagedPath).toBe('C:/damaged.json')
        store.getState().dismissDamaged()
        expect(store.getState().damagedPath).toBeNull()
      }
    }
  )
})
