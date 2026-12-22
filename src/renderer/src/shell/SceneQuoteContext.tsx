import { createContext, useContext, type ReactElement, type ReactNode } from 'react'
import type { SceneQuote } from '@core/scenePricing'
import { useSceneQuote } from '@state/selectors'

const SceneQuoteContext = createContext<SceneQuote | null>(null)

export function SceneQuoteProvider({ children }: { readonly children: ReactNode }): ReactElement {
  return <SceneQuoteContext value={useSceneQuote()}>{children}</SceneQuoteContext>
}

export function useSharedSceneQuote(): SceneQuote | null {
  return useContext(SceneQuoteContext)
}
