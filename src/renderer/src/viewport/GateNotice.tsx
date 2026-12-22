import { useEffect, type ReactElement } from 'react'
import { designFootprintSize } from '@core/catalog/registry'
import { useAppStore, type GateNotice as GateNoticeData, type PendingOffer } from '@state/store'
import { useT, type Translate } from '../i18n'
import './viewport.css'

const GATE_NOTICE_MS = 3000
const DETAILED_NOTICE_MS = 7000

function offerText(t: Translate, offer: PendingOffer): string {
  const mm = String(offer.row.widthMm)
  const text =
    offer.placedOn === null
      ? t('gate.offerNoRoom').replace('{width}', String(designFootprintSize(offer.design).widthMm))
      : t('gate.offerPlaced').replace('{wall}', t(`wall.${offer.placedOn}`))
  return text.replaceAll('{mm}', mm).replace('{row}', t(`wall.${offer.row.wallId}`))
}

function refusalText(t: Translate, notice: GateNoticeData): string {
  if (notice.missingMm !== null) {
    return t('gate.missing').replace('{mm}', String(notice.missingMm))
  }
  return t(notice.reason === 'offer' ? 'gate.add' : `gate.${notice.reason}`)
}

export function GateNotice(): ReactElement | null {
  const t = useT()
  const notice = useAppStore((state) => state.gateNotice)
  const dismiss = useAppStore((state) => state.dismissGateNotice)
  const belowBar = useAppStore((state) => state.view === 'front')
  const acceptRowOffer = useAppStore((state) => state.acceptRowOffer)

  useEffect(() => {
    if (notice === null || notice.offer !== null) {
      return undefined
    }
    const detailed = notice.missingMm !== null || notice.reason === 'front-zone'
    const timer = window.setTimeout(
      () => dismiss(notice.nonce),
      detailed ? DETAILED_NOTICE_MS : GATE_NOTICE_MS
    )
    return () => window.clearTimeout(timer)
  }, [notice, dismiss])

  if (notice === null) {
    return null
  }
  const { offer, nonce } = notice
  return (
    <div className={`v-msg${belowBar ? ' v-msg--below' : ''}`} role="status">
      <div>
        <p>{offer === null ? refusalText(t, notice) : offerText(t, offer)}</p>
        {offer !== null && (
          <div className="v-msg__actions">
            <button type="button" onClick={acceptRowOffer}>
              {t('gate.offerAccept').replace('{mm}', String(offer.row.widthMm))}
            </button>
            <button type="button" className="v-msg__quiet" onClick={() => dismiss(nonce)}>
              {t('gate.dismiss')}
            </button>
          </div>
        )}
      </div>
      {offer === null && (
        <button
          type="button"
          className="v-msg__close"
          aria-label={t('gate.dismiss')}
          title={t('gate.dismiss')}
          onClick={() => dismiss(nonce)}
        >
          ×
        </button>
      )}
    </div>
  )
}
