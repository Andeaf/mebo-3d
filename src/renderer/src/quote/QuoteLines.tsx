import type { ReactElement } from 'react'
import type { CustomerAmounts, CustomerLine } from '@core/customerQuote/types'
import { useT } from '../i18n'
import { notIncludedKeys } from './appliances'
import { formatCents, formatPercent, withValues } from './words'

export const isNumbered = ({ key }: Pick<CustomerLine, 'key'>): boolean =>
  key !== 'installation' && !key.startsWith('extra-')

export function QuoteLines({ amounts }: { readonly amounts: CustomerAmounts }): ReactElement {
  const t = useT()
  const priced = amounts.presentation === 'per-line'
  const notIncluded = notIncludedKeys(amounts.notIncluded).map((key) => t(key).toLowerCase())
  return (
    <>
      <table className="quote-lines" aria-label={t('quote.lines')}>
        <thead>
          <tr>
            <th scope="col">{t('quote.line')}</th>
            <th scope="col">{t('quote.lineName')}</th>
            <th scope="col">{t('quote.lineSize')}</th>
            <th scope="col">{t('quote.lineMaterial')}</th>
            {priced && (
              <th scope="col" className="quote-lines__amount">
                {t('quote.amount')}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {amounts.lines.map((line, index) => (
            <tr key={line.key} data-line={line.key}>
              <td>{isNumbered(line) ? index + 1 : ''}</td>
              <td>{line.name === '' ? t('quote.noDescription') : line.name}</td>
              <td className="quote-lines__size">{line.size}</td>
              <td>{line.material}</td>
              {priced && (
                <td className="quote-lines__amount">{line.cents === null ? '–' : formatCents(line.cents)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="quote-totals">
        <div>
          <dt>{t('quote.excl')}</dt>
          <dd>{formatCents(amounts.exclCents)}</dd>
        </div>
        <div>
          <dt>{withValues(t('quote.btw'), { percent: formatPercent(amounts.btwBasisPoints) })}</dt>
          <dd>{formatCents(amounts.btwCents)}</dd>
        </div>
        <div className="quote-totals__last">
          <dt>{t('quote.incl')}</dt>
          <dd>{formatCents(amounts.inclCents)}</dd>
        </div>
      </dl>
      {notIncluded.length > 0 && (
        <p className="quote-sheet__text">{withValues(t('quote.notIncluded'), { names: notIncluded.join(', ') })}</p>
      )}
    </>
  )
}
