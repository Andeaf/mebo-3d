import { useEffect, useRef } from 'react'
import { focusedControl } from '../viewport/keymap'

export function useEscape(active: boolean, onEscape: () => void): void {
  const latest = useRef(onEscape)
  latest.current = onEscape
  useEffect(() => {
    if (!active) {
      return undefined
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      const control = focusedControl(event.target)
      if (event.key === 'Escape' && control !== 'text' && control !== 'dropdown') {
        event.stopImmediatePropagation()
        latest.current()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [active])
}
