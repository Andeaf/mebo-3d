import type { MissingSetting } from '@core/companySettings'
import type { Translate } from '../i18n'
import { MISSING_LABELS } from '../settings/missingLabels'

export function missingSettingNames(t: Translate, missing: readonly MissingSetting[]): readonly string[] {
  return missing.map((setting) => t(MISSING_LABELS[setting]))
}
