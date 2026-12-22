import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { ProjectWriteResult, RecoveryReadResult, RecoverySetAsideResult } from '../preload/api'
import { atomicWrite } from './atomicWrite'
import { recoveryFileNames } from './recoveryFiles'

const ATTEMPTS = 4
const RETRY_DELAY_MS = 75
const LOCKED_CODES: readonly string[] = ['EPERM', 'EBUSY', 'EACCES']

export interface RecoveryStore {
  readonly read: () => Promise<RecoveryReadResult>
  readonly write: (text: string) => Promise<ProjectWriteResult>
  readonly remove: () => Promise<ProjectWriteResult>
  readonly setAside: () => Promise<RecoverySetAsideResult>
  readonly isIdle: () => boolean
  readonly whenIdle: () => Promise<void>
}

function codeOf(error: unknown): string | null {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : null
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function retryWhileLocked<T>(action: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await action()
    } catch (error) {
      if (attempt === ATTEMPTS || !LOCKED_CODES.includes(codeOf(error) ?? '')) {
        throw error
      }
      await new Promise((done) => setTimeout(done, RETRY_DELAY_MS))
    }
  }
}

export function createRecoveryStore(userDataDir: string, packaged: boolean): RecoveryStore {
  const names = recoveryFileNames(packaged)
  const path = join(userDataDir, names.recovery)
  const damagedPath = join(userDataDir, names.damaged)

  let queue: Promise<unknown> = Promise.resolve()
  let pending = 0
  let mustSetAside = false

  const enqueue = <T>(action: () => Promise<T>): Promise<T> => {
    pending += 1
    const next = queue.then(action).finally(() => {
      pending -= 1
    })
    queue = next.catch(() => undefined)
    return next
  }

  const moveAside = async (): Promise<void> => {
    mustSetAside = true
    try {
      await retryWhileLocked(() => fs.rename(path, damagedPath))
    } catch (error) {
      if (codeOf(error) !== 'ENOENT') {
        throw error
      }
    }
    mustSetAside = false
  }

  const change = (action: () => Promise<void>): Promise<ProjectWriteResult> =>
    enqueue(async () => {
      try {
        if (mustSetAside) {
          await moveAside()
        }
        await retryWhileLocked(action)
        return { ok: true }
      } catch (error) {
        return { ok: false, message: messageOf(error) }
      }
    })

  return {
    read: () =>
      enqueue(async (): Promise<RecoveryReadResult> => {
        try {
          return { status: 'found', text: await retryWhileLocked(() => fs.readFile(path, 'utf-8')) }
        } catch (error) {
          return codeOf(error) === 'ENOENT'
            ? { status: 'none' }
            : { status: 'unreadable', message: messageOf(error) }
        }
      }),
    write: (text) => change(() => atomicWrite(path, text)),
    remove: () =>
      change(async () => {
        await fs.rm(path, { force: true })
        await fs.rm(`${path}.tmp`, { force: true })
      }),
    setAside: () =>
      enqueue(async (): Promise<RecoverySetAsideResult> => {
        try {
          await moveAside()
          return { ok: true, path: damagedPath }
        } catch (error) {
          return { ok: false, path, message: messageOf(error) }
        }
      }),
    isIdle: () => pending === 0,
    whenIdle: async () => {
      while (pending > 0) {
        await queue
      }
    }
  }
}
