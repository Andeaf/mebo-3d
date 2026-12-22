import type { ReactElement } from 'react'
import { drawerNumberOf, panelBoxSize, panelNumberOf, type CustomPieceSpec } from '@core/customPiece'
import { useAppStore } from '@state/store'
import { useT, type Translate } from '../i18n'

interface NamedSize {
  readonly name: string
  readonly size: readonly number[]
}

function shownElement(t: Translate, spec: CustomPieceSpec, elementId: string | null): NamedSize {
  const panel = spec.panels.find((candidate) => candidate.id === elementId)
  if (panel !== undefined) {
    const { x, y, z } = panelBoxSize(panel)
    return { name: `${t('panel.name')} ${panelNumberOf(panel.id)}`, size: [x, y, z] }
  }
  const drawer = spec.drawers.find((candidate) => candidate.id === elementId)
  if (drawer !== undefined) {
    return {
      name: `${t('drawer.name')} ${drawerNumberOf(drawer.id)}`,
      size: [drawer.widthMm, drawer.heightMm]
    }
  }
  return {
    name: spec.name === '' ? t('kind.custom-piece') : spec.name,
    size: [spec.widthMm, spec.heightMm, spec.depthMm]
  }
}

export function PieceBar({ spec }: { readonly spec: CustomPieceSpec }): ReactElement {
  const t = useT()
  const selectedElementId = useAppStore((state) => state.editor.selectedElementId)
  const showDimensions = useAppStore((state) => state.showDimensions)
  const toggleDimensions = useAppStore((state) => state.toggleDimensions)
  const exitPieceEditor = useAppStore((state) => state.exitPieceEditor)
  const { name, size } = shownElement(t, spec, selectedElementId)

  return (
    <section className="bar" aria-label={t('selection.label')}>
      <div className="bar__row">
        <div className="bar__name">
          <strong title={name}>{name}</strong>
          <span>
            {size.join(' × ')} {t('unit.mm')}
          </span>
        </div>
        <button type="button" className="button" aria-pressed={showDimensions} onClick={toggleDimensions}>
          {t('toolbar.dimensions')}
        </button>
        <button type="button" className="button button--primary" onClick={exitPieceEditor}>
          {t('piece.done')}
        </button>
      </div>
    </section>
  )
}
