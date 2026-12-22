import type { ReactElement } from 'react'
import { useT, type TranslationKey } from '../i18n'

interface StepperProps {
  readonly labelKey: TranslationKey
  readonly value: number
  readonly min: number
  readonly max: number
  readonly onChange: (value: number) => void
}

export function Stepper({ labelKey, value, min, max, onChange }: StepperProps): ReactElement {
  const t = useT()
  return (
    <div className="field field--row" role="group" aria-label={t(labelKey)}>
      <span className="field__label">{t(labelKey)}</span>
      <span className="stepper">
        <button
          type="button"
          className="button button--square"
          aria-label={`${t(labelKey)}: ${t('stepper.fewer')}`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <output className="stepper__value">{value}</output>
        <button
          type="button"
          className="button button--square"
          aria-label={`${t(labelKey)}: ${t('stepper.more')}`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </span>
    </div>
  )
}
