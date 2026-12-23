import { createContext, useContext, useMemo, type ReactElement, type ReactNode } from 'react'
import { quoteOutcome, type QuoteOutcome } from '@core/customerQuote/outcome'
import { useAppStore } from '@state/store'
import { useCompanySettings } from '../settings/companySettings'
import { customerFigures, NO_FIGURES, type CustomerFigures } from './figures'
import { quoteNames } from './quoteNames'

const OutcomeContext = createContext<QuoteOutcome | null>(null)
const FiguresContext = createContext<CustomerFigures>(NO_FIGURES)

export function QuoteOutcomeProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const customerView = useAppStore((state) => state.customerView)
  const needed = useAppStore((state) => state.customerView || state.step === 'price')
  const scene = useAppStore((state) => state.scene)
  const priceDb = useAppStore((state) => state.priceDb)
  const quote = useAppStore((state) => state.quote)
  const settings = useCompanySettings((state) => (state.status === 'ready' ? state.settings : null))
  const outcome = useMemo(
    () => (needed ? quoteOutcome(scene, priceDb, quote, settings, quoteNames) : null),
    [needed, scene, priceDb, quote, settings]
  )
  const figures = useMemo(() => customerFigures(outcome, quote, scene), [outcome, quote, scene])
  return (
    <OutcomeContext value={customerView ? null : outcome}>
      <FiguresContext value={figures}>{children}</FiguresContext>
    </OutcomeContext>
  )
}

export function useQuoteOutcome(): QuoteOutcome | null {
  return useContext(OutcomeContext)
}

export function useCustomerFigures(): CustomerFigures {
  return useContext(FiguresContext)
}
