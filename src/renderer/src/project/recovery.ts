import { serializeRecovery } from '@core/recovery'
import { projectNameFromPath } from '@state/projectStatus'
import { createRecoveryAutosave } from '@state/recoveryAutosave'
import { runRecoveryStartup } from '@state/recoveryStartup'
import { isProjectDirty, useAppStore } from '@state/store'
import { formatDateTime } from '../format'
import { translateNow } from '../i18n'

const store = useAppStore

let writeFailureShown = false

function reportWriteFailure(message: string): void {
  if (!writeFailureShown) {
    writeFailureShown = true
    store.getState().setProjectError(`${translateNow('project.recoveryWriteError')} ${message}`)
  }
}

async function writeRecovery(): Promise<boolean> {
  try {
    const { scene, quote, project } = store.getState()
    const now = new Date().toISOString()
    const metadata = {
      projectName: project.name ?? '',
      createdAt: project.createdAt ?? now,
      modifiedAt: now,
      appVersion: __APP_VERSION__
    }
    const result = await window.api.writeRecovery(serializeRecovery(scene, quote, metadata, project.path, now))
    if (!result.ok) {
      reportWriteFailure(result.message)
    }
    return result.ok
  } catch (error) {
    reportWriteFailure(error instanceof Error ? error.message : String(error))
    return false
  }
}

async function removeRecovery(): Promise<boolean> {
  try {
    return (await window.api.removeRecovery()).ok
  } catch {
    return false
  }
}

const autosave = createRecoveryAutosave({
  look: () => {
    const state = store.getState()
    return {
      scene: state.scene,
      quote: state.quote,
      path: state.project.path,
      dirty: isProjectDirty(state),
      inGesture: state.gestureBase !== null
    }
  },
  write: writeRecovery,
  remove: removeRecovery
})

export function stopRecovery(): Promise<void> {
  return autosave.stopAndRemove()
}

let started = false

export async function startUp(openExternal: (path: string) => Promise<unknown>): Promise<void> {
  if (started) {
    return
  }
  started = true
  await runRecoveryStartup({
    read: async () => {
      const result = await window.api.readRecovery()
      if (result.status === 'unreadable') {
        throw new Error(result.message)
      }
      return result.status === 'found' ? result.text : null
    },
    ask: (file) => {
      const name = file.path === null ? translateNow('project.untitled') : projectNameFromPath(file.path)
      const time = formatDateTime(file.savedAt, store.getState().language)
      return window.api.confirmRecovery({
        title: translateNow('project.recoveryTitle'),
        message: [
          translateNow('project.recoveryMessage'),
          '',
          `${translateNow('project.recoveryProject')} ${name}`,
          `${translateNow('project.recoveryTime')} ${time}`
        ].join('\n'),
        restore: translateNow('project.recoveryRestore'),
        discard: translateNow('project.recoveryDiscard')
      })
    },
    restore: (file) => store.getState().restoreProject(file.document, file.path),
    remove: removeRecovery,
    setAside: async () => (await window.api.setAsideRecovery()).path,
    startAutosave: () => {
      store.subscribe(autosave.changed)
      autosave.start()
    },
    launchPath: () => window.api.getLaunchProjectPath(),
    open: openExternal,
    reportDamaged: (location) => {
      const { projectError, setProjectError } = store.getState()
      const notice = `${translateNow('project.recoveryDamaged')} ${location}`
      setProjectError(projectError === null ? notice : `${projectError} ${notice}`)
    }
  })
}
