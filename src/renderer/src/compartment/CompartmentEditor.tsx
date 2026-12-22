import type { ReactElement } from 'react'
import { resizePiece } from '@core/compartment/edit'
import { COMPARTMENT_PIECE_LIMITS, type CompartmentPieceSpec } from '@core/compartment/spec'
import { compartmentPieceOf } from '@core/design'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { DimensionField } from '../panels/DimensionField'

const SIZES = [
  ['widthMm', 'params.width'],
  ['heightMm', 'params.height'],
  ['depthMm', 'params.depth']
] as const

export function CompartmentEditor({ spec }: { readonly spec: CompartmentPieceSpec }): ReactElement {
  const t = useT()
  const updateSelectedDesign = useAppStore((state) => state.updateSelectedDesign)
  const exitPieceEditor = useAppStore((state) => state.exitPieceEditor)
  return (
    <section className="step" aria-labelledby="compartment-title">
      <h2 id="compartment-title" className="step__title">
        {t('compartment.piece')}
      </h2>
      {SIZES.map(([field, label]) => (
        <DimensionField
          key={field}
          id={`compartment-${field}`}
          labelKey={label}
          value={spec[field]}
          min={COMPARTMENT_PIECE_LIMITS[field].min}
          max={COMPARTMENT_PIECE_LIMITS[field].max}
          onChange={(value) => updateSelectedDesign(compartmentPieceOf(resizePiece(spec, { [field]: value })), field)}
        />
      ))}
      <button type="button" className="button button--primary" onClick={exitPieceEditor}>
        {t('compartment.done')}
      </button>
    </section>
  )
}
