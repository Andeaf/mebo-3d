import type { ReactElement } from 'react'
import { useT, type TranslationKey } from '../i18n'
import { NumberInput } from './NumberInput'

interface DimensionFieldProps {
  readonly labelKey: TranslationKey
  /** The input's DOM id; defaults to `dim-<labelKey>`. Pass one when the same label appears twice on screen. */
  readonly id?: string
  readonly value: number
  readonly min: number
  readonly max: number
  /** Slider step in mm (the numeric input always takes whole mm); 10 for the sizes of a custom piece. */
  readonly step?: number
  readonly slider?: boolean
  readonly onChange: (value: number) => void
}

/**
 * One dimension in millimetres: a numeric input (`NumberInput`) that commits
 * on blur/Enter so intermediate keystrokes are not clamped away while typing,
 * and in the piece editor a slider that commits instantly. A degenerate limit
 * (min === max, e.g. the tall cabinet's fixed depth) shows as a read-only
 * value instead.
 */
export function DimensionField({
  labelKey,
  id = `dim-${labelKey}`,
  value,
  min,
  max,
  step = 10,
  slider = true,
  onChange
}: DimensionFieldProps): ReactElement {
  const t = useT()

  if (min === max) {
    return (
      <div className="field field--row">
        <span className="field__label">{t(labelKey)}</span>
        <span className="field__value">
          {value} {t('unit.mm')}
        </span>
      </div>
    )
  }

  return (
    <div className="field">
      <div className="field--row">
        <label className="field__label" htmlFor={id}>
          {t(labelKey)}
        </label>
        <NumberInput id={id} value={value} min={min} max={max} onCommit={onChange} />
      </div>
      {slider && (
        <input
          className="field__slider"
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label={t(labelKey)}
        />
      )}
    </div>
  )
}
