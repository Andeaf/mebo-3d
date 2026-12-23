import type { MissingSetting } from '@core/companySettings'
import type { TranslationKey } from '../i18n'

export const MISSING_LABELS: Readonly<Record<MissingSetting, TranslationKey>> = {
  name: 'settings.name',
  address: 'settings.address',
  contact: 'settings.contact',
  kvk: 'settings.kvk',
  btwNumber: 'settings.btwNumber',
  boardMarkup: 'settings.boardMarkup',
  worktopMarkup: 'settings.worktopMarkup',
  hardwareMarkup: 'settings.hardwareMarkup',
  hourlyRateCents: 'settings.hourlyRate',
  preparationFeeCents: 'settings.preparationFee'
}
