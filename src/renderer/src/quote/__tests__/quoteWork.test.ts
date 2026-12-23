import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { QuoteSaveRequest } from '../../../../preload/api'
import { useAppStore } from '@state/store'
import { FILLED_SETTINGS, kitchenQuote, kitchenScene, QUOTE_PRICES } from '../../../../core/__tests__/quoteFixtures'
import { companySettings } from '../../settings/companySettings'
import { openSavedPdf, previewQuote, saveQuotePdf, useQuoteWork } from '../quoteWork'
import { renderQuoteDocument, type QuoteDocumentRequest } from '../renderQuoteDocument'

vi.mock('../renderQuoteDocument', () => ({ renderQuoteDocument: vi.fn() }))

const render = vi.mocked(renderQuoteDocument)
const saveQuote = vi.fn()
const openSavedQuote = vi.fn()
const saveProject = vi.fn(async () => true)
const state = (): ReturnType<typeof useAppStore.getState> => useAppStore.getState()
const work = (): ReturnType<typeof useQuoteWork.getState> => useQuoteWork.getState()

beforeEach(() => {
  vi.stubGlobal('window', {
    api: { saveQuote, openSavedQuote, writeCompanySettings: async () => ({ status: 'ready', settings: FILLED_SETTINGS, damagedPath: null }) }
  })
  useAppStore.setState(useAppStore.getInitialState(), true)
  useAppStore.setState({ scene: kitchenScene(), quote: kitchenQuote(), priceDb: QUOTE_PRICES, materialsState: 'ready' })
  useAppStore.setState({ project: { ...state().project, path: 'C:\\k\\Keuken.mebo' } })
  companySettings.setState({ status: 'ready', settings: { ...FILLED_SETTINGS, lastQuoteNumber: '2026-013' } })
  useQuoteWork.setState(useQuoteWork.getInitialState(), true)
  let count = 0
  render.mockReset().mockImplementation(async () => {
    count += 1
    return { status: 'ready', key: `k${count}`, url: `mebo-quote://preview/k${count}.pdf` }
  })
  saveQuote.mockReset().mockImplementation(async ({ suggestedName }: QuoteSaveRequest) => ({ status: 'done', fileName: `${suggestedName}.pdf` }))
  openSavedQuote.mockReset().mockResolvedValue('')
  saveProject.mockClear()
})

const document = (): QuoteDocumentRequest => render.mock.calls[0][0]

describe('the preview', () => {
  it('is exactly what is saved', async () => {
    state().updateQuote({ date: '2026-12-23' })
    await previewQuote()
    expect(work().preview?.key).toBe('k1')
    await saveQuotePdf(saveProject)
    expect(render).toHaveBeenCalledTimes(1)
    expect(saveQuote).toHaveBeenCalledWith({ key: 'k1', suggestedName: 'Offerte 2026-014 - Testklant', filterName: 'PDF-bestand' })
    const [version] = state().quote.versions
    expect(version).toMatchObject(document().quote)
    expect(version.inclCents).toBe(241395)
    expect(companySettings.getState().settings.lastQuoteNumber).toBe('2026-014')
    expect(work()).toMatchObject({ preview: null, busy: false, result: { what: { status: 'saved' } } })
  })

  it.each([
    ['the quote', () => state().updateQuote({ title: 'Anders' })],
    ['the design', () => useAppStore.setState({ scene: { ...state().scene } })],
    ['the prices', () => useAppStore.setState({ priceDb: { ...QUOTE_PRICES } })],
    ['the settings', () => companySettings.setState({ settings: { ...FILLED_SETTINGS } })]
  ])('closes when %s changes', async (_what, change) => {
    await previewQuote()
    change()
    expect(work().preview).toBeNull()
  })

  it('gives the document no internal number', async () => {
    await previewQuote()
    expect(Object.keys(document()).sort()).toEqual(['company', 'quote', 'scene', 'texts'])
    expect(JSON.stringify(document().quote)).not.toMatch(/arkup|hundredths|costCents|feeCents|48000/)
  })
})

describe('saving', () => {
  it('is refused when something changed while the PDF was made', async () => {
    render.mockImplementation(async () => {
      state().updateQuote({ title: 'Anders' })
      return { status: 'ready', key: 'k', url: 'u' }
    })
    await saveQuotePdf(saveProject)
    expect(work().result?.what).toEqual({ status: 'changed' })
    expect(saveQuote).not.toHaveBeenCalled()
  })

  it('changes nothing when the PDF is cancelled, and keeps the preview', async () => {
    saveQuote.mockResolvedValue({ status: 'cancelled' })
    await previewQuote()
    const { quote } = state()
    await saveQuotePdf(saveProject)
    expect(state().quote).toBe(quote)
    expect(work().preview?.key).toBe('k1')
    expect(companySettings.getState().settings.lastQuoteNumber).toBe('2026-013')
    expect(saveProject).not.toHaveBeenCalled()
  })

  it('keeps the last number when a second version has the same number', async () => {
    await saveQuotePdf(saveProject)
    companySettings.setState({ settings: { ...FILLED_SETTINGS, lastQuoteNumber: '2026-020' } })
    state().startQuoteVersion()
    await saveQuotePdf(saveProject)
    expect(state().quote.versions.map(({ number, version }) => [number, version])).toEqual([['2026-014', 1], ['2026-014', 2]])
    expect(saveQuote.mock.lastCall?.[0].suggestedName).toBe('Offerte 2026-014 - Testklant - versie 2')
    expect(companySettings.getState().settings.lastQuoteNumber).toBe('2026-020')
    state().startQuoteVersion()
    state().updateQuote({ number: '2026-021' })
    await saveQuotePdf(saveProject)
    expect(companySettings.getState().settings.lastQuoteNumber).toBe('2026-021')
  })

  it('tells why the document could not be made', async () => {
    render.mockRejectedValue(new Error('leeg beeld'))
    await saveQuotePdf(saveProject)
    expect(work().result?.what).toEqual({ status: 'render-failed', message: 'leeg beeld' })
    expect(work().busy).toBe(false)
  })

  it('makes nothing for a locked quote', async () => {
    await saveQuotePdf(saveProject)
    await saveQuotePdf(saveProject)
    expect(state().quote.versions).toHaveLength(1)
    expect(work().result?.what).toEqual({ status: 'blocked' })
  })

  it('shows why a saved PDF does not open', async () => {
    openSavedQuote.mockResolvedValue('weg')
    await openSavedPdf()
    expect(work().result?.what).toEqual({ status: 'open-failed', message: 'weg' })
  })
})
