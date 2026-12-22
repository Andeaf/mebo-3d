import { useState, type ReactElement } from 'react'
import { WORKTOP_LIMITS, type WorktopSettings } from '@core/worktop'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { DimensionField } from './DimensionField'
import { MaterialSelect } from './MaterialSelect'

/**
 * Worktop settings for the whole scene, collapsed by default like the room:
 * set once per project and then mostly left alone. Nothing here stores a
 * slab — the three values are the design, the slabs are derived from them
 * and the cabinets on every render.
 */
export function WorktopPanel(): ReactElement {
  const t = useT()
  const worktop = useAppStore((state) => state.scene.worktop)
  const updateWorktop = useAppStore((state) => state.updateWorktop)
  const [open, setOpen] = useState(false)

  /** A discrete change (the checkbox, a material): one undo entry each. */
  const patch = (next: Partial<WorktopSettings>): void => updateWorktop({ ...worktop, ...next })
  /** A slider: a burst on the same field is one undo entry. */
  const burst = (next: Partial<WorktopSettings>): void =>
    updateWorktop({ ...worktop, ...next }, Object.keys(next).join('+'))

  return (
    <section className="panel">
      <button
        type="button"
        className="panel__collapse"
        aria-expanded={open}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        <span className="panel__title panel__title--inline">{t('worktop.title')}</span>
        <span className="panel__collapse-mark" aria-hidden="true">
          {open ? '−' : '+'}
        </span>
      </button>

      {open && (
        <>
          <div className="field">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={worktop.enabled}
                onChange={(event) => patch({ enabled: event.target.checked })}
              />
              {t('worktop.enabled')}
            </label>
          </div>
          {worktop.enabled && (
            <>
              <MaterialSelect
                id="worktop-material"
                labelKey="worktop.material"
                category="worktop"
                value={worktop.materialId}
                onChange={(materialId) => patch({ materialId })}
              />
              <DimensionField
                labelKey="worktop.overhang"
                value={worktop.frontOverhangMm}
                min={WORKTOP_LIMITS.frontOverhangMm.min}
                max={WORKTOP_LIMITS.frontOverhangMm.max}
                step={5}
                onChange={(frontOverhangMm) => burst({ frontOverhangMm })}
              />
            </>
          )}
        </>
      )}
    </section>
  )
}
