import { useRef, useState, type ReactElement } from 'react'
import { useT } from '../i18n'
import { NumberInput } from '../panels/NumberInput'
import { filled, shownMm } from './problemText'

interface SizeTagProps {
  readonly id: string
  readonly what: string
  readonly mm: number
  readonly min: number
  readonly max: number
  readonly x: number
  readonly y: number
  readonly own?: boolean
  readonly onCommit: (mm: number) => void
  readonly onUnlock?: () => void
}

function LockIcon(): ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
    </svg>
  )
}

export function SizeTag({
  id,
  what,
  mm,
  min,
  max,
  x,
  y,
  own = false,
  onCommit,
  onUnlock
}: SizeTagProps): ReactElement {
  const t = useT()
  const [typing, setTyping] = useState(false)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const byKeyRef = useRef(false)
  const value = Math.round(mm * 10) / 10
  const label = filled(t('compartment.size'), { what, mm: shownMm(t, value) })
  const unlock = filled(t('compartment.unlock'), { what })
  return (
    <div className={typing ? 'size-tag size-tag--typing' : 'size-tag'} style={{ left: x, top: y }} data-size={id}>
      {typing ? (
        <span
          onKeyDownCapture={(event) => {
            byKeyRef.current = event.key === 'Enter' || event.key === 'Escape'
          }}
          onBlur={() => {
            setTyping(false)
            if (byKeyRef.current) {
              requestAnimationFrame(() => buttonRef.current?.focus())
            }
          }}
        >
          <NumberInput
            id={`size-${id}`}
            inputRef={(element) => {
              if (element !== null && document.activeElement !== element) {
                element.focus()
                element.select()
              }
            }}
            value={value}
            min={min}
            max={max}
            name={what}
            showUnit={false}
            onCommit={onCommit}
          />
        </span>
      ) : (
        <>
          {onUnlock !== undefined && (
            <button type="button" className="size-tag__lock" title={unlock} aria-label={unlock} onClick={onUnlock}>
              <LockIcon />
            </button>
          )}
          <button
            ref={buttonRef}
            type="button"
            className={own ? 'size-tag__mm size-tag__mm--own' : 'size-tag__mm'}
            title={label}
            aria-label={label}
            onClick={() => {
              byKeyRef.current = false
              setTyping(true)
            }}
          >
            {shownMm(t, value)}
          </button>
        </>
      )}
    </div>
  )
}
