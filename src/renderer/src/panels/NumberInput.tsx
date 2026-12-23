import { useEffect, useRef, type PointerEvent, type ReactElement, type Ref } from 'react'
import { parseNumberText, stepNumber, type StepDirection } from '@core/numberText'
import { useT } from '../i18n'
import { startHold, type HoldTrigger } from './hold'
import { useDraft } from './useDraft'

const FINE_STEP = 1

interface NumberInputProps {
  readonly id?: string
  readonly name: string
  readonly value: number
  readonly min: number
  readonly max: number
  readonly step?: number
  readonly arrows?: boolean
  readonly showUnit?: boolean
  readonly inputRef?: Ref<HTMLInputElement>
  readonly onCommit: (value: number) => void
}

function leaveOtherField(own: HTMLElement): void {
  const active = document.activeElement
  if (active instanceof HTMLElement && active.matches('input, select, textarea') && !own.contains(active)) {
    active.blur()
  }
}

export function NumberInput({
  id,
  name,
  value,
  min,
  max,
  step = 10,
  arrows = true,
  showUnit = true,
  inputRef,
  onCommit
}: NumberInputProps): ReactElement {
  const t = useT()
  const focusingClickRef = useRef(false)
  const wrapRef = useRef<HTMLSpanElement | null>(null)
  const endHoldRef = useRef<(() => void) | null>(null)
  const latestRef = useRef({ value, min, max, onCommit })
  latestRef.current = { value, min, max, onCommit }
  const { inputProps, isPending, take } = useDraft(String(value), (text) => {
    const parsed = parseNumberText(text)
    if (parsed !== null && parsed !== value) {
      onCommit(parsed)
    }
  })

  useEffect(() => () => endHoldRef.current?.(), [])

  const canStep = (direction: StepDirection): boolean =>
    isPending || (direction === 1 ? value < max : value > min)

  const hold = (trigger: HoldTrigger, direction: StepDirection, fine: boolean): void => {
    if (!canStep(direction)) {
      return
    }
    let first = true
    let before = value
    endHoldRef.current = startHold(trigger, () => {
      const now = latestRef.current
      const text = first ? take() : null
      const typed = text === null ? null : parseNumberText(text)
      if (!first && now.value === before) {
        return false
      }
      first = false
      const start = typed === null ? now.value : Math.min(now.max, Math.max(now.min, typed))
      const next = stepNumber(start, direction, fine ? FINE_STEP : step, now.min, now.max)
      if (next === now.value) {
        return false
      }
      before = now.value
      now.onCommit(next)
      return true
    })
  }

  const arrow = (direction: StepDirection): ReactElement => (
    <button
      type="button"
      className="field__arrow"
      tabIndex={-1}
      aria-label={t(direction === 1 ? 'number.more' : 'number.less').replace('{name}', name)}
      aria-disabled={!canStep(direction)}
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={(event: PointerEvent) => {
        if (event.button === 0) {
          if (wrapRef.current !== null) {
            leaveOtherField(wrapRef.current)
          }
          hold({ kind: 'pointer', pointerId: event.pointerId }, direction, event.shiftKey)
        }
      }}
      onClick={(event) => {
        if (event.detail === 0) {
          hold({ kind: 'key', key: '' }, direction, event.shiftKey)
          endHoldRef.current?.()
        }
      }}
    >
      <svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true">
        <path d={direction === 1 ? 'M1 5l4-4 4 4' : 'M1 1l4 4 4-4'} fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    </button>
  )

  return (
    <span
      ref={wrapRef}
      className={arrows ? 'field__number-wrap field__number-wrap--arrows' : 'field__number-wrap'}
    >
      <input
        {...inputProps}
        ref={inputRef}
        id={id}
        className={showUnit ? 'field__number' : 'field__number field__number--bare'}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={name}
        onBlur={() => {
          endHoldRef.current?.()
          inputProps.onBlur()
        }}
        onPointerDown={(event) => {
          focusingClickRef.current = document.activeElement !== event.currentTarget
        }}
        onClick={(event) => {
          const { selectionStart, selectionEnd } = event.currentTarget
          if (focusingClickRef.current && selectionStart === selectionEnd) {
            event.currentTarget.select()
          }
        }}
        onKeyDown={(event) => {
          const direction = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : null
          if (direction !== null && !event.ctrlKey && !event.altKey && !event.metaKey) {
            event.preventDefault()
            if (!event.repeat) {
              hold({ kind: 'key', key: event.key }, direction, event.shiftKey)
            }
            return
          }
          inputProps.onKeyDown(event)
        }}
      />
      {showUnit && <span className="field__unit">{t('unit.mm')}</span>}
      {arrows && (
        <span className="field__arrows">
          {arrow(1)}
          {arrow(-1)}
        </span>
      )}
    </span>
  )
}
