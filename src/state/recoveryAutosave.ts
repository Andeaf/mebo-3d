export const AUTOSAVE_DELAY_MS = 1000
export const AUTOSAVE_MAX_DELAY_MS = 10_000

export interface AutosaveView {
  readonly scene: object
  readonly quote: object
  readonly path: string | null
  readonly dirty: boolean
  readonly inGesture: boolean
}

export interface AutosaveIo {
  readonly look: () => AutosaveView
  readonly write: () => Promise<boolean>
  readonly remove: () => Promise<boolean>
}

export interface RecoveryAutosave {
  readonly start: () => void
  readonly changed: () => void
  readonly stopAndRemove: () => Promise<void>
}

interface Content {
  readonly scene: object
  readonly quote: object
}

function isSame(a: Content | null, b: Content | null): boolean {
  return a?.scene === b?.scene && a?.quote === b?.quote
}

export function createRecoveryAutosave(io: AutosaveIo): RecoveryAutosave {
  let phase: 'waiting' | 'active' | 'stopped' = 'waiting'
  let timer: ReturnType<typeof setTimeout> | null = null
  let unwrittenSince: number | null = null
  let scheduled: Content | null = null
  let written: Content | null = null
  let knownPath: string | null = null
  let fileMayExist = true

  const cancelTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  const schedule = (delayMs: number): void => {
    cancelTimer()
    timer = setTimeout(fire, delayMs)
  }

  const removeFile = (): void => {
    fileMayExist = false
    void io.remove().then((ok) => {
      if (!ok) {
        fileMayExist = true
      }
    })
  }

  const fire = (): void => {
    timer = null
    const { scene, quote, dirty, inGesture } = io.look()
    if (phase !== 'active' || !dirty || inGesture) {
      return
    }
    const content = { scene, quote }
    scheduled = content
    written = content
    unwrittenSince = null
    fileMayExist = true
    void io.write().then((ok) => {
      if (!ok && written === content) {
        written = null
        if (phase === 'active' && timer === null) {
          schedule(AUTOSAVE_MAX_DELAY_MS)
        }
      }
    })
  }

  const changed = (): void => {
    if (phase !== 'active') {
      return
    }
    const { scene, quote, path, dirty, inGesture } = io.look()
    if (path !== knownPath) {
      knownPath = path
      scheduled = null
      written = null
    }
    if (!dirty) {
      cancelTimer()
      unwrittenSince = null
      scheduled = null
      written = null
      if (fileMayExist) {
        removeFile()
      }
      return
    }
    if (inGesture) {
      cancelTimer()
      scheduled = null
      return
    }
    const content = { scene, quote }
    if (isSame(content, scheduled)) {
      return
    }
    scheduled = content
    if (isSame(content, written)) {
      cancelTimer()
      unwrittenSince = null
      return
    }
    const now = Date.now()
    unwrittenSince ??= now
    schedule(Math.max(0, Math.min(AUTOSAVE_DELAY_MS, unwrittenSince + AUTOSAVE_MAX_DELAY_MS - now)))
  }

  return {
    changed,
    start: () => {
      if (phase === 'waiting') {
        phase = 'active'
        changed()
      }
    },
    stopAndRemove: async () => {
      if (phase !== 'active') {
        return
      }
      phase = 'stopped'
      cancelTimer()
      await io.remove()
    }
  }
}
