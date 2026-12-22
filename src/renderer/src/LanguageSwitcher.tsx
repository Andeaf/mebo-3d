import type { ReactElement } from 'react'
import { LANGUAGES } from '@state/language'
import { useAppStore } from '@state/store'
import { useT } from './i18n'
import { Segmented } from './panels/Segmented'

export function LanguageSwitcher(): ReactElement {
  const t = useT()
  const language = useAppStore((state) => state.language)
  const setLanguage = useAppStore((state) => state.setLanguage)

  return (
    <Segmented
      label={t('app.language')}
      options={LANGUAGES.map((candidate) => ({ value: candidate, label: candidate.toUpperCase() }))}
      value={language}
      onChange={setLanguage}
    />
  )
}
