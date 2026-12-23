import { useAppStore } from '@state/store'

const FIRST_REPEAT_MS = 400
const REPEAT_MS = 80
const MODIFIERS = ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock']

export type HoldTrigger =
  | { readonly kind: 'pointer'; readonly pointerId: number }
  | { readonly kind: 'key'; readonly key: string }

let running: (() => void) | null = null

export function endHold(): void {
  running?.()
}

export function startHold(trigger: HoldTrigger, step: () => boolean): (() => void) | null {
  endHold()
  const store = useAppStore.getState
  if (store().gestureBase !== null) {
    return null
  }
  store().beginGesture()
  const listening = new AbortController()
  let timer: number | undefined

  const end = (): void => {
    if (running !== end) {
      return
    }
    running = null
    window.clearTimeout(timer)
    listening.abort()
    store().endGesture()
  }
  running = end

  const repeat = (): void => {
    if (store().gestureBase === null) {
      end()
    } else if (step()) {
      timer = window.setTimeout(repeat, REPEAT_MS)
    }
  }

  const options = { capture: true, signal: listening.signal }
  const onPointerEnd = (event: PointerEvent): void => {
    if (trigger.kind === 'pointer' && event.pointerId === trigger.pointerId) {
      end()
    }
  }
  window.addEventListener('pointerup', onPointerEnd, options)
  window.addEventListener('pointercancel', onPointerEnd, options)
  window.addEventListener('pointerdown', end, options)
  window.addEventListener(
    'blur',
    (event) => {
      if (event.target === window) {
        end()
      }
    },
    options
  )
  window.addEventListener(
    'keyup',
    (event) => {
      if (trigger.kind === 'key' && event.key === trigger.key) {
        end()
      }
    },
    options
  )
  window.addEventListener(
    'keydown',
    (event) => {
      if (MODIFIERS.includes(event.key) || (trigger.kind === 'key' && event.key === trigger.key)) {
        return
      }
      end()
      if (trigger.kind === 'pointer' && event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
      }
    },
    options
  )

  if (step()) {
    timer = window.setTimeout(repeat, FIRST_REPEAT_MS)
  }
  return end
}
