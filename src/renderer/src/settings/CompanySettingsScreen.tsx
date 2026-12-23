import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { missingSettings } from '@core/companySettings'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { companySettings, useCompanySettings } from './companySettings'
import { SettingsFileNotices } from './CompanySettingsNotice'
import { SettingsForm } from './SettingsForm'
import { holdSettingsKeys } from './settingsKeys'
import { missingCountKey } from './settingValues'
import './settings.css'

export function CompanySettingsScreen(): ReactElement {
  const t = useT()
  const setSettingsOpen = useAppStore((state) => state.setSettingsOpen)
  const status = useCompanySettings((state) => state.status)
  const settings = useCompanySettings((state) => state.settings)
  const missing = useMemo(() => missingSettings(settings), [settings])
  const [opener] = useState(() => document.activeElement)
  const screenRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    screenRef.current?.focus()
    const releaseKeys = holdSettingsKeys(() => setSettingsOpen(false))
    return () => {
      releaseKeys()
      const nothingFocused = document.activeElement === null || document.activeElement === document.body
      if (nothingFocused && opener instanceof HTMLElement && opener.isConnected) {
        opener.focus()
      }
    }
  }, [opener, setSettingsOpen])

  return (
    <section
      ref={screenRef}
      className="settings"
      tabIndex={-1}
      aria-labelledby="settings-title"
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="settings__bar">
        <h2 id="settings-title" className="settings__title">
          {t('settings.title')}
        </h2>
        <p className="settings__count" role="status">
          {status === 'ready' && t(missingCountKey(missing.length)).replace('{count}', String(missing.length))}
        </p>
        <button type="button" className="button button--done" onClick={() => setSettingsOpen(false)}>
          {t('settings.done')}
        </button>
      </header>
      <div className="settings__scroll">
        <div className="settings__notices">
          <SettingsFileNotices />
        </div>
        {status === 'ready' && <SettingsForm settings={settings} missing={missing} />}
        {status === 'newer' && <p className="remark settings__problem">{t('settings.newer')}</p>}
        {status === 'failed' && (
          <div className="remark settings__problem" role="alert">
            <p>{t('settings.failed')}</p>
            <button type="button" className="button" onClick={() => void companySettings.getState().read()}>
              {t('settings.retry')}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
