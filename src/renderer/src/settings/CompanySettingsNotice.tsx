import { useState, type ReactElement } from 'react'
import { useT } from '../i18n'
import { Notice } from '../shell/Notice'
import { companySettings, useCompanySettings } from './companySettings'
import { errorCode } from './settingValues'

export function SettingsFileNotices(): ReactElement {
  const t = useT()
  const damagedPath = useCompanySettings((state) => state.damagedPath)
  const saveError = useCompanySettings((state) => state.saveError)
  const { dismissDamaged, dismissSaveError } = companySettings.getState()
  const code = saveError === null ? null : errorCode(saveError)
  return (
    <>
      {damagedPath !== null && (
        <Notice text={`${t('settings.damaged')} ${damagedPath}`} onClose={dismissDamaged} />
      )}
      {saveError !== null && (
        <Notice
          text={code === null ? t('settings.saveError') : `${t('settings.saveError')} (${code})`}
          onClose={dismissSaveError}
        />
      )}
    </>
  )
}

export function CompanySettingsNotice(): ReactElement {
  const t = useT()
  const newer = useCompanySettings((state) => state.status === 'newer')
  const [closed, setClosed] = useState(false)
  return (
    <>
      {newer && !closed && <Notice text={t('settings.newer')} onClose={() => setClosed(true)} />}
      <SettingsFileNotices />
    </>
  )
}
