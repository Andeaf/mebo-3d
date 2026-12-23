import { beforeEach, describe, expect, it } from 'vitest'
import { createEmptyQuote, type QuoteVersion } from '@core/customerQuote/types'
import { isProjectDirty, useAppStore } from '@state/store'

const state = (): ReturnType<typeof useAppStore.getState> => useAppStore.getState()
const customer = { name: 'Testklant', address: '', email: '' }
const VERSION: QuoteVersion = {
  version: 1,
  savedAt: '2026-12-23T10:00:00.000Z',
  concept: false,
  number: '2026-001',
  date: '2026-12-23',
  validUntil: '2027-01-22',
  customer,
  title: '',
  note: '',
  presentation: 'per-line',
  lines: [{ key: 'cab-1', name: 'Onderkast', size: '', material: '', cents: 1000 }],
  notIncluded: [],
  exclCents: 1000,
  btwBasisPoints: 2100,
  btwCents: 210,
  inclCents: 1210,
  designPrint: 'x'
}

beforeEach(() => useAppStore.setState(useAppStore.getInitialState(), true))

describe('undo on the quote tab', () => {
  it('leaves the design alone, because the design is not in view there', () => {
    state().addCabinet('base-cabinet')
    const { scene } = state()
    state().setStep('price')
    state().undo()
    expect(state().scene).toBe(scene)
    state().setPriceTab('build-up')
    state().undo()
    expect(state().scene.cabinets).toHaveLength(0)
    state().setPriceTab('quote')
    state().redo()
    expect(state().scene.cabinets).toHaveLength(0)
  })
})

describe('a new version', () => {
  it('starts with the date of today, not with a typed date of the last version', () => {
    state().updateQuote({ customer, date: '2026-01-05' })
    state().recordQuoteVersion(VERSION)
    state().startQuoteVersion()
    expect(state().quote).toMatchObject({ date: null, editing: true })
  })
})

describe('the quote in the store', () => {
  it('makes the project unsaved, and clean again when the old value is typed back', () => {
    state().updateQuote({ customer })
    expect(isProjectDirty(state())).toBe(true)
    state().updateQuote({ customer: createEmptyQuote().customer })
    expect(isProjectDirty(state())).toBe(false)
  })

  it('is not touched by undo and redo', () => {
    state().addCabinet('base-cabinet')
    state().updateQuote({ customer })
    state().recordQuoteVersion(VERSION)
    const { quote } = state()
    state().undo()
    expect(state().quote).toBe(quote)
    state().redo()
    expect(state().quote).toBe(quote)
  })

  it('is locked after saving, until a new version is started', () => {
    state().recordQuoteVersion(VERSION)
    state().updateQuote({ title: 'Anders' })
    expect(state().quote).toMatchObject({ title: '', editing: false, number: '2026-001' })
    state().startQuoteVersion()
    state().updateQuote({ title: 'Anders' })
    expect(state().quote).toMatchObject({ title: 'Anders', editing: true, versions: [VERSION] })
  })

  it('starts empty in a new project', () => {
    state().updateQuote({ customer })
    state().resetProject()
    expect(state().quote).toEqual(createEmptyQuote())
    expect(isProjectDirty(state())).toBe(false)
  })

  it('stays unsaved when it changed while the file was written', () => {
    const written = { scene: state().scene, quote: state().quote }
    state().updateQuote({ customer })
    state().markProjectSaved('C:\\k\\Keuken.mebo', '2026-12-23T10:00:00.000Z', written)
    expect(isProjectDirty(state())).toBe(true)
  })
})

describe('customer view', () => {
  it('closes the settings and every internal tab, and keeps them closed', () => {
    state().setPriceTab('build-up')
    state().setSettingsOpen(true)
    state().setCustomerView(true)
    expect(state()).toMatchObject({ settingsOpen: false, priceTab: 'quote' })
    state().setPriceTab('cut-list')
    state().setSettingsOpen(true)
    expect(state()).toMatchObject({ settingsOpen: false, priceTab: 'quote' })
    state().setCustomerView(false)
    state().setPriceTab('cut-list')
    expect(state().priceTab).toBe('cut-list')
  })
})
