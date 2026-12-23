import { useMemo, useState, type ReactElement } from 'react'
import { drawnAppliances } from '@core/customerQuote/buildUp'
import { dayAsText, dayFromText } from '@core/customerQuote/days'
import {
  PRESENTATIONS,
  QUOTE_LIMITS,
  type ExtraLine,
  type Installation,
  type ProjectQuote,
  type QuoteCustomer
} from '@core/customerQuote/types'
import { useAppStore, type QuotePatch } from '@state/store'
import { useT } from '../i18n'
import { Segmented } from '../panels/Segmented'
import { useCompanySettings } from '../settings/companySettings'
import { applianceTicks, withSupplied } from './appliances'
import { ClearQuoteDialog } from './ClearQuoteDialog'
import { addExtra, putExtraBack, removeExtra, type RemovedExtra } from './extras'
import { HundredthsEntry } from './HundredthsEntry'
import { useQuoteWork } from './quoteWork'
import { numberAndDate } from './stamp'
import { TextEntry } from './TextEntry'
import { withValues } from './words'
import './quote.css'

const INSTALLATIONS: readonly Installation[] = [
  { type: 'none' },
  { type: 'hours', hundredths: 0 },
  { type: 'amount', cents: 0 }
]

type Edit = (patch: (quote: ProjectQuote) => QuotePatch) => void

const edit: Edit = (patch) => {
  const { quote, updateQuote } = useAppStore.getState()
  updateQuote(patch(quote))
}

const editCustomer = (patch: Partial<QuoteCustomer>): void =>
  edit(({ customer }) => ({ customer: { ...customer, ...patch } }))

function CustomerFields({ customer }: { readonly customer: QuoteCustomer }): ReactElement {
  const t = useT()
  return (
    <>
      <h2 className="step__title">{t('quote.customer')}</h2>
      <TextEntry
        id="quote-name"
        label={t('quote.name')}
        value={customer.name}
        maxLength={QUOTE_LIMITS.name}
        onChange={(name) => editCustomer({ name })}
      />
      <TextEntry
        id="quote-address"
        label={t('quote.address')}
        value={customer.address}
        maxLength={QUOTE_LIMITS.address}
        rows={2}
        onChange={(address) => editCustomer({ address })}
      />
      <TextEntry
        id="quote-email"
        label={t('quote.email')}
        value={customer.email}
        maxLength={QUOTE_LIMITS.email}
        onChange={(email) => editCustomer({ email })}
      />
    </>
  )
}

function NumberAndDateFields({ quote }: { readonly quote: ProjectQuote }): ReactElement {
  const t = useT()
  const settings = useCompanySettings((state) => (state.status === 'ready' ? state.settings : null))
  const { number, date } = numberAndDate(quote, settings, new Date())
  return (
    <>
      <TextEntry
        id="quote-number"
        label={t('quote.number')}
        value={number}
        maxLength={QUOTE_LIMITS.number}
        onChange={(typed) => edit(() => ({ number: typed === '' ? null : typed }))}
      />
      <TextEntry
        id="quote-date"
        label={t('quote.date')}
        value={dayAsText(date)}
        maxLength={20}
        onChange={(typed) => {
          const day = typed === '' ? null : dayFromText(typed)
          if (typed === '' || day !== null) {
            edit(() => ({ date: day }))
          }
        }}
      />
    </>
  )
}

function TextFields({ quote }: { readonly quote: ProjectQuote }): ReactElement {
  const t = useT()
  return (
    <>
      <TextEntry
        id="quote-title"
        label={t('quote.projectTitle')}
        value={quote.title}
        maxLength={QUOTE_LIMITS.title}
        onChange={(title) => edit(() => ({ title }))}
      />
      <TextEntry
        id="quote-note"
        label={t('quote.note')}
        value={quote.note}
        maxLength={QUOTE_LIMITS.note}
        rows={2}
        onChange={(note) => edit(() => ({ note }))}
      />
    </>
  )
}

function InstallationFields({ installation }: { readonly installation: Installation }): ReactElement {
  const t = useT()
  return (
    <>
      <h3 className="step__subtitle">{t('quote.installation')}</h3>
      <Segmented
        label={t('quote.installation')}
        options={INSTALLATIONS.map(({ type }) => ({ value: type, label: t(`quote.installation.${type}`) }))}
        value={installation.type}
        onChange={(type) => {
          const chosen = INSTALLATIONS.find((option) => option.type === type)
          if (chosen !== undefined && type !== installation.type) {
            edit(() => ({ installation: chosen }))
          }
        }}
      />
      {installation.type === 'hours' && (
        <HundredthsEntry
          id="quote-hours"
          label={t('quote.hours')}
          unit={t('quote.hoursUnit')}
          decimals="when-needed"
          value={installation.hundredths}
          max={QUOTE_LIMITS.hundredths}
          onChange={(hundredths) => edit(() => ({ installation: { type: 'hours', hundredths } }))}
        />
      )}
      {installation.type === 'amount' && (
        <HundredthsEntry
          id="quote-installation-amount"
          label={t('quote.amount')}
          unit="€"
          decimals="always"
          value={installation.cents}
          max={QUOTE_LIMITS.cents}
          onChange={(cents) => edit(() => ({ installation: { type: 'amount', cents } }))}
        />
      )}
    </>
  )
}

interface ExtraFieldsProps {
  readonly line: ExtraLine
  readonly number: number
  readonly onRemove: () => void
}

