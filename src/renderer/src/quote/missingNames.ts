import type { MissingSetting } from '@core/companySettings'
import type { Translate } from '../i18n'

export type MissingSettingNames = (t: Translate, missing: readonly MissingSetting[]) => readonly string[]

export const missingSettingNames: MissingSettingNames = () => []
