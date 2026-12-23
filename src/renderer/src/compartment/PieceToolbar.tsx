import type { ReactElement } from 'react'
import { compartmentsOf, type CompartmentPieceSpec } from '@core/compartment/spec'
import { useAppStore, type PieceView } from '@state/store'
import { useT } from '../i18n'

const VIEWS: readonly PieceView[] = ['front', '3d']

export function PieceToolbar({ spec }: { readonly spec: CompartmentPieceSpec }): ReactElement {
  const t = useT()
  const pieceView = useAppStore((state) => state.pieceView)
  const doorsHidden = useAppStore((state) => state.pieceDoorsHidden)
  const setPieceView = useAppStore((state) => state.setPieceView)
  const togglePieceDoors = useAppStore((state) => state.togglePieceDoors)
  const exitPieceEditor = useAppStore((state) => state.exitPieceEditor)
  const name = spec.name === '' ? t('kind.compartment-piece') : spec.name
  const hasDoors = compartmentsOf(spec.root).some((node) => node.doors.length > 0)
  return (
    <div className="piece-bar" role="toolbar" aria-label={t('compartment.editor')}>
      <h2 className="piece-bar__name" title={name}>
        {name}
      </h2>
      <div className="segmented piece-bar__views" role="group" aria-label={t('compartment.view')}>
        {VIEWS.map((view) => (
          <button
            key={view}
            type="button"
            className="segmented__option"
            aria-pressed={pieceView === view}
            title={t(`pieceView.${view}`)}
            onClick={() => setPieceView(view)}
          >
            {t(`compartment.view.${view}`)}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="button"
        disabled={!hasDoors}
        title={hasDoors ? undefined : t('compartment.noDoors')}
        onClick={togglePieceDoors}
      >
        <span className="piece-bar__either">
          <span data-shown={!(doorsHidden && hasDoors)}>{t('compartment.hideDoors')}</span>
          <span data-shown={doorsHidden && hasDoors}>{t('compartment.showDoors')}</span>
        </span>
      </button>
      <button type="button" className="button button--done" onClick={exitPieceEditor}>
        {t('compartment.done')}
      </button>
    </div>
  )
}
