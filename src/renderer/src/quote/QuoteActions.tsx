import type { ReactElement } from 'react'
import { lastVersion } from '@core/customerQuote/versions'
import { QUOTE_LIMITS } from '@core/customerQuote/types'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { runFlow } from '../project/flow'
import { useProjectCommands } from '../project/useProjectCommands'
import { useCustomerFigures } from './QuoteOutcomeContext'
import { closePreview, openSavedPdf, previewQuote, saveQuotePdf, useQuoteWork } from './quoteWork'

function SavedActions(): ReactElement {
  const t = useT()
  const quote = useAppStore((state) => state.quote)
  const startQuoteVersion = useAppStore((state) => state.startQuoteVersion)
  const savedHere = useQuoteWork((state) => state.savedHere)
  const saved = lastVersion(quote)
  return (
    <>
      {saved !== null && saved === savedHere && (
        <button type="button" className="button" onClick={() => void openSavedPdf()}>
          {t('quote.openPdf')}
        </button>
      )}
      <button
        type="button"
        className="button"
        disabled={quote.versions.length >= QUOTE_LIMITS.versions}
        onClick={startQuoteVersion}
      >
        {t('quote.newVersion')}
      </button>
    </>
  )
}

export function QuoteActions(): ReactElement {
  const t = useT()
  const editing = useAppStore((state) => state.quote.editing)
  const { busy, preview } = useQuoteWork()
  const { canSave } = useCustomerFigures()
  const { save } = useProjectCommands()
  const ready = canSave && !busy
  return (
    <div className="price-stage__actions">
      {!editing ? (
        <SavedActions />
      ) : (
        <>
          {preview === null ? (
            <button type="button" className="button" disabled={!ready} onClick={() => void runFlow(previewQuote)}>
              {t('quote.preview')}
            </button>
          ) : (
            <button type="button" className="button" disabled={busy} onClick={closePreview}>
              {t('quote.back')}
            </button>
          )}
          <button
            type="button"
            className="button button--primary"
            disabled={!ready}
            onClick={() => void runFlow(() => saveQuotePdf(save))}
          >
            {t('quote.savePdf')}
          </button>
        </>
      )}
    </div>
  )
}
