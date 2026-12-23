import { createContext, useContext, type ReactElement, type ReactNode } from 'react'
import type { SceneQuote } from '@core/scenePricing'
import { useSceneQuote } from '@state/selectors'
import { useAppStore } from '@state/store'
import { QuoteOutcomeProvider } from '../quote/QuoteOutcomeContext'

const SceneQuoteContext = createContext<SceneQuote | null>(null)

export function SceneQuoteProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const quote = useSceneQuote()
  const customerView = useAppStore((state) => state.customerView)
  return (
    <SceneQuoteContext value={customerView ? null : quote}>
      <QuoteOutcomeProvider>{children}</QuoteOutcomeProvider>
    </SceneQuoteContext>
  )
}

export function useSharedSceneQuote(): SceneQuote | null {
  return useContext(SceneQuoteContext)
}
