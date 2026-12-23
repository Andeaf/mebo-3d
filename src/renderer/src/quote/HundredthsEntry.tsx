import type { ReactElement } from 'react'
import { useDraft } from '../panels/useDraft'
import { hundredthsAsText, hundredthsFromText } from './hundredths'

interface HundredthsEntryProps {
  readonly id: string
  readonly label: string
  readonly unit: string
  readonly decimals: 'always' | 'when-needed'
  readonly value: number
  readonly max: number
  readonly onChange: (hundredths: number) => void
}

export function HundredthsEntry({ id, label, unit, decimals, value, max, onChange }: HundredthsEntryProps): ReactElement {
  const { inputProps } = useDraft(hundredthsAsText(value, decimals), (text) => {
    const typed = hundredthsFromText(text)
    if (typed !== null && typed <= max && typed !== value) {
      onChange(typed)
    }
  })
  return (
    <div className="quote-entry">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <span className="quote-entry__amount">
        <input
          {...inputProps}
          id={id}
          className="field__text"
          type="text"
          inputMode="decimal"
          autoComplete="off"
        />
        <span className="quote-entry__unit">{unit}</span>
      </span>
    </div>
  )
}
