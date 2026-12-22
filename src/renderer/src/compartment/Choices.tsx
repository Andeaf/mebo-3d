import type { ReactElement } from 'react'
import type { PieceProblem } from '@core/compartment/check'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { problemText } from './problemText'

export interface Choice<V> {
  readonly value: V
  readonly label: string
  readonly name?: string
  readonly problem?: PieceProblem | null
  readonly disabledReason?: string
}

interface ChoicesProps<V> {
  readonly label: string
  readonly choices: readonly Choice<V>[]
  readonly value: V | null
  readonly onChoose: (value: V) => void
}

export function Choices<V extends string | number | boolean>({
  label,
  choices,
  value,
  onChoose
}: ChoicesProps<V>): ReactElement {
  const t = useT()
  const refusePiece = useAppStore((state) => state.refusePiece)
  return (
    <div className="segmented" role="group" aria-label={label}>
      {choices.map(({ value: own, label: text, name, problem = null, disabledReason }) => (
        <button
          key={String(own)}
          type="button"
          className="segmented__option"
          aria-label={name}
          aria-pressed={own === value}
          aria-disabled={problem !== null}
          disabled={disabledReason !== undefined}
          title={disabledReason ?? (problem === null ? undefined : problemText(t, problem))}
          onClick={() => (problem === null ? onChoose(own) : refusePiece(problem))}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
