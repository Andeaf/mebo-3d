import { useEffect, useRef, useState, type ReactElement } from 'react'
import { resizePiece } from '@core/compartment/edit'
import {
  COMPARTMENT_PIECE_LIMITS,
  DEFAULT_HANGING_HEIGHT_MM,
  type CompartmentPieceSpec
} from '@core/compartment/spec'
import { compartmentPieceOf } from '@core/design'
import type { PlacedCabinet } from '@core/scene'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { NumberInput } from '../panels/NumberInput'
import { ChevronIcon } from '../shell/icons'
import { Choices } from './Choices'
import { CompartmentFields } from './CompartmentFields'
import { MoreFields } from './MoreFields'
import { useEscape } from './useEscape'

const SIZES = [
  ['widthMm', 'compartment.width'],
  ['heightMm', 'compartment.height'],
  ['depthMm', 'compartment.depth']
] as const

interface CompartmentEditorProps {
  readonly placed: PlacedCabinet
  readonly spec: CompartmentPieceSpec
}

function PieceFields({ spec }: { readonly spec: CompartmentPieceSpec }): ReactElement {
  const t = useT()
  const updateSelectedDesign = useAppStore((state) => state.updateSelectedDesign)
  const hangs = spec.mountingHeightMm > 0
  return (
    <section aria-labelledby="compartment-piece">
      <div className="part-panel__head">
        <h2 id="compartment-piece" className="step__title">
          {t('compartment.piece')}
        </h2>
        <Choices
          label={t('compartment.placing')}
          choices={[
            { value: false, label: t('compartment.floor') },
            { value: true, label: t('compartment.wall') }
          ]}
          value={hangs}
          onChoose={(onWall) => {
            if (onWall !== hangs) {
              updateSelectedDesign(
                compartmentPieceOf({
                  ...spec,
                  mountingHeightMm: onWall ? DEFAULT_HANGING_HEIGHT_MM : 0,
                  onPlinth: false
                })
              )
            }
          }}
        />
      </div>
      <div className="part-panel__sizes">
        {SIZES.map(([field, label]) => (
          <div key={field}>
            <label className="part-panel__label" htmlFor={`compartment-${field}`}>
              {t(label)}
            </label>
            <NumberInput
              id={`compartment-${field}`}
              value={spec[field]}
              min={COMPARTMENT_PIECE_LIMITS[field].min}
              max={COMPARTMENT_PIECE_LIMITS[field].max}
              onCommit={(value) =>
                updateSelectedDesign(
                  compartmentPieceOf(resizePiece(spec, { [field]: Math.round(value) })),
                  field
                )
              }
            />
          </div>
        ))}
      </div>
    </section>
  )
}

export function CompartmentEditor({ placed, spec }: CompartmentEditorProps): ReactElement {
  const t = useT()
  const [more, setMore] = useState(false)
  const [asking, setAsking] = useState(false)
  const moreRef = useRef<HTMLDivElement | null>(null)
  useEscape(more && !asking, () => setMore(false))
  useEffect(() => {
    if (more) {
      moreRef.current?.scrollIntoView({ block: 'start' })
    }
  }, [more])
  return (
    <div className="part-panel">
      <PieceFields spec={spec} />
      <CompartmentFields spec={spec} />
      <div ref={moreRef} className="part-panel__more">
        <button
          type="button"
          className="button button--wide"
          aria-expanded={more}
          aria-controls="compartment-more"
          onClick={() => setMore(!more)}
        >
          {t('compartment.more')}
          <ChevronIcon to={more ? 'up' : 'down'} />
        </button>
        {more && <MoreFields placed={placed} spec={spec} asking={asking} setAsking={setAsking} />}
      </div>
    </div>
  )
}
