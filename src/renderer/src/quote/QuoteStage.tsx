import type { ReactElement } from 'react'
import type { ProjectQuote, QuoteVersion } from '@core/customerQuote/types'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { formatDate } from '../format'
import { changeNote } from './figures'
import { QuoteLines } from './QuoteLines'
import { BlockNotice, ConceptNotice, ResultNotice } from './QuoteNotices'
import { useCustomerFigures, useQuoteOutcome } from './QuoteOutcomeContext'
import { QuotePreview } from './QuotePreview'
import { useQuoteWork } from './quoteWork'
import { formatCents, formatDay, withValues } from './words'
import './quote.css'

function SavedNotice({ version }: { readonly version: QuoteVersion }): ReactElement {
  const t = useT()
  const language = useAppStore((state) => state.language)
  const customerView = useAppStore((state) => state.customerView)
  const note = changeNote(useCustomerFigures(), customerView)
  return (
    <div className="quote-notice" role="status">
      <p className="quote-notice__title">
        {withValues(t('quote.savedOn'), {
          date: formatDate(new Date(version.savedAt), language),
          amount: formatCents(version.inclCents)
        })}
      </p>
      {note !== null && (
        <p>{'cents' in note ? withValues(t(note.key), { amount: formatCents(note.cents) }) : t(note.key)}</p>
      )}
    </div>
  )
}

function EarlierVersions({ versions }: { readonly versions: readonly QuoteVersion[] }): ReactElement | null {
  const t = useT()
  const language = useAppStore((state) => state.language)
  return versions.length === 0 ? null : (
    <section aria-labelledby="quote-versions">
      <h3 id="quote-versions" className="breakdown__subtitle">
        {t('quote.versions')}
      </h3>
      <ul className="quote-versions">
        {[...versions].reverse().map((version) => (
          <li key={version.version}>
            <span>{formatDay(version.date, language)}</span>
            <span className="quote-versions__number">
              {version.number}, {withValues(t('quote.version'), { n: String(version.version) })}
              {version.concept && `, ${t('quote.isConcept')}`}
            </span>
            <span className="quote-versions__amount">{formatCents(version.inclCents)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function CheckNotice({ quote }: { readonly quote: ProjectQuote }): ReactElement | null {
  const t = useT()
  const saved = quote.versions.at(-1)
  const { installation, extras } = quote
  const free = [
    ...(installation.type === 'amount' && installation.cents === 0 ? [t('quote.installation')] : []),
    ...extras
      .filter(({ cents, description }) => cents === 0 && description !== '')
      .map(({ description }) => description)
  ]
  const checks = [
    ...(quote.customer.name.trim() === '' ? [t('quote.check.noName')] : []),
    ...(free.length === 0 ? [] : [withValues(t('quote.check.free'), { names: free.join(', ') })])
  ]
  if (saved === undefined && checks.length === 0) {
    return null
  }
  return (
    <div className="quote-notice" role="status">
      {saved !== undefined && (
        <p>
          {withValues(t('quote.check.version'), {
            n: String(saved.version + 1),
            clear: t('quote.clear')
          })}
        </p>
      )}
      {checks.map((check) => (
        <p key={check}>{check}</p>
      ))}
    </div>
  )
}

export function QuoteStage(): ReactElement {
  const t = useT()
  const preview = useQuoteWork((state) => state.preview)
  const quote = useAppStore((state) => state.quote)
  const customerView = useAppStore((state) => state.customerView)
  const outcome = useQuoteOutcome()
  const { now, saved, concept } = useCustomerFigures()
  const locked = quote.editing ? null : saved
  const amounts = locked ?? now
  const isConcept = locked === null ? concept : locked.concept

  if (preview !== null) {
    return (
      <>
        <ResultNotice />
        <QuotePreview key={preview.url} url={preview.url} />
      </>
    )
  }
  return (
    <section className="quote-sheet" aria-label={t('quote.title')}>
      <ResultNotice />
      {locked !== null && <SavedNotice version={locked} />}
      {outcome !== null && outcome.block !== null && (quote.editing || outcome.block.kind !== 'nameless-extra') && (
        <BlockNotice block={outcome.block} />
      )}
      {customerView && quote.editing && quote.extras.some(({ description }) => description === '') && (
        <p className="quote-notice">{t('quote.namelessExtra')}</p>
      )}
      {!customerView && quote.editing && outcome !== null && <CheckNotice quote={quote} />}
      {amounts !== null && <QuoteLines amounts={amounts} />}
      {amounts === null && customerView && <p className="note">{t('customerView.notAvailable')}</p>}
      {isConcept &&
        (locked === null && outcome !== null && outcome.concept !== null ? (
          <ConceptNotice reasons={outcome.concept} />
        ) : (
          <p className="quote-notice">
            {t(outcome !== null && outcome.buildUp !== null && outcome.concept === null ? 'quote.conceptReady' : 'quote.conceptCustomer')}
          </p>
        ))}
      {!customerView && <EarlierVersions versions={locked === null ? quote.versions : quote.versions.slice(0, -1)} />}
    </section>
  )
}
