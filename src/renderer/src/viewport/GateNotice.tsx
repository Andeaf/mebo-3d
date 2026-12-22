import { useEffect, type ReactElement } from 'react'
import { designFootprintSize } from '@core/design'
import { useAppStore, type GateNotice as GateNoticeData, type PendingOffer } from '@state/store'
import { problemText } from '../compartment/problemText'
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
  if (notice.problem !== null) {
    return problemText(t, notice.problem)
  }
  if (notice.missingMm !== null) {
    return t('gate.missing').replace('{mm}', String(notice.missingMm))
  }
  switch (notice.reason) {
    case 'offer':
      return t('gate.add')
    case 'piece':
    case 'line-up':
    case 'corner':
      return t('gate.change')
    case 'placed-back':
      return t('gate.placed').replace('{wall}', t('wall.back'))
    case 'placed-left':
      return t('gate.placed').replace('{wall}', t('wall.left'))
    case 'placed-right':
      return t('gate.placed').replace('{wall}', t('wall.right'))
    case 'placed-front':
      return t('gate.placed').replace('{wall}', t('wall.front'))
    default:
      return t(`gate.${notice.reason}`)
  }
}

export function GateNotice(): ReactElement | null {
  const t = useT()
  const notice = useAppStore((state) => state.gateNotice)
  const dismiss = useAppStore((state) => state.dismissGateNotice)
  const acceptRowOffer = useAppStore((state) => state.acceptRowOffer)

  useEffect(() => {
    if (notice === null || notice.offer !== null) {
      return undefined
    }
    const detailed = notice.missingMm !== null || notice.problem !== null || notice.reason === 'front-zone' || notice.reason.startsWith('placed-')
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
    <div className="v-msg" role="status">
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
