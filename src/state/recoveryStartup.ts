import { parseRecovery, type RecoveryFile } from '@core/recovery'

export type RecoveryChoice = 'restore' | 'discard'

export interface RecoveryStartupIo {
  readonly read: () => Promise<string | null>
  readonly ask: (file: RecoveryFile) => Promise<RecoveryChoice>
  readonly restore: (file: RecoveryFile) => void
  readonly remove: () => Promise<unknown>
  readonly setAside: () => Promise<string>
  readonly startAutosave: () => void
  readonly openLaunchFile: () => Promise<unknown>
  readonly reportDamaged: (location: string) => void
}

async function recover(io: RecoveryStartupIo): Promise<string | null> {
  try {
    const text = await io.read()
    if (text === null) {
      return null
    }
    const file = parseRecovery(text)
    if ((await io.ask(file)) === 'restore') {
      io.restore(file)
    } else {
      await io.remove()
    }
    return null
  } catch {
    return io.setAside().catch(() => '')
  }
}

export async function runRecoveryStartup(io: RecoveryStartupIo): Promise<void> {
  const damagedLocation = await recover(io)
  io.startAutosave()
  try {
    await io.openLaunchFile()
  } finally {
    if (damagedLocation !== null) {
      io.reportDamaged(damagedLocation)
    }
  }
}
