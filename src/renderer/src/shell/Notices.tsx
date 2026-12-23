import { useState, type ReactElement } from 'react'
import { cabinetsAboveCeiling } from '@core/ceiling'
import { cabinetNumberOf } from '@core/scene'
import { useAppStore } from '@state/store'
import { filled, shownMm } from '../compartment/problemText'
import { useT } from '../i18n'
import { materialsErrorText } from '../panels/MaterialsStatus'
import { ProjectNotice } from '../project/ProjectNotice'
import { SavedPiecesNotices } from '../savedPieces/SavedPiecesNotices'
import { CompanySettingsNotice } from '../settings/CompanySettingsNotice'
import { GateNotice, WallOfferNotice } from '../viewport/GateNotice'
import { Notice } from './Notice'
import { useSharedSceneQuote } from './SceneQuoteContext'

function PriceListNotice(): ReactElement | null {
  const t = useT()
  const failed = useAppStore((state) => state.materialsState === 'error')
  const error = useAppStore((state) => state.materialsError)
  const customerView = useAppStore((state) => state.customerView)
  if (!failed || error === null) {
    return null
  }
  return (
    <Notice
      text={
        customerView ? t('customerView.priceList') : `${t('price.loadError')} ${materialsErrorText(t, error)}`
      }
    />
  )
}

function MissingMaterialsNotice(): ReactElement | null {
  const t = useT()
  const missing = useSharedSceneQuote()?.missingMaterialIds.join(', ') ?? ''
  const [closedFor, setClosedFor] = useState('')
  return missing === '' || missing === closedFor ? null : (
    <Notice text={`${t('price.missing')} ${missing}`} onClose={() => setClosedFor(missing)} />
  )
}

function CeilingNotice(): ReactElement | null {
  const t = useT()
  const scene = useAppStore((state) => state.scene)
  const [closedFor, setClosedFor] = useState('')
  const high = cabinetsAboveCeiling(scene)
  if (high.length === 0) {
    return null
  }
  const names = high.map(({ placed: { id, design } }) => {
    const own = 'spec' in design ? design.spec.name.trim() : ''
    return `#${cabinetNumberOf(id) ?? id} ${own === '' ? t(`kind.${design.kind}`) : own}`
  })
  const text = filled(t(high.length === 1 ? 'ceiling.one' : 'ceiling.many'), {
    name: names[0],
    names: names.join(', '),
    top: shownMm(t, high[0].topMm),
    room: shownMm(t, scene.room.wallHeightMm)
  })
  return text === closedFor ? null : <Notice text={text} onClose={() => setClosedFor(text)} />
}

export function Notices(): ReactElement {
  const frontView = useAppStore((state) => state.view === 'front')
  const customerView = useAppStore((state) => state.customerView)
  return (
    <div className={frontView ? 'notices notices--below-bar' : 'notices'}>
      <ProjectNotice />
      <PriceListNotice />
      <MissingMaterialsNotice />
      <CeilingNotice />
      {!customerView && <CompanySettingsNotice />}
      <SavedPiecesNotices />
      <WallOfferNotice />
      <GateNotice />
    </div>
  )
}
