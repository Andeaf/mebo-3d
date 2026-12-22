import type { ReactElement } from 'react'
import { useT, type TranslationKey } from '../i18n'
import { useDraft } from './useDraft'

interface TextFieldProps {
  readonly id: string
  readonly labelKey: TranslationKey
  readonly placeholderKey: TranslationKey
  readonly value: string
  readonly maxLength: number
  readonly onChange: (value: string) => void
}

/** Single-line text; commits on blur/Enter so every keystroke is not a scene change. */
export function TextField({
  id,
  labelKey,
  placeholderKey,
  value,
  maxLength,
  onChange
}: TextFieldProps): ReactElement {
  const t = useT()
  const { inputProps } = useDraft(value, (text) => {
    const trimmed = text.trim()
    if (trimmed !== value) {
      onChange(trimmed)
    }
  })

  return (
    <div className="field">
      <div className="field__head">
        <label className="field__label" htmlFor={id}>
          {t(labelKey)}
        </label>
      </div>
      <input
        {...inputProps}
        id={id}
        className="field__text"
        type="text"
        maxLength={maxLength}
        placeholder={t(placeholderKey)}
      />
    </div>
  )
}
