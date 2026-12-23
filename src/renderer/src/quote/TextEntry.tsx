import type { ReactElement } from 'react'
import { useT } from '../i18n'
import { useDraft } from '../panels/useDraft'
import { withValues } from './words'

interface TextEntryProps {
  readonly id: string
  readonly label: string
  readonly value: string
  readonly maxLength: number
  readonly rows?: number
  readonly onChange: (value: string) => void
}

export function TextEntry({ id, label, value, maxLength, rows, onChange }: TextEntryProps): ReactElement {
  const t = useT()
  const { inputProps } = useDraft(value, (text) => {
    const trimmed = text.trim()
    if (trimmed !== value) {
      onChange(trimmed)
    }
  })
  return (
    <div className="quote-entry">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {rows === undefined ? (
        <input {...inputProps} id={id} className="field__text" type="text" autoComplete="off" maxLength={maxLength} />
      ) : (
        <textarea
          {...inputProps}
          id={id}
          className="field__text quote-entry__lines"
          rows={rows}
          maxLength={maxLength}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') {
              inputProps.onKeyDown(event)
            }
          }}
        />
      )}
      {rows !== undefined && inputProps.value.length >= maxLength && (
        <p className="quote-entry__full" role="status">
          {withValues(t('quote.textFull'), { count: String(maxLength) })}
        </p>
      )}
    </div>
  )
}
