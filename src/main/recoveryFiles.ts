export interface RecoveryFileNames {
  readonly recovery: string
  readonly damaged: string
}

export function recoveryFileNames(packaged: boolean): RecoveryFileNames {
  return packaged
    ? { recovery: 'recovery.json', damaged: 'recovery-damaged.json' }
    : { recovery: 'recovery-dev.json', damaged: 'recovery-dev-damaged.json' }
}