function ExtraFields({ line, number, onRemove }: ExtraFieldsProps): ReactElement {
  const t = useT()
  const change = (patch: Partial<ExtraLine>): void =>
    edit(({ extras }) => ({ extras: extras.map((extra) => (extra.id === line.id ? { ...extra, ...patch } : extra)) }))
  const n = String(number)
  return (
    <div className="quote-extra" role="group" aria-label={withValues(t('quote.extra'), { n })}>
      <TextEntry
        id={`quote-${line.id}-description`}
        label={t('quote.description')}
        value={line.description}
        maxLength={QUOTE_LIMITS.description}
        onChange={(description) => change({ description })}
      />
      <HundredthsEntry
        id={`quote-${line.id}-amount`}
        label={t('quote.amount')}
        unit="€"
        decimals="always"
        value={line.cents}
        max={QUOTE_LIMITS.cents}
        onChange={(cents) => change({ cents })}
      />
      <div className="quote-extra__foot">
        <label className="checkbox">
          <input
            type="checkbox"
            checked={line.withMarkup}
            onChange={(event) => change({ withMarkup: event.target.checked })}
          />
          {t('quote.withMarkup')}
        </label>
        <button
          type="button"
          className="button button--square button--danger"
          aria-label={withValues(t('quote.removeExtra'), { n })}
          onClick={onRemove}
        >
          −
        </button>
      </div>
    </div>
  )
}

function ExtrasFields({ extras }: { readonly extras: readonly ExtraLine[] }): ReactElement {
  const t = useT()
  const [removed, setRemoved] = useState<RemovedExtra | null>(null)
  const full = extras.length >= QUOTE_LIMITS.extras
  return (
    <>
      <h3 className="step__subtitle">{t('quote.extras')}</h3>
      {extras.map((line, index) => (
        <ExtraFields
          key={line.id}
          line={line}
          number={index + 1}
          onRemove={() => {
            const result = removeExtra(useAppStore.getState().quote.extras, line.id)
            edit(() => ({ extras: result.extras }))
            setRemoved(result.removed)
          }}
        />
      ))}
      {removed !== null && (
        <div className="quote-removed" role="status">
          <span>
            {withValues(t('quote.removed'), {
              name: removed.line.description === '' ? t('quote.noDescription') : removed.line.description
            })}
          </span>
          <button
            type="button"
            className="button"
            disabled={full}
            onClick={() => {
              edit((quote) => ({ extras: putExtraBack(quote.extras, removed) }))
              setRemoved(null)
            }}
          >
            {t('quote.putBack')}
          </button>
        </div>
      )}
      <button
        type="button"
        className="button button--wide"
        disabled={full}
        onClick={() => edit((quote) => ({ extras: addExtra(quote.extras, removed) }))}
      >
        + {t('quote.addExtra')}
      </button>
    </>
  )
}

function SuppliedFields({ quote }: { readonly quote: ProjectQuote }): ReactElement | null {
  const t = useT()
  const scene = useAppStore((state) => state.scene)
  const ticks = useMemo(() => applianceTicks(drawnAppliances(scene)), [scene])
  if (ticks.length === 0) {
    return null
  }
  return (
    <div role="group" aria-labelledby="quote-supply">
      <h3 id="quote-supply" className="step__subtitle">
        {t('quote.weSupply')}
      </h3>
      {ticks.map((tick) => (
        <label key={tick.labelKey} className="checkbox">
          <input
            type="checkbox"
            checked={tick.kinds.every((kind) => quote.suppliedAppliances.includes(kind))}
            onChange={(event) => {
              const on = event.target.checked
              edit(({ suppliedAppliances }) => ({
                suppliedAppliances: withSupplied(suppliedAppliances, tick, on)
              }))
            }}
          />
          {t(tick.labelKey)}
        </label>
      ))}
      <p className="note">{t('quote.weSupplyHint')}</p>
    </div>
  )
}

function QuoteButtons({ onCleared }: { readonly onCleared: () => void }): ReactElement {
  const t = useT()
  const busy = useQuoteWork((state) => state.busy)
  const setSettingsOpen = useAppStore((state) => state.setSettingsOpen)
  const clearQuote = useAppStore((state) => state.clearQuote)
  const [asking, setAsking] = useState(false)
  return (
    <>
      <button type="button" className="button button--wide" disabled={busy} onClick={() => setSettingsOpen(true)}>
        {t('quote.openSettings')}
      </button>
      <button
        type="button"
        className="button button--wide button--danger"
        disabled={busy}
        onClick={() => setAsking(true)}
      >
        {t('quote.clear')}
      </button>
      {asking && (
        <ClearQuoteDialog
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false)
            clearQuote()
            onCleared()
          }}
        />
      )}
    </>
  )
}

export function QuoteFields(): ReactElement {
  const t = useT()
  const quote = useAppStore((state) => state.quote)
  const customerView = useAppStore((state) => state.customerView)
  const busy = useQuoteWork((state) => state.busy)
  const [cleared, setCleared] = useState(0)
  return (
    <section className="step quote-fields" aria-label={t('quote.title')}>
      <fieldset key={cleared} className="quote-fields__set" disabled={!quote.editing || busy}>
        <CustomerFields customer={quote.customer} />
        <h3 className="step__subtitle">{t('quote.title')}</h3>
        {!customerView && <NumberAndDateFields quote={quote} />}
        <TextFields quote={quote} />
        {!customerView && (
          <>
            <InstallationFields installation={quote.installation} />
            <ExtrasFields extras={quote.extras} />
            <SuppliedFields quote={quote} />
          </>
        )}
        <h3 className="step__subtitle">{t('quote.presentation')}</h3>
        <Segmented
          label={t('quote.presentation')}
          options={PRESENTATIONS.map((value) => ({ value, label: t(`quote.presentation.${value}`) }))}
          value={quote.presentation}
          onChange={(presentation) => edit(() => ({ presentation }))}
        />
      </fieldset>
      {!customerView && <QuoteButtons onCleared={() => setCleared((count) => count + 1)} />}
    </section>
  )
}
