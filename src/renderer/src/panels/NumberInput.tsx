import type { ReactElement } from 'react'
import { parseNumberText, stepNumber } from '@core/numberText'
import { useT } from '../i18n'
import { useDraft } from './useDraft'

interface NumberInputProps {
  readonly id?: string
  readonly value: number
  readonly min: number
  readonly max: number
  readonly ariaLabel?: string
  readonly showUnit?: boolean
  /** Called on blur/Enter with the typed number; intermediate keystrokes are never committed. */
  readonly onCommit: (value: number) => void
}

/**
 * A number input that commits on blur/Enter, so a value being
 * typed is not clamped away keystroke by keystroke. Shows the prop value
 * again after the commit — which is how a rejected value snaps back.
 * Shared by the dimension sliders, the position fields and the hardware quantities.
 */
export function NumberInput({
  id,
  value,
  min,
  max,
  ariaLabel,
  showUnit = true,
  onCommit
}: NumberInputProps): ReactElement {
  const t = useT()
  const { inputProps, replaceText } = useDraft(String(value), (text) => {
    const parsed = parseNumberText(text)
    if (parsed !== null && parsed !== value) {
      onCommit(parsed)
    }
  })

  const input = (
    <input
      {...inputProps}
      id={id}
      className="field__number"
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={ariaLabel}
      onKeyDown={(event) => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          const current = parseNumberText(event.currentTarget.value) ?? value
          replaceText(event.currentTarget, String(stepNumber(current, event.key === 'ArrowUp' ? 1 : -1, min, max)))
        } else {
          inputProps.onKeyDown(event)
        }
      }}
    />
  )

  return showUnit ? (
    <span className="field__number-wrap">
      {input}
      <span className="field__unit">{t('unit.mm')}</span>
    </span>
  ) : (
    input
  )
}
