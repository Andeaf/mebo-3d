import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AUTOSAVE_DELAY_MS,
  AUTOSAVE_MAX_DELAY_MS,
  createRecoveryAutosave,
  type RecoveryAutosave
} from '@state/recoveryAutosave'

const QUOTE = {}
const SAVED = { name: 'saved' }

let scene: object
let inGesture: boolean
let path: string | null
let log: string[]
let writeOk: boolean
let removeOk: boolean
let autosave: RecoveryAutosave

function edit(name: string): void {
  scene = { name }
  autosave.changed()
}

function show(next: object): void {
  scene = next
  autosave.changed()
}

function gesture(active: boolean): void {
  inGesture = active
  autosave.changed()
}

async function wait(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
}

beforeEach(() => {
  vi.useFakeTimers()
  scene = SAVED
  inGesture = false
  path = null
  log = []
  writeOk = true
  removeOk = true
  autosave = createRecoveryAutosave({
    look: () => ({ scene, quote: QUOTE, path, dirty: scene !== SAVED, inGesture }),
    write: async () => {
      log.push(`write ${(scene as { name: string }).name}`)
      return writeOk
    },
    remove: async () => {
      log.push('remove')
      return removeOk
    }
  })
})

afterEach(() => {
  vi.useRealTimers()
})

function started(): void {
  autosave.start()
  log = []
}

describe('recovery autosave', () => {
  it('touches nothing before it is started, whatever changes', async () => {
    edit('a')
    show(SAVED)
    edit('b')
    await wait(60_000)
    await autosave.stopAndRemove()
    expect(log).toEqual([])
  })

  it('looks at the current state when it starts', async () => {
    edit('behind the question')
    autosave.start()
    expect(log).toEqual([])
    await wait(AUTOSAVE_DELAY_MS)
    expect(log).toEqual(['write behind the question'])
  })

  it('removes a leftover file when it starts on a clean project', () => {
    autosave.start()
    expect(log).toEqual(['remove'])
  })

  it('writes the same scene again when the project gets another path', async () => {
    started()
    edit('a')
    await wait(AUTOSAVE_DELAY_MS)
    path = 'D:\\Nieuw.mebo'
    autosave.changed()
    await wait(AUTOSAVE_DELAY_MS)
    expect(log).toEqual(['write a', 'write a'])
    autosave.changed()
    await wait(60_000)
    expect(log).toEqual(['write a', 'write a'])
  })

  it('writes once, shortly after the last change', async () => {
    started()
    edit('a')
    await wait(600)
    edit('b')
    await wait(AUTOSAVE_DELAY_MS - 1)
    expect(log).toEqual([])
    await wait(1)
    expect(log).toEqual(['write b'])
    autosave.changed()
    await wait(60_000)
    expect(log).toEqual(['write b'])
  })

  it('writes within the cap while the editing never pauses', async () => {
    started()
    for (let step = 0; step * 500 <= AUTOSAVE_MAX_DELAY_MS; step += 1) {
      edit(`s${step}`)
      await wait(500)
    }
    expect(log).toHaveLength(1)
  })

  it('is not pushed back by store changes that leave the scene alone', async () => {
    started()
    edit('a')
    await wait(900)
    autosave.changed()
    await wait(100)
    expect(log).toEqual(['write a'])
  })

  it('never writes during a gesture and counts its end as a change', async () => {
    started()
    edit('before')
    await wait(900)
    gesture(true)
    edit('frame')
    await wait(60_000)
    expect(log).toEqual([])
    gesture(false)
    await wait(AUTOSAVE_DELAY_MS)
    expect(log).toEqual(['write frame'])
  })

  it('does not write again after a click that moved nothing', async () => {
    started()
    edit('a')
    await wait(AUTOSAVE_DELAY_MS)
    gesture(true)
    gesture(false)
    await wait(60_000)
    expect(log).toEqual(['write a'])
  })

  it('removes the file at once when the project becomes clean and drops a pending write', async () => {
    started()
    edit('a')
    await wait(AUTOSAVE_DELAY_MS)
    edit('b')
    show(SAVED)
    await wait(60_000)
    expect(log).toEqual(['write a', 'remove'])
  })

  it('writes again after an undo to clean and a redo to the same scene', async () => {
    started()
    edit('a')
    const redone = scene
    await wait(AUTOSAVE_DELAY_MS)
    show(SAVED)
    show(redone)
    await wait(AUTOSAVE_DELAY_MS)
    expect(log).toEqual(['write a', 'remove', 'write a'])
  })

  it('tries a failed write again and a failed remove at the next look', async () => {
    started()
    writeOk = false
    edit('a')
    await wait(AUTOSAVE_DELAY_MS)
    writeOk = true
    await wait(AUTOSAVE_MAX_DELAY_MS)
    expect(log).toEqual(['write a', 'write a'])
    await wait(60_000)
    expect(log).toHaveLength(2)
    removeOk = false
    show(SAVED)
    await wait(0)
    removeOk = true
    autosave.changed()
    await wait(0)
    autosave.changed()
    expect(log.slice(2)).toEqual(['remove', 'remove'])
  })

  it('stops for good before removing, so a dirty project cannot bring the file back', async () => {
    started()
    edit('a')
    await autosave.stopAndRemove()
    edit('b')
    await wait(60_000)
    expect(log).toEqual(['remove'])
  })
})
