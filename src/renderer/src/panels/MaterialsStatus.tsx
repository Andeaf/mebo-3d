import type { ReactElement } from 'react'
import { useAppStore, type MaterialsError } from '@state/store'
import { useT, type Translate } from '../i18n'

export function materialsErrorText(t: Translate, error: MaterialsError): string {
  switch (error.kind) {
    case 'decimal-comma':
      return t('price.loadError.decimalComma')
        .replace('{line}', String(error.line))
        .replace('{suggestion}', error.suggestion)
        .replace('{found}', error.found)
    case 'invalid-json':
      return t('price.loadError.invalidJson')
    case 'other':
      return error.detail
  }
}

/** What to say while there are no prices; a failed load is explained by the notice over the view. */
export function MaterialsStatus(): ReactElement | null {
  const t = useT()
  const materialsState = useAppStore((state) => state.materialsState)
  if (materialsState === 'ready') {
    return null
  }
  return <p className="note">{t(materialsState === 'loading' ? 'price.loading' : 'price.none')}</p>
}
