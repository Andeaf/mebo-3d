import { useState, type ReactElement } from 'react'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { materialsErrorText } from '../panels/MaterialsStatus'
import { ProjectNotice } from '../project/ProjectNotice'
import { GateNotice } from '../viewport/GateNotice'
import { Notice } from './Notice'
import { useSharedSceneQuote } from './SceneQuoteContext'

function PriceListNotice(): ReactElement | null {
  const t = useT()
  const failed = useAppStore((state) => state.materialsState === 'error')
  const error = useAppStore((state) => state.materialsError)
  return failed && error !== null ? (
    <Notice text={`${t('price.loadError')} ${materialsErrorText(t, error)}`} />
  ) : null
}

function MissingMaterialsNotice(): ReactElement | null {
  const t = useT()
  const missing = useSharedSceneQuote()?.missingMaterialIds.join(', ') ?? ''
  const [closedFor, setClosedFor] = useState('')
  return missing === '' || missing === closedFor ? null : (
    <Notice text={`${t('price.missing')} ${missing}`} onClose={() => setClosedFor(missing)} />
  )
}

export function Notices(): ReactElement {
  const frontView = useAppStore((state) => state.view === 'front')
  return (
    <div className={frontView ? 'notices notices--below-bar' : 'notices'}>
      <ProjectNotice />
      <PriceListNotice />
      <MissingMaterialsNotice />
      <GateNotice />
    </div>
  )
}
