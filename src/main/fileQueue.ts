const ATTEMPTS = 4
const RETRY_DELAY_MS = 75
const LOCKED_CODES: readonly string[] = ['EPERM', 'EBUSY', 'EACCES']

export function codeOf(error: unknown): string | null {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : null
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export async function retryWhileLocked<T>(action: () => Promise<T>): Promise<T> {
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

export interface FileQueue {
  readonly enqueue: <T>(action: () => Promise<T>) => Promise<T>
  readonly isIdle: () => boolean
  readonly whenIdle: () => Promise<void>
}

export function createFileQueue(): FileQueue {
  let queue: Promise<unknown> = Promise.resolve()
  let pending = 0
  return {
    enqueue: (action) => {
      pending += 1
      const next = queue.then(action).finally(() => {
        pending -= 1
      })
      queue = next.catch(() => undefined)
      return next
    },
    isIdle: () => pending === 0,
    whenIdle: async () => {
      while (pending > 0) {
        await queue
      }
    }
  }
}
