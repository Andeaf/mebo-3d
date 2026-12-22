import { parseRecovery, type RecoveryFile } from '@core/recovery'

export type RecoveryChoice = 'restore' | 'discard'

export interface RecoveryStartupIo {
  readonly read: () => Promise<string | null>
  readonly ask: (file: RecoveryFile) => Promise<RecoveryChoice>
  readonly restore: (file: RecoveryFile) => void
  readonly remove: () => Promise<unknown>
  readonly setAside: () => Promise<string>
  readonly startAutosave: () => void
  readonly launchPath: () => Promise<string | null>
  readonly open: (path: string) => Promise<unknown>
  readonly reportDamaged: (location: string) => void
}

interface RecoveryOutcome {
  readonly restoredPath: string | null
  readonly damagedLocation: string | null
}

const NOTHING_RECOVERED: RecoveryOutcome = { restoredPath: null, damagedLocation: null }

function isSameFile(a: string, b: string): boolean {
  const normalized = (path: string): string => path.replace(/\//g, '\\').toLowerCase()
  return normalized(a) === normalized(b)
}

async function recover(io: RecoveryStartupIo): Promise<RecoveryOutcome> {
  try {
    const text = await io.read()
    if (text === null) {
      return NOTHING_RECOVERED
    }
    const file = parseRecovery(text)
    if ((await io.ask(file)) === 'restore') {
      io.restore(file)
      return { restoredPath: file.path, damagedLocation: null }
    }
    await io.remove()
    return NOTHING_RECOVERED
  } catch {
    return { restoredPath: null, damagedLocation: await io.setAside().catch(() => '') }
  }
}

export async function runRecoveryStartup(io: RecoveryStartupIo): Promise<void> {
  const { restoredPath, damagedLocation } = await recover(io)
  io.startAutosave()
  try {
    const path = await io.launchPath()
    if (path !== null && (restoredPath === null || !isSameFile(path, restoredPath))) {
      await io.open(path)
    }
  } finally {
    if (damagedLocation !== null) {
      io.reportDamaged(damagedLocation)
    }
  }
}
