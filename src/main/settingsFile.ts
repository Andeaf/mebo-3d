export interface DamagedNames {
  readonly file: string
  readonly damaged: (number: number) => string
}

export function companySettingsFileNames(packaged: boolean): DamagedNames {
  const name = packaged ? 'company-settings' : 'company-settings-dev'
  return {
    file: `${name}.json`,
    damaged: (number) => (number === 1 ? `${name}-damaged.json` : `${name}-damaged-${number}.json`)
  }
}
