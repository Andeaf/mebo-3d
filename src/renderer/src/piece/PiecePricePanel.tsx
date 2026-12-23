import { useMemo, useState, type ReactElement } from 'react'
import type { CabinetDesign } from '@core/cabinet'
import { quoteForDesign } from '@core/pricing'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { formatInternalEur } from '../internalMoney'
import { QuoteTable } from '../panels/PricePanel'
import { ChevronIcon } from '../shell/icons'

function PiecePrice({ design }: { readonly design: CabinetDesign }): ReactElement {
  const t = useT()
  const priceDb = useAppStore((state) => state.priceDb)
  const frontMaterialId = useAppStore((state) => state.scene.frontMaterialId)
  const [open, setOpen] = useState(false)
  const quote = useMemo(
    () => (priceDb === null ? null : quoteForDesign(design, priceDb, frontMaterialId)),
    [design, priceDb, frontMaterialId]
  )

  return (
    <section className="piece-price" aria-label={t('piecePrice.title')}>
      {open && quote !== null && (
        <div className="piece-price__lines">
          <QuoteTable quote={quote} />
        </div>
      )}
      <button
        type="button"
        className="piece-price__total"
        aria-expanded={open}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        <span>{t('piecePrice.title')}</span>
        <strong>{quote === null ? '–' : formatInternalEur(quote.totalEur)}</strong>
        <ChevronIcon to={open ? 'down' : 'up'} />
      </button>
    </section>
  )
}

/** The price of the piece being edited, live with every panel edit; opens into its itemised list. */
export function PiecePricePanel({ design }: { readonly design: CabinetDesign }): ReactElement | null {
  const customerView = useAppStore((state) => state.customerView)
  return customerView ? null : <PiecePrice design={design} />
}
