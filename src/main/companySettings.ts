import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import {
  createEmptySettings,
  decodeCompanySettings,
  NewerCompanySettingsError,
  parseCompanySettings,
  serializeCompanySettings,
  type CompanySettings
} from '../core/companySettings'
import type { CompanySettingsResult } from '../preload/api'
import { atomicWrite } from './atomicWrite'
import { codeOf, createFileQueue, messageOf, retryWhileLocked } from './fileQueue'
import { setAsideDamaged } from './setAside'
import { companySettingsFileNames } from './settingsFile'

export interface CompanySettingsStore {
  readonly read: () => Promise<CompanySettingsResult>
  readonly write: (raw: unknown) => Promise<CompanySettingsResult>
  readonly isIdle: () => boolean
  readonly whenIdle: () => Promise<void>
}

export function createCompanySettingsStore(userDataDir: string, packaged: boolean): CompanySettingsStore {
  const names = companySettingsFileNames(packaged)
  const path = join(userDataDir, names.file)
  const { enqueue, isIdle, whenIdle } = createFileQueue()

  const readText = async (): Promise<string | null> => {
    try {
      return await retryWhileLocked(() => fs.readFile(path, 'utf-8'))
    } catch (error) {
      if (codeOf(error) === 'ENOENT') {
        return null
      }
      throw error
    }
  }

  const load = async (): Promise<{ settings: CompanySettings; damagedPath: string | null }> => {
    const text = await readText()
    if (text === null) {
      return { settings: createEmptySettings(), damagedPath: null }
    }
    try {
      return { settings: parseCompanySettings(text), damagedPath: null }
    } catch (error) {
      if (error instanceof NewerCompanySettingsError) {
        throw error
      }
      return { settings: createEmptySettings(), damagedPath: await setAsideDamaged(userDataDir, path, names.damaged) }
    }
  }

  const run = (
    edit: (loaded: CompanySettings) => CompanySettings
  ): Promise<CompanySettingsResult> =>
    enqueue(async (): Promise<CompanySettingsResult> => {
      let damagedPath: string | null = null
      try {
        const loaded = await load()
        damagedPath = loaded.damagedPath
        const settings = edit(loaded.settings)
        if (settings !== loaded.settings) {
          await retryWhileLocked(() => atomicWrite(path, serializeCompanySettings(settings)))
        }
        return { status: 'ready', settings, damagedPath }
      } catch (error) {
        return error instanceof NewerCompanySettingsError
          ? { status: 'newer' }
          : { status: 'failed', message: messageOf(error), damagedPath }
      }
    })

  return {
    read: () => run((settings) => settings),
    write: (raw) => run(() => decodeCompanySettings(raw)),
    isIdle,
    whenIdle
  }
}
