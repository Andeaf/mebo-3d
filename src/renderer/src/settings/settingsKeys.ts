import { focusedControl, keyCommand } from '../viewport/keymap'

let closeScreen: (() => void) | null = null

window.addEventListener(
  'keydown',
  (event) => {
    if (closeScreen === null) {
      return
    }
    const command = keyCommand(event)
    const control = focusedControl(event.target)
    if (command === null || control === 'text' || control === 'dropdown') {
      return
    }
    event.stopImmediatePropagation()
    if (command === 'undo' || command === 'redo') {
      event.preventDefault()
    }
    if (command === 'escape') {
      closeScreen()
    }
  },
  true
)

export function holdSettingsKeys(close: () => void): () => void {
  closeScreen = close
  return () => {
    if (closeScreen === close) {
      closeScreen = null
    }
  }
}
