import type { ReactElement } from 'react'
import type { ConceptReasons, QuoteBlock } from '@core/customerQuote/outcome'
import { isProjectDirty, useAppStore } from '@state/store'
import { useT, type Translate } from '../i18n'
import { missingSettingNames } from './missingNames'
import { useQuoteWork, type QuoteResult } from './quoteWork'
import { withValues } from './words'

function SettingsButton(): ReactElement {
  const t = useT()
  const setSettingsOpen = useAppStore((state) => state.setSettingsOpen)
  return (
    <button type="button" className="button" onClick={() => setSettingsOpen(true)}>
      {t('quote.openSettings')}
    </button>
  )
}

function blockText(t: Translate, block: QuoteBlock): string {
  switch (block.kind) {
    case 'settings':
      return withValues(t('quote.block.settings'), { count: String(block.missing.length) })
    case 'settings-unavailable':
      return t('quote.block.settingsUnavailable')
    case 'prices':
      return t('quote.block.prices')
    case 'no-cabinets':
      return t('quote.block.noCabinets')
    case 'unknown-materials':
      return withValues(t('quote.block.unknownMaterials'), {
        names: block.materials
          .map(({ materialId, cabinetNames }) =>
            cabinetNames.length === 0 ? materialId : `${materialId} (${cabinetNames.join(', ')})`
          )
          .join(', ')
      })
    case 'nameless-extra':
      return t('quote.namelessExtra')
    case 'too-many-versions':
      return t('quote.block.tooManyVersions')
  }
}

export function BlockNotice({ block }: { readonly block: QuoteBlock }): ReactElement {
  const t = useT()
  const names = block.kind === 'settings' ? missingSettingNames(t, block.missing) : []
  return (
    <div className="quote-notice" role="status">
      <p>{blockText(t, block)}</p>
      {names.length > 0 && <p>{names.join(', ')}</p>}
      {block.kind === 'settings' && <SettingsButton />}
    </div>
  )
}

export function ConceptNotice({ reasons }: { readonly reasons: ConceptReasons }): ReactElement {
  const t = useT()
  return (
    <div className="quote-notice" role="status">
      <p className="quote-notice__title">{t('quote.concept')}</p>
      {reasons.exampleMaterials.length > 0 && (
        <p>{withValues(t('quote.conceptMaterials'), { names: reasons.exampleMaterials.join('; ') })}</p>
      )}
      {reasons.pricesUnchecked && (
        <>
          <p>{t('quote.conceptUnchecked')}</p>
          <SettingsButton />
        </>
      )}
    </div>
  )
}

function resultText(t: Translate, result: QuoteResult): string {
  switch (result.status) {
    case 'saved':
      return withValues(t(result.numberKept ? 'quote.result.saved' : 'quote.result.numberLost'), {
        file: result.fileName
      })
    case 'no-file':
      return t('quote.result.noFile')
    case 'cancelled':
      return t('quote.result.cancelled')
    case 'settings-not-saved':
      return t('settings.saveError')
    case 'blocked':
      return t('quote.result.blocked')
    case 'changed':
      return t('quote.result.changed')
    case 'render-failed':
      return withValues(t('quote.result.render'), { message: result.message })
    case 'write-failed':
      return result.reason === 'locked'
        ? withValues(t('quote.result.locked'), { file: result.fileName })
        : withValues(t('quote.result.write'), { message: result.message })
    case 'project-not-saved':
      return withValues(t('quote.result.projectNotSaved'), { file: result.fileName })
    case 'open-failed':
      return withValues(t('quote.result.open'), { message: result.message })
  }
}

export function ResultNotice(): ReactElement | null {
  const t = useT()
  const quote = useAppStore((state) => state.quote)
  const dirty = useAppStore(isProjectDirty)
  const { busy, result } = useQuoteWork()
  if (busy) {
    return (
      <p className="quote-sheet__result" role="status">
        {t('quote.busy')}
      </p>
    )
  }
  if (result === null || result.quote !== quote || (result.what.status === 'project-not-saved' && !dirty)) {
    return null
  }
  const calm = result.what.status === 'cancelled' || (result.what.status === 'saved' && result.what.numberKept)
  return (
    <p className={calm ? 'quote-sheet__result' : 'quote-sheet__result error'} role={calm ? 'status' : 'alert'}>
      {resultText(t, result.what)}
    </p>
  )
}
