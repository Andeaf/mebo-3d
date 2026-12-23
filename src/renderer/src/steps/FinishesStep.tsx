import { useState, type ReactElement } from 'react'
import { PLINTH_LIMITS } from '@core/plinth'
import { WORKTOP_LIMITS } from '@core/worktop'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { DimensionField } from '../panels/DimensionField'
import { isFrontBoard, isPlinthBoard, isWorktop } from '../panels/materialChoices'
import { MaterialSelect } from '../panels/MaterialSelect'
import { MaterialsStatus } from '../panels/MaterialsStatus'
import { ChevronIcon } from '../shell/icons'
import { Swatches } from './Swatches'

function OwnFronts(): ReactElement | null {
  const t = useT()
  const count = useAppStore(
    (state) => state.scene.cabinets.filter((cabinet) => cabinet.frontMaterialId !== null).length
  )
  const clearFrontOverrides = useAppStore((state) => state.clearFrontOverrides)
  return count === 0 ? null : (
    <div className="own-fronts">
      <span>{t('finishes.ownFronts').replace('{count}', String(count))}</span>
      <button type="button" className="button" onClick={clearFrontOverrides}>
        {t('finishes.useEverywhere')}
      </button>
    </div>
  )
}

function WorktopOptions(): ReactElement {
  const t = useT()
  const worktop = useAppStore((state) => state.scene.worktop)
  const updateWorktop = useAppStore((state) => state.updateWorktop)
  return (
    <>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={worktop.enabled}
          onChange={(event) => updateWorktop({ ...worktop, enabled: event.target.checked })}
        />
        {t('worktop.enabled')}
      </label>
      {worktop.enabled && (
        <DimensionField
          labelKey="worktop.overhang"
          slider={false}
          value={worktop.frontOverhangMm}
          min={WORKTOP_LIMITS.frontOverhangMm.min}
          max={WORKTOP_LIMITS.frontOverhangMm.max}
          onChange={(frontOverhangMm) => updateWorktop({ ...worktop, frontOverhangMm }, 'frontOverhangMm')}
        />
      )}
    </>
  )
}

export function FinishesStep(): ReactElement {
  const t = useT()
  const frontMaterialId = useAppStore((state) => state.scene.frontMaterialId)
  const worktop = useAppStore((state) => state.scene.worktop)
  const plinth = useAppStore((state) => state.scene.plinth)
  const hasExamples = useAppStore(
    (state) => !state.customerView && (state.priceDb?.materials.some((material) => material.example === true) ?? false)
  )
  const setProjectFront = useAppStore((state) => state.setProjectFront)
  const updateWorktop = useAppStore((state) => state.updateWorktop)
  const updatePlinth = useAppStore((state) => state.updatePlinth)
  const [more, setMore] = useState(false)

  return (
    <section className="step" aria-labelledby="fronts-title">
      <h2 id="fronts-title" className="step__title">
        {t('finishes.fronts')}
      </h2>
      <MaterialsStatus />
      <Swatches
        label={t('finishes.fronts')}
        accepts={isFrontBoard}
        value={frontMaterialId}
        onChange={setProjectFront}
      />
      {hasExamples && <p className="note note--small">* {t('finishes.example')}</p>}
      <OwnFronts />
      <h3 className="step__subtitle">{t('finishes.worktop')}</h3>
      <Swatches
        label={t('finishes.worktop')}
        accepts={isWorktop}
        columns={2}
        value={worktop.enabled ? worktop.materialId : null}
        onChange={(materialId) => updateWorktop({ ...worktop, enabled: true, materialId })}
      />
      <DimensionField
        labelKey="finishes.plinthHeight"
        slider={false}
        value={plinth.heightMm}
        min={PLINTH_LIMITS.heightMm.min}
        max={PLINTH_LIMITS.heightMm.max}
        onChange={(heightMm) => updatePlinth({ heightMm }, 'heightMm')}
      />
      <button
        type="button"
        className="button button--wide button--disclosure"
        aria-expanded={more}
        onClick={() => setMore((open) => !open)}
      >
        {t('finishes.more')}
        <ChevronIcon to={more ? 'up' : 'down'} />
      </button>
      {more && (
        <div className="step__more">
          <WorktopOptions />
          <MaterialSelect
            id="plinth-material"
            labelKey="finishes.plinthMaterial"
            accepts={isPlinthBoard}
            value={plinth.materialId}
            onChange={(materialId) => updatePlinth({ materialId })}
          />
        </div>
      )}
    </section>
  )
}
