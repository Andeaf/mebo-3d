import type { ReactElement } from 'react'
import type { BuildUpLine, BuildUpQuote } from '@core/customerQuote/buildUp'
import { useT, type TranslationKey } from '../i18n'
import { formatInternalEur } from '../internalMoney'
import { PricePanel } from '../panels/PricePanel'
import { isNumbered } from '@core/customerQuote/lines'
import { useQuoteOutcome } from './QuoteOutcomeContext'
import './quote.css'

const internal = (cents: number): string => formatInternalEur(cents / 100)

interface Column {
  readonly labelKey: TranslationKey
  readonly centsOf: (line: BuildUpLine) => number | null
}

const COLUMNS: readonly Column[] = [
  { labelKey: 'quote.buildUp.board', centsOf: ({ cost }) => cost?.board ?? null },
  { labelKey: 'quote.buildUp.hardware', centsOf: ({ cost }) => cost?.hardware ?? null },
  { labelKey: 'quote.buildUp.worktop', centsOf: ({ cost }) => cost?.worktop ?? null },
  { labelKey: 'quote.buildUp.cost', centsOf: ({ costCents }) => costCents },
  { labelKey: 'quote.buildUp.markedUp', centsOf: ({ markedUpCents }) => markedUpCents },
  { labelKey: 'quote.buildUp.fee', centsOf: ({ feeCents }) => feeCents },
  { labelKey: 'quote.buildUp.exact', centsOf: ({ exactCents }) => exactCents },
  { labelKey: 'quote.buildUp.customer', centsOf: ({ customerCents }) => customerCents }
]

function BuildUpTable({ buildUp }: { readonly buildUp: BuildUpQuote }): ReactElement {
  const t = useT()
  const summary: readonly (readonly [TranslationKey, number])[] = [
    ['quote.buildUp.sumCost', buildUp.costCents],
    ['quote.buildUp.sumMarkup', buildUp.markupCents],
    ...(buildUp.extrasMarkupCents > 0 ? ([['quote.buildUp.sumExtras', buildUp.extrasMarkupCents]] as const) : []),
    ['quote.buildUp.sumFee', buildUp.feeCents],
    ['quote.buildUp.sumRounding', buildUp.roundingCents]
  ]
  return (
    <div className="build-up__top">
      <h3 className="breakdown__subtitle">{t('quote.buildUp.title')}</h3>
      <table className="quote-lines quote-lines--build-up" aria-label={t('quote.buildUp.title')}>
        <thead>
          <tr>
            <th scope="col">{t('quote.line')}</th>
            <th scope="col">{t('quote.lineName')}</th>
            {COLUMNS.map(({ labelKey }) => (
              <th key={labelKey} scope="col" className="quote-lines__amount">
                {t(labelKey)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {buildUp.lines.map((line, index) => (
            <tr key={line.key} data-line={line.key}>
              <td>{isNumbered(line) ? index + 1 : ''}</td>
              <td>{line.name === '' ? t('quote.noDescription') : line.name}</td>
              {COLUMNS.map(({ labelKey, centsOf }) => {
                const cents = centsOf(line)
                return (
                  <td key={labelKey} className="quote-lines__amount">
                    {cents === null ? '–' : internal(cents)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td />
            <td colSpan={COLUMNS.length}>{t('quote.excl')}</td>
            <td className="quote-lines__amount">{internal(buildUp.exclCents)}</td>
          </tr>
        </tfoot>
      </table>
      <dl className="build-up__summary">
        {summary.map(([key, cents]) => (
          <div key={key}>
            <dt>{t(key)}</dt>
            <dd>{internal(cents)}</dd>
          </div>
        ))}
      </dl>
      <h3 className="breakdown__subtitle">{t('quote.buildUp.materials')}</h3>
    </div>
  )
}

export function BuildUpStage(): ReactElement {
  const buildUp = useQuoteOutcome()?.buildUp ?? null
  return (
    <div className="build-up">
      {buildUp !== null && <BuildUpTable buildUp={buildUp} />}
      <PricePanel />
    </div>
  )
}
