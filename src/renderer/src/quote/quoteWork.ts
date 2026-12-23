import { create } from 'zustand'
import type { CompanySettings } from '@core/companySettings'
import { dayOf } from '@core/customerQuote/days'
import { quoteOutcome } from '@core/customerQuote/outcome'
import type { ProjectQuote, QuoteVersion } from '@core/customerQuote/types'
import { latestNumber, newVersion, quoteFileName } from '@core/customerQuote/versions'
import type { PriceDatabase } from '@core/materials'
import type { SceneDesign } from '@core/scene'
import { useAppStore } from '@state/store'
import { translateNow } from '../i18n'
import { QUOTE_FILE_WORDS } from '../i18n/quote'
import { companySettings } from '../settings/companySettings'
import { quoteNames } from './quoteNames'
import { renderQuoteDocument } from './renderQuoteDocument'
import { saveInOrder, type FinishedPdf, type Made, type SaveOutcome } from './saveRoute'
import { numberAndDate } from './stamp'

interface Sources {
  readonly day: string
  readonly scene: SceneDesign
  readonly quote: ProjectQuote
  readonly priceDb: PriceDatabase | null
  readonly settings: CompanySettings | null
}

interface MadeQuote extends FinishedPdf {
  readonly url: string
  readonly sources: Sources
}

export type QuoteResult = SaveOutcome | { readonly status: 'open-failed'; readonly message: string }

interface QuoteWork {
  readonly busy: boolean
  readonly preview: MadeQuote | null
  readonly result: { readonly what: QuoteResult; readonly quote: ProjectQuote } | null
  readonly savedHere: QuoteVersion | null
}

export const useQuoteWork = create<QuoteWork>(() => ({ busy: false, preview: null, result: null, savedHere: null }))

function sourcesNow(): Sources {
  const { scene, quote, priceDb } = useAppStore.getState()
  const { status, settings } = companySettings.getState()
  return { day: dayOf(new Date()), scene, quote, priceDb, settings: status === 'ready' ? settings : null }
}

function isCurrent(sources: Sources): boolean {
  const now = sourcesNow()
  return (
    now.day === sources.day &&
    now.scene === sources.scene &&
    now.quote === sources.quote &&
    now.priceDb === sources.priceDb &&
    now.settings === sources.settings
  )
}

function closeStalePreview(): void {
  const { preview } = useQuoteWork.getState()
  if (preview !== null && !isCurrent(preview.sources)) {
    useQuoteWork.setState({ preview: null })
  }
}

useAppStore.subscribe(closeStalePreview)
companySettings.subscribe(closeStalePreview)

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

async function make(): Promise<Made<MadeQuote>> {
  const sources = sourcesNow()
  const { scene, quote, priceDb, settings } = sources
  const { customer, block, concept } = quoteOutcome(scene, priceDb, quote, settings, quoteNames)
  if (settings === null || customer === null || block !== null || !quote.editing) {
    return { status: 'blocked' }
  }
  const now = new Date()
  const version = newVersion(quote, customer, scene, {
    ...numberAndDate(quote, settings, now),
    validDays: settings.pricing.validDays,
    savedAt: now.toISOString(),
    concept: concept !== null
  })
  const { savedAt, designPrint, ...shown } = version
  const { company, texts } = settings
  try {
    const pdf = await renderQuoteDocument({ company, texts, quote: shown, scene })
    if (pdf.status === 'failed') {
      return { status: 'render-failed', message: pdf.message }
    }
    return isCurrent(sources)
      ? { status: 'made', pdf: { key: pdf.key, url: pdf.url, version, sources } }
      : { status: 'changed' }
  } catch (error) {
    return { status: 'render-failed', message: messageOf(error) }
  }
}

function show(what: QuoteResult | null): void {
  const { quote } = useAppStore.getState()
  useQuoteWork.setState({ result: what === null ? null : { what, quote } })
}

async function whileBusy(work: () => Promise<void>): Promise<void> {
  useQuoteWork.setState({ busy: true, result: null })
  try {
    await work()
  } finally {
    useQuoteWork.setState({ busy: false })
  }
}

export function previewQuote(): Promise<void> {
  return whileBusy(async () => {
    const made = await make()
    if (made.status === 'made') {
      useQuoteWork.setState({ preview: made.pdf })
    } else {
      show(made)
    }
  })
}

export function closePreview(): void {
  useQuoteWork.setState({ preview: null })
}

function keepNumber({ version, sources }: MadeQuote): Promise<boolean> {
  const previous = sources.quote.versions.at(-1)
  return previous?.number === version.number
    ? Promise.resolve(true)
    : companySettings.getState().change((settings) => ({
        ...settings,
        lastQuoteNumber: latestNumber(settings.lastQuoteNumber, version.number)
      }))
}

export function saveQuotePdf(saveProject: () => Promise<boolean>): Promise<void> {
  return whileBusy(async () => {
    const outcome = await saveInOrder<MadeQuote>({
      settingsStored: () => {
        const { saveError, change } = companySettings.getState()
        return saveError === null ? Promise.resolve(true) : change((settings) => ({ ...settings }))
      },
      projectHasFile: () => useAppStore.getState().project.path !== null,
      saveProject,
      make: () => {
        const { preview } = useQuoteWork.getState()
        return preview !== null && isCurrent(preview.sources)
          ? Promise.resolve({ status: 'made', pdf: preview })
          : make()
      },
      writePdf: ({ key, version }) =>
        window.api.saveQuote({
          key,
          suggestedName: quoteFileName(version, QUOTE_FILE_WORDS),
          filterName: translateNow('cutlist.pdfFilter')
        }),
      record: ({ version }) => {
        const saved = { ...version, savedAt: new Date().toISOString() }
        useAppStore.getState().recordQuoteVersion(saved)
        useQuoteWork.setState({ savedHere: saved, preview: null })
      },
      keepNumber
    })
    show(outcome)
  })
}

export async function openSavedPdf(): Promise<void> {
  const message = await window.api.openSavedQuote().catch(messageOf)
  show(message === '' ? null : { status: 'open-failed', message })
}
