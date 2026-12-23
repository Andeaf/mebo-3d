import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { holdPendingField, releasePendingField, type PendingField } from './pendingField'

type TextElement = HTMLInputElement | HTMLTextAreaElement

interface DraftInputProps {
  readonly value: string
  readonly onChange: (event: ChangeEvent<TextElement>) => void
  readonly onBlur: () => void
  readonly onKeyDown: (event: KeyboardEvent<TextElement>) => void
}

interface Draft {
  readonly inputProps: DraftInputProps
  readonly isPending: boolean
  readonly take: () => string | null
}

export function useDraft(shown: string, onCommit: (text: string) => void): Draft {
  const [draft, setDraft] = useState<string | null>(null)
  const textRef = useRef<string | null>(null)
  const typedRef = useRef(false)
  const fieldRef = useRef<PendingField | null>(null)
  const commitRef = useRef(onCommit)
  commitRef.current = onCommit

  const drop = (): void => {
    textRef.current = null
    releasePendingField(fieldRef.current)
    fieldRef.current = null
    setDraft(null)
  }

  const take = (): string | null => {
    typedRef.current = false
    const text = textRef.current
    if (text !== null) {
      drop()
    }
    return text
  }

  const commit = (): void => {
    const text = take()
    if (text !== null) {
      commitRef.current(text)
    }
  }

  const setText = (element: TextElement, text: string): void => {
    if (text === shown) {
      drop()
      return
    }
    textRef.current = text
    setDraft(text)
    fieldRef.current ??= { element: element.closest('.field__number-wrap') ?? element, commit }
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
      onChange: (event) => {
        typedRef.current = true
        setText(event.currentTarget, event.currentTarget.value)
      },
      onBlur: commit,
      onKeyDown: (event) => {
        if (event.key === 'Enter') {
          commit()
          event.currentTarget.blur()
        } else if (event.key === 'Escape') {
          drop()
          event.currentTarget.blur()
        } else if (typedRef.current && (event.ctrlKey || event.metaKey) && /^[zy]$/i.test(event.key)) {
          event.stopPropagation()
        }
      }
    },
    isPending: draft !== null,
    take
  }
}
