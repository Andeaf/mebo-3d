import { useMemo, type ReactElement } from 'react'
import { findMaterial } from '@core/materials'
import type { SceneQuote } from '@core/scenePricing'
import { buildForPlaced } from '@state/selectors'
import { useAppStore } from '@state/store'
import { formatEur } from '../format'
import { useT } from '../i18n'
import { MaterialsStatus } from '../panels/MaterialsStatus'
import { useSharedSceneQuote } from '../shell/SceneQuoteContext'

function useHasExamplePrices(quote: SceneQuote | null): boolean {
  const priceDb = useAppStore((state) => state.priceDb)
  return (
    quote !== null &&
    priceDb !== null &&
    [...quote.materialTotals, ...quote.worktops, ...quote.plinths].some(
      (line) => findMaterial(priceDb, line.materialId)?.example === true
    )
  )
}

function useHasAppliances(): boolean {
  const scene = useAppStore((state) => state.scene)
  return useMemo(
    () => scene.cabinets.some((placed) => (buildForPlaced(scene, placed).appliances ?? []).length > 0),
    [scene]
  )
}

export function PriceStep(): ReactElement {
  const t = useT()
  const quote = useSharedSceneQuote()
  const hasExamplePrices = useHasExamplePrices(quote)
  const hasAppliances = useHasAppliances()
  const isEmpty = useAppStore((state) => state.scene.cabinets.length === 0)

  return (
    <section className="step" aria-labelledby="price-title">
      <h2 id="price-title" className="step__title">
        {t('steps.price')}
      </h2>
      <MaterialsStatus />
      {quote !== null && (
        <>
          <p className="price-total">{formatEur(quote.totalEur)}</p>
          <p className="note">{t('header.materialCost')}</p>
        </>
      )}
      {isEmpty && <p className="note">{t('price.empty')}</p>}
      {hasExamplePrices && <p className="remark">{t('price.exampleNote')}</p>}
      {hasAppliances && <p className="remark">{t('price.applianceNote')}</p>}
    </section>
  )
}
