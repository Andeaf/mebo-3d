import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serializeRecovery } from '@core/recovery'
import { runRecoveryStartup, type RecoveryChoice, type RecoveryStartupIo } from '@state/recoveryStartup'
import { isProjectDirty, useAppStore } from '@state/store'
import { startWithBaseCabinet } from './startFixture'

const store = useAppStore
const PATH = 'C:\\Klanten\\Keuken.mebo'
const OTHER_PATH = 'C:\\Klanten\\Ander.mebo'
const CREATED = '2026-01-02T03:04:05.000Z'
const SAVED_AT = '2026-05-06T07:08:09.000Z'

function recoveryText(path: string | null = PATH): string {
  store.getState().addCabinet('tall-cabinet')
  const text = serializeRecovery(
    store.getState().scene,
    store.getState().quote,
    { projectName: '', createdAt: CREATED, modifiedAt: SAVED_AT, appVersion: '0.12.0' },
    path,
    SAVED_AT
  )
  startWithBaseCabinet()
  return text
}

function restoreFrom(path: string | null): Promise<string[]> {
  return run({ read: async () => recoveryText(path) }, 'restore')
}

async function run(overrides: Partial<RecoveryStartupIo>, choice: RecoveryChoice = 'restore'): Promise<string[]> {
  const log: string[] = []
  await runRecoveryStartup({
    read: async () => null,
    ask: async () => {
      log.push('ask')
      return choice
    },
    restore: (file) => {
      log.push('restore')
      store.getState().restoreProject(file.document, file.path)
    },
    remove: async () => log.push('remove'),
    setAside: async () => {
      log.push('set aside')
      return 'damaged.json'
    },
    startAutosave: () => log.push('autosave'),
    launchPath: async () => OTHER_PATH,
    open: async (path) => log.push(path === OTHER_PATH ? 'launch file' : path),
    reportDamaged: (location) => log.push(`report ${location}`),
    ...overrides
  })
  return log
}

beforeEach(() => {
  startWithBaseCabinet()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('recovery at start-up', () => {
  it('asks nothing without a recovery file', async () => {
    expect(await run({})).toEqual(['autosave', 'launch file'])
  })

  it('settles the question before autosave starts and the launch file opens', async () => {
    const text = recoveryText()
    expect(await run({ read: async () => text }, 'restore')).toEqual(['ask', 'restore', 'autosave', 'launch file'])
    expect(await run({ read: async () => text }, 'discard')).toEqual(['ask', 'remove', 'autosave', 'launch file'])
  })

  it('does not open the restored project again when it is the launch file', async () => {
    const text = recoveryText()
    const launchPath = async (): Promise<string> => 'c:/klanten/KEUKEN.mebo'
    const read = async (): Promise<string> => text
    expect(await run({ read, launchPath }, 'restore')).toEqual(['ask', 'restore', 'autosave'])
    expect(await run({ read, launchPath }, 'discard')).toEqual([
      'ask',
      'remove',
      'autosave',
      'c:/klanten/KEUKEN.mebo'
    ])
  })

  it('does nothing at all while the question is open', async () => {
    const log: string[] = []
    void run({
      read: async () => recoveryText(),
      ask: () => new Promise(() => log.push('ask')),
      remove: async () => log.push('remove'),
      startAutosave: () => log.push('autosave'),
      launchPath: async () => {
        log.push('launch path')
        return null
      }
    })
    await new Promise((done) => setTimeout(done, 20))
    expect(log).toEqual(['ask'])
  })

  it('moves a damaged file aside, still starts, and reports it after the launch file', async () => {
    const expected = ['set aside', 'autosave', 'launch file', 'report damaged.json']
    expect(await run({ read: async () => '{ half' })).toEqual(expected)
    expect(
      await run({
        read: async () => {
          throw new Error('EIO')
        }
      })
    ).toEqual(expected)
  })

  it('still starts and opens the launch file when even moving aside fails', async () => {
    const log = await run({
      read: async () => '{ half',
      setAside: async () => {
        throw new Error('no answer')
      }
    })
    expect(log).toEqual(['autosave', 'launch file', 'report '])
  })

  it('sets the file aside rather than deleting it when the question cannot be asked', async () => {
    const text = recoveryText()
    const log = await run({
      read: async () => text,
      ask: async () => {
        throw new Error('no window')
      }
    })
    expect(log).toEqual(['set aside', 'autosave', 'launch file', 'report damaged.json'])
  })
})

describe('restoreProject', () => {
  it('opens the work as unsaved changes, with its path, name and creation stamp', async () => {
    await restoreFrom(PATH)
    const state = store.getState()
    expect(isProjectDirty(state)).toBe(true)
    expect(state.project).toEqual({ path: PATH, name: 'Keuken', createdAt: CREATED })
    expect(state.scene.cabinets.map((cabinet) => cabinet.id)).toEqual(['cab-1', 'cab-2'])
    expect(state.nextCabinetNumber).toBe(3)
    expect(state.history.past).toEqual([])
  })

  it('has no path or stamp when the work was never saved', async () => {
    await restoreFrom(null)
    expect(store.getState().project).toEqual({ path: null, name: null, createdAt: null })
  })

  it('stays unsaved after an edit and its undo, and becomes clean by saving', async () => {
    await restoreFrom(PATH)
    store.getState().addCabinet('base-cabinet')
    store.getState().undo()
    expect(isProjectDirty(store.getState())).toBe(true)
    store.getState().markProjectSaved(PATH, SAVED_AT)
    expect(isProjectDirty(store.getState())).toBe(false)
    expect(store.getState().project.createdAt).toBe(CREATED)
  })
})
