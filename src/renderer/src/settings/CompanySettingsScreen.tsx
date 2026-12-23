import type { ReactElement } from 'react'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'

export function CompanySettingsScreen(): ReactElement {
  const t = useT()
  const setSettingsOpen = useAppStore((state) => state.setSettingsOpen)
  return (
    <section className="settings" aria-labelledby="settings-title">
      <h2 id="settings-title">{t('settings.title')}</h2>
      <button type="button" className="button button--done" onClick={() => setSettingsOpen(false)}>
        {t('settings.done')}
      </button>
    </section>
  )
}
