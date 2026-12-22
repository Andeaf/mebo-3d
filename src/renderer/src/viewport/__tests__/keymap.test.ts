import { describe, expect, it } from 'vitest'
import { controlOwnsCommand, focusedControl, keyCommand, type FocusedControl, type KeyCommand, type KeyInput } from '../keymap'

const press = (key: string, modifiers: { ctrlKey?: boolean; shiftKey?: boolean } = {}): KeyCommand => {
  const command = keyCommand({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...modifiers })
  if (command === null) {
    throw new Error(`${key} is not bound`)
  }
  return command
}

const element = (tagName: string, type = ''): EventTarget =>
  Object.assign(new EventTarget(), { tagName, type })

const HISTORY = [
  press('z', { ctrlKey: true }),
  press('y', { ctrlKey: true }),
  press('Z', { ctrlKey: true, shiftKey: true })
]
const NUDGES = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].map((key) => press(key))
const LETTERS = [press('r'), press('m')]
const ESCAPE = press('Escape')
const EDITS = [press('Delete'), press('d', { ctrlKey: true })]

const owned = (control: FocusedControl, commands: readonly KeyCommand[], pending = false): boolean[] =>
  commands.map((command) => controlOwnsCommand(control, command, pending))

describe('keyCommand', () => {
  it('binds Delete and Ctrl+D, and nothing close to them', () => {
    const key = (name: string, modifiers: Partial<KeyInput> = {}): KeyCommand | null =>
      keyCommand({ key: name, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...modifiers })
    expect(key('Delete')).toBe('delete')
    expect(key('d', { ctrlKey: true })).toBe('duplicate')
    expect(key('d')).toBeNull()
    expect(key('Backspace')).toBeNull()
    expect(key('Delete', { shiftKey: true })).toBeNull()
    expect(key('Delete', { ctrlKey: true })).toBeNull()
    expect(key('D', { ctrlKey: true, shiftKey: true })).toBeNull()
  })
})

describe('focusedControl', () => {
  it.each<[string, string, FocusedControl]>([
    ['INPUT', 'text', 'text'],
    ['INPUT', 'number', 'text'],
    ['TEXTAREA', '', 'text'],
    ['INPUT', 'range', 'slider'],
    ['SELECT', 'select-one', 'dropdown'],
    ['INPUT', 'checkbox', 'other'],
    ['BUTTON', 'button', 'other'],
    ['BODY', '', 'other']
  ])('%s %s is %s', (tagName, type, expected) => {
    expect(focusedControl(element(tagName, type))).toBe(expected)
  })

  it('handles no target and a target that is not an element', () => {
    expect(focusedControl(null)).toBe('other')
    expect(focusedControl(new EventTarget())).toBe('other')
  })
})

describe('controlOwnsCommand', () => {
  it('leaves undo and redo to the app on a slider, a dropdown, a checkbox and the page', () => {
    for (const control of ['slider', 'dropdown', 'other'] as const) {
      expect(owned(control, HISTORY)).toEqual([false, false, false])
    }
  })

  it('leaves undo and redo to a text field only while something is typed in it', () => {
    expect(owned('text', HISTORY, true)).toEqual([true, true, true])
    expect(owned('text', HISTORY, false)).toEqual([false, false, false])
  })

  it('keeps arrows and page keys with the slider, the dropdown and the text field', () => {
    for (const control of ['slider', 'dropdown', 'text'] as const) {
      expect(owned(control, NUDGES)).toEqual(NUDGES.map(() => true))
    }
    expect(owned('other', NUDGES)).toEqual(NUDGES.map(() => false))
  })

  it('keeps letters and Escape with the dropdown and the text field, not with the slider', () => {
    const keys = [...LETTERS, ESCAPE]
    expect(owned('dropdown', keys)).toEqual([true, true, true])
    expect(owned('text', keys)).toEqual([true, true, true])
    expect(owned('slider', keys)).toEqual([false, false, false])
    expect(owned('other', keys)).toEqual([false, false, false])
  })

  it('leaves Delete and Ctrl+D to the text field and the dropdown', () => {
    expect(owned('text', EDITS)).toEqual([true, true])
    expect(owned('text', EDITS, true)).toEqual([true, true])
    expect(owned('dropdown', EDITS)).toEqual([true, true])
    expect(owned('slider', EDITS)).toEqual([false, false])
    expect(owned('other', EDITS)).toEqual([false, false])
  })
})
