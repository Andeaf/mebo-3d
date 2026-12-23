import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { holdPendingField, releasePendingField, type PendingField } from '../panels/pendingField'

interface TextDraftProps {
  readonly value: string
  readonly onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void
  readonly onBlur: () => void
  readonly onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void
}

export function useTextDraft(shown: string, onCommit: (text: string) => void): TextDraftProps {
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

  useEffect(
    () => () => {
      releasePendingField(fieldRef.current)
      fieldRef.current = null
      textRef.current = null
    },
    []
  )

  return {
    value: draft ?? shown,
    onChange: ({ currentTarget }) => {
      const text = currentTarget.value
      if (text === shown) {
        drop()
        return
      }
      textRef.current = text
      setDraft(text)
      fieldRef.current ??= { element: currentTarget, commit }
      holdPendingField(fieldRef.current)
    },
    onBlur: commit,
    onKeyDown: (event) => {
      if (event.key === 'Escape') {
        drop()
        event.currentTarget.blur()
      }
    }
  }
}
