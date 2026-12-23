import type { ReactElement } from 'react'
import { useT } from '../i18n'

export function QuoteStage(): ReactElement {
  const t = useT()
  return <section aria-label={t('quote.title')} />
}
