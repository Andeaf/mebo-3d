import type { ReactElement } from 'react'
import { useDraft } from '../panels/useDraft'

interface TextEntryProps {
  readonly id: string
  readonly label: string
  readonly value: string
  readonly maxLength: number
  readonly rows?: number
  readonly onChange: (value: string) => void
}

export function TextEntry({ id, label, value, maxLength, rows, onChange }: TextEntryProps): ReactElement {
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
    </div>
  )
}
