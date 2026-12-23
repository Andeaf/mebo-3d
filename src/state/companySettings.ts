import { createStore, type StoreApi } from 'zustand/vanilla'
import { createEmptySettings, type CompanySettings } from '@core/companySettings'

export type CompanySettingsAnswer =
  | { readonly status: 'ready'; readonly settings: CompanySettings; readonly damagedPath: string | null }
  | { readonly status: 'newer' }
  | { readonly status: 'failed'; readonly message: string; readonly damagedPath: string | null }

export interface CompanySettingsPort {
  readonly read: () => Promise<CompanySettingsAnswer>
  readonly write: (settings: CompanySettings) => Promise<CompanySettingsAnswer>
}

export interface CompanySettingsState {
  readonly status: 'unread' | 'ready' | 'newer' | 'failed'
  readonly settings: CompanySettings
  readonly saveError: string | null
  readonly damagedPath: string | null
  read: () => Promise<void>
  change: (edit: (settings: CompanySettings) => CompanySettings) => Promise<boolean>
  dismissDamaged: () => void
  dismissSaveError: () => void
}

async function answered(request: () => Promise<CompanySettingsAnswer>): Promise<CompanySettingsAnswer> {
  try {
    return await request()
  } catch (error) {
    return { status: 'failed', message: error instanceof Error ? error.message : String(error), damagedPath: null }
  }
}

export function createCompanySettingsState(port: CompanySettingsPort): StoreApi<CompanySettingsState> {
  let latest = 0
  return createStore<CompanySettingsState>((set, get) => ({
    status: 'unread',
    settings: createEmptySettings(),
    saveError: null,
    damagedPath: null,

    read: async () => {
      const answer = await answered(port.read)
      if (answer.status !== 'newer' && answer.damagedPath !== null) {
        set({ damagedPath: answer.damagedPath })
      }
      set(answer.status === 'ready' ? { status: 'ready', settings: answer.settings } : { status: answer.status })
    },

    change: async (edit) => {
      const before = get()
      const settings = edit(before.settings)
      if (before.status !== 'ready') {
        return false
      }
      if (settings === before.settings) {
        return true
      }
      latest += 1
      const own = latest
      set({ settings, saveError: null })
      const answer = await answered(() => port.write(settings))
      if (answer.status !== 'newer' && answer.damagedPath !== null) {
        set({ damagedPath: answer.damagedPath })
      }
      if (answer.status === 'ready') {
        return true
      }
      if (answer.status === 'newer') {
        set({ status: 'newer' })
      } else if (own === latest) {
        set({ saveError: answer.message })
      }
      return false
    },

    dismissDamaged: () => set({ damagedPath: null }),
    dismissSaveError: () => set({ saveError: null })
  }))
}
