import type { ReactElement } from 'react'

export interface SegmentedOption<V> {
  readonly value: V
  readonly label: string
  readonly disabledReason?: string
}

interface SegmentedProps<V> {
  readonly label: string
  readonly options: readonly SegmentedOption<V>[]
  readonly value: V
  readonly onChange: (value: V) => void
}

export function Segmented<V extends string | number>({
  label,
  options,
  value,
  onChange
}: SegmentedProps<V>): ReactElement {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="segmented__option"
          aria-pressed={option.value === value}
          disabled={option.disabledReason !== undefined}
          title={option.disabledReason}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
