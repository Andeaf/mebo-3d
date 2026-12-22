import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { holdPendingField, releasePendingField, type PendingField } from './pendingField'

interface DraftInputProps {
  readonly value: string
  readonly onChange: (event: ChangeEvent<HTMLInputElement>) => void
  readonly onBlur: () => void
  readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
}

interface Draft {
  readonly inputProps: DraftInputProps
  readonly setText: (element: HTMLInputElement, text: string) => void
}

export function useDraft(shown: string, onCommit: (text: string) => void): Draft {
  const [draft, setDraft] = useState<string | null>(null)
  const textRef = useRef<string | null>(null)
  const fieldRef = useRef<PendingField | null>(null)
  const commitRef = useRef(onCommit)
  commitRef.current = onCommit

  const drop = (): void => {
    textRef.current = null
    releasePendingField(fieldRef.current)
    fieldRef.current = null
    setDraft(null)
  }

  const commit = (): void => {
    const text = textRef.current
    if (text !== null) {
      drop()
      commitRef.current(text)
    }
  }

  const setText = (element: HTMLInputElement, text: string): void => {
    if (text === shown) {
      drop()
      return
    }
    textRef.current = text
    setDraft(text)
    fieldRef.current ??= { element, commit }
    holdPendingField(fieldRef.current)
  }

  useEffect(
    () => () => {
      releasePendingField(fieldRef.current)
      fieldRef.current = null
      textRef.current = null
    },
    []
  )

  return {
    inputProps: {
      value: draft ?? shown,
      onChange: (event) => setText(event.currentTarget, event.currentTarget.value),
      onBlur: commit,
      onKeyDown: (event) => {
        if (event.key === 'Enter') {
          commit()
          event.currentTarget.blur()
        } else if (event.key === 'Escape') {
          drop()
          event.currentTarget.blur()
        }
      }
    },
    setText
  }
}
