import { useStore } from 'zustand'
import { COMPANY_SETTINGS_VERSION } from '@core/companySettings'
import { createCompanySettingsState, type CompanySettingsState } from '@state/companySettings'

export const companySettings = createCompanySettingsState({
  read: () => window.api.readCompanySettings(),
  write: (settings) => window.api.writeCompanySettings({ settingsVersion: COMPANY_SETTINGS_VERSION, ...settings })
})

export function useCompanySettings<T>(select: (state: CompanySettingsState) => T): T {
  return useStore(companySettings, select)
}
