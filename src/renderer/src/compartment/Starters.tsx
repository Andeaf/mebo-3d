import { useEffect, useRef, useState, type ReactElement } from 'react'
import { createStarterSpec, PIECE_STARTERS } from '@core/compartment/starters'
import { useAppStore } from '@state/store'
import { StarterDrawing } from '../catalogue/KindDrawing'
import { useT } from '../i18n'
import { ChevronIcon } from '../shell/icons'
import { useEscape } from './useEscape'

export function Starters(): ReactElement {
  const t = useT()
  const [more, setMore] = useState(false)
  const firstRef = useRef<HTMLButtonElement | null>(null)
  const closeStarters = useAppStore((state) => state.closeStarters)
  const addCompartmentPiece = useAppStore((state) => state.addCompartmentPiece)
  const addCustomPiece = useAppStore((state) => state.addCustomPiece)
  useEscape(true, () => (more ? setMore(false) : closeStarters()))
  useEffect(() => firstRef.current?.focus({ preventScroll: true }), [])
  return (
    <section className="step" aria-labelledby="starters-title">
      <div className="part-panel__head">
        <h2 id="starters-title" className="step__title">
          {t('starter.title')}
        </h2>
        <button type="button" className="button starters__back" onClick={closeStarters}>
          <ChevronIcon to="left" />
          {t('starter.back')}
        </button>
      </div>
      <p className="note">{t('starter.hint')}</p>
      <div className="starters">
        {PIECE_STARTERS.map((starter, index) => {
          const { widthMm, heightMm, depthMm } = createStarterSpec(starter)
          return (
            <button
              key={starter}
              ref={index === 0 ? firstRef : undefined}
              type="button"
              className="tile starters__tile"
              onClick={() => addCompartmentPiece(starter, starter === 'empty' ? '' : t(`starter.${starter}`))}
            >
              <StarterDrawing starter={starter} />
              <span className="tile__label">{t(`starter.${starter}`)}</span>
              <span className="starters__size">
                {widthMm} × {heightMm} × {depthMm}
              </span>
            </button>
          )
        })}
      </div>
      <button
        type="button"
        className="button button--wide"
        aria-label={t('starter.more')}
        aria-expanded={more}
        onClick={() => setMore(!more)}
      >
        {t('starter.more')}
        <ChevronIcon to={more ? 'up' : 'down'} />
      </button>
      {more && (
        <button type="button" className="button button--wide" onClick={() => addCustomPiece(t('piece.defaultName'))}>
          {t('starter.panels')}
        </button>
      )}
    </section>
  )
}
