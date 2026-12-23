import { useEffect, type ReactElement } from 'react'
import { designFootprintSize } from '@core/design'
import { DEAD_CORNER_CLEARANCE_MM } from '@core/geometry/cornerJoint'
import type { LineUp } from '@core/placement'
import { useAppStore, type GateNotice as GateNoticeData, type PendingOffer, type WallOffer } from '@state/store'
import { problemText } from '../compartment/problemText'
import { useT, type Translate } from '../i18n'
import './viewport.css'

const GATE_NOTICE_MS = 3000
const DETAILED_NOTICE_MS = 7000
const READING_MS_PER_CHARACTER = 70

function offerText(t: Translate, offer: PendingOffer): string {
  const mm = String(offer.row.widthMm)
  const text =
    offer.placedOn === null
      ? t('gate.offerNoRoom').replace('{width}', String(designFootprintSize(offer.design).widthMm))
      : t('gate.offerPlaced').replace('{wall}', t(`wall.${offer.placedOn}`))
  return text.replaceAll('{mm}', mm).replace('{row}', t(`wall.${offer.row.wallId}`))
}

function lineUpText(t: Translate, lineUp: LineUp): string {
  const text = (lineUp.count === 1 ? t('gate.lineUpOne') : t('gate.lineUp')).replace(
    '{count}',
    String(lineUp.count)
  )
  return lineUp.scene === null ? `${text} ${t('gate.lineUpBlocked')}` : text
}

function refusalText(t: Translate, notice: GateNoticeData): string {
  if (notice.problem !== null) {
    return problemText(t, notice.problem)
  }
  if (notice.reason === 'line-up' && notice.lineUp !== null) {
    return lineUpText(t, notice.lineUp)
  }
  if (notice.reason === 'corner' && notice.missingMm !== null && notice.wallId !== null) {
    return t('gate.corner')
      .replace('{mm}', String(notice.missingMm))
      .replace('{wall}', t(`wall.${notice.wallId}`))
      .replace('{clear}', String(DEAD_CORNER_CLEARANCE_MM))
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

function wallOfferText(t: Translate, { refusal, wallId, widthMm }: WallOffer): string {
  const refused =
    refusal.reason === 'corner' && refusal.missingMm !== null && refusal.wallId !== null
      ? t('gate.corner')
          .replace('{mm}', String(refusal.missingMm))
          .replace('{wall}', t(`wall.${refusal.wallId}`))
          .replace('{clear}', String(DEAD_CORNER_CLEARANCE_MM))
      : refusal.missingMm !== null
        ? t('gate.missing').replace('{mm}', String(refusal.missingMm))
        : t(refusal.reason === 'front-zone' || refusal.reason === 'no-wall' ? `gate.${refusal.reason}` : 'gate.change')
  const room = t('gate.wallHasRoom')
    .replace('{wall}', t(`wall.${wallId}`))
    .replace('{mm}', String(widthMm))
  return `${refused} ${room}`
}

export function WallOfferNotice(): ReactElement | null {
  const t = useT()
  const offer = useAppStore((state) => state.wallOffer)
  const accept = useAppStore((state) => state.acceptWallOffer)
  const dismiss = useAppStore((state) => state.dismissWallOffer)
  return offer === null ? null : (
    <div className="v-msg v-msg--wall" role="status">
      <div>
        <p>{wallOfferText(t, offer)}</p>
        <div className="v-msg__actions">
          <button type="button" onClick={accept}>
            {t('gate.wallAccept').replace('{mm}', String(offer.widthMm))}
          </button>
          <button type="button" className="v-msg__quiet" onClick={dismiss}>
            {t('gate.dismiss')}
          </button>
        </div>
      </div>
    </div>
  )
}

export function GateNotice(): ReactElement | null {
  const t = useT()
  const notice = useAppStore((state) => state.gateNotice)
  const dismiss = useAppStore((state) => state.dismissGateNotice)
  const acceptRowOffer = useAppStore((state) => state.acceptRowOffer)
  const acceptLineUp = useAppStore((state) => state.acceptLineUp)
  const text =
    notice === null ? '' : notice.offer === null ? refusalText(t, notice) : offerText(t, notice.offer)

  useEffect(() => {
    if (notice === null || notice.offer !== null || notice.reason === 'line-up') {
      return undefined
    }
    const detailed =
      notice.missingMm !== null ||
      notice.problem !== null ||
      notice.reason === 'front-zone' ||
      notice.reason.startsWith('placed-')
    const timer = window.setTimeout(
      () => dismiss(notice.nonce),
      Math.max(detailed ? DETAILED_NOTICE_MS : GATE_NOTICE_MS, text.length * READING_MS_PER_CHARACTER)
    )
    return () => window.clearTimeout(timer)
  }, [notice, text, dismiss])

  if (notice === null) {
    return null
  }
  const { offer, nonce } = notice
  const canLineUp = notice.reason === 'line-up' && notice.lineUp !== null && notice.lineUp.scene !== null
  return (
    <div className="v-msg" role="status">
      <div>
        <p>{text}</p>
        {canLineUp && (
          <div className="v-msg__actions">
            <button type="button" onClick={acceptLineUp}>
              {t('gate.lineUpAccept')}
            </button>
            <button type="button" className="v-msg__quiet" onClick={() => dismiss(nonce)}>
              {t('gate.dismiss')}
            </button>
          </div>
        )}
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
      {offer === null && !canLineUp && (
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
