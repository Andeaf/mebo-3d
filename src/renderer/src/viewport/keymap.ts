/**
 * The keyboard map, as a pure function over the event so the bindings live
 * in one place and read like a table. Conventions follow the established
 * tools: Ctrl+Z undo, Ctrl+Y and Ctrl+Shift+Z redo, Escape cancels, R
 * rotates (the toolbar label says so), M toggles the piece editor's
 * dimension chains, arrow keys nudge by 1 mm and Shift+arrow by 10 mm
 * (the universal 2D convention), PageUp/PageDown nudge up/down, Delete
 * removes and Ctrl+D copies the selected cabinet. Alt is
 * not a key command: held during a gizmo drag it suppresses snapping
 * (`ElementGizmo`).
 *
 * Nudge axes are the two floor axes for the arrows (↑ = towards the back,
 * away from the default viewpoint) and Y for PgUp/PgDn. Whether they mean
 * the piece's axes (a panel) or the world's (a cabinet) is the caller's.
 */
export type NudgeAxis = 'x' | 'y' | 'z'

export interface NudgeCommand {
  readonly kind: 'nudge'
  readonly axis: NudgeAxis
  readonly direction: 1 | -1
  /** Shift held: 10 mm instead of 1 mm. */
  readonly coarse: boolean
}

export type KeyCommand =
  | 'undo'
  | 'redo'
  | 'rotate'
  | 'escape'
  | 'toggle-dimensions'
  | 'delete'
  | 'duplicate'
  | NudgeCommand

export type KeyInput = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>

export const NUDGE_STEP_MM = 1
export const NUDGE_COARSE_STEP_MM = 10

const NUDGE_KEYS: Readonly<Record<string, Pick<NudgeCommand, 'axis' | 'direction'>>> = {
  arrowleft: { axis: 'x', direction: -1 },
  arrowright: { axis: 'x', direction: 1 },
  arrowup: { axis: 'z', direction: -1 },
  arrowdown: { axis: 'z', direction: 1 },
  pageup: { axis: 'y', direction: 1 },
  pagedown: { axis: 'y', direction: -1 }
}

export function keyCommand(event: KeyInput): KeyCommand | null {
  const key = event.key.toLowerCase()
  const mod = event.ctrlKey || event.metaKey
  if (mod && key === 'z') {
    return event.shiftKey ? 'redo' : 'undo'
  }
  if (mod && key === 'y' && !event.shiftKey) {
    return 'redo'
  }
  if (mod && key === 'd' && !event.shiftKey && !event.altKey) {
    return 'duplicate'
  }
  if (!mod && !event.altKey && !event.shiftKey && key === 'delete') {
    return 'delete'
  }
  if (!mod && !event.altKey && key === 'r') {
    return 'rotate'
  }
  // M: the piece editor's dimension chains (maatlijnen) on or off.
  if (!mod && !event.altKey && key === 'm') {
    return 'toggle-dimensions'
  }
  if (key === 'escape') {
    return 'escape'
  }
  const nudge = NUDGE_KEYS[key]
  if (nudge !== undefined && !mod && !event.altKey) {
    return { kind: 'nudge', ...nudge, coarse: event.shiftKey }
  }
  return null
}

/** The signed distance a nudge command moves, in mm. */
export function nudgeDistanceMm(command: NudgeCommand): number {
  return command.direction * (command.coarse ? NUDGE_COARSE_STEP_MM : NUDGE_STEP_MM)
}

export type FocusedControl = 'text' | 'slider' | 'dropdown' | 'other'

export function focusedControl(target: EventTarget | null): FocusedControl {
  const { tagName, type } = (target ?? {}) as { readonly tagName?: unknown; readonly type?: unknown }
  if (tagName === 'SELECT') {
    return 'dropdown'
  }
  if (tagName === 'TEXTAREA') {
    return 'text'
  }
  if (tagName !== 'INPUT') {
    return 'other'
  }
  if (type === 'range') {
    return 'slider'
  }
  return type === 'checkbox' ? 'other' : 'text'
}

export function controlOwnsCommand(
  control: FocusedControl,
  command: KeyCommand,
  fieldPending: boolean
): boolean {
  const isHistory = command === 'undo' || command === 'redo'
  switch (control) {
    case 'text':
      return !isHistory || fieldPending
    case 'dropdown':
      return !isHistory
    case 'slider':
      return typeof command === 'object'
    case 'other':
      return false
  }
}
