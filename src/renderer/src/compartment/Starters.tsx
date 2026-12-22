import { useState, type ReactElement } from 'react'
import { PIECE_STARTERS } from '@core/compartment/starters'
import { useAppStore } from '@state/store'
import { KindDrawing } from '../catalogue/KindDrawing'
import { useT } from '../i18n'

export function Starters(): ReactElement {
  const t = useT()
  const [more, setMore] = useState(false)
  const closeStarters = useAppStore((state) => state.closeStarters)
  const addCompartmentPiece = useAppStore((state) => state.addCompartmentPiece)
  const addCustomPiece = useAppStore((state) => state.addCustomPiece)
  return (
    <section className="step step--catalogue" aria-labelledby="starters-title">
      <h2 id="starters-title" className="step__title">
        {t('starter.title')}
      </h2>
      <p className="note">{t('starter.hint')}</p>
      <div className="catalogue">
        {PIECE_STARTERS.map((starter) => (
          <button
            key={starter}
            type="button"
            className="tile"
            onClick={() => addCompartmentPiece(starter, starter === 'empty' ? '' : t(`starter.${starter}`))}
          >
            <KindDrawing kind="compartment-piece" />
            <span className="tile__label">{t(`starter.${starter}`)}</span>
          </button>
        ))}
      </div>
      <button type="button" className="button" aria-expanded={more} onClick={() => setMore(!more)}>
        {t('starter.more')}
      </button>
      {more && (
        <button type="button" className="button" onClick={() => addCustomPiece(t('piece.defaultName'))}>
          {t('starter.panels')}
        </button>
      )}
      <button type="button" className="button" onClick={closeStarters}>
        {t('starter.back')}
      </button>
    </section>
  )
}
