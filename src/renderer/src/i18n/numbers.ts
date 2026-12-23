export const numbersNl = {
  'number.more': '{name}: meer',
  'number.less': '{name}: minder'
} as const

export const numbersEn: Record<keyof typeof numbersNl, string> = {
  'number.more': '{name}: more',
  'number.less': '{name}: less'
}

export const numbersRo: Record<keyof typeof numbersNl, string> = {
  'number.more': '{name}: mai mult',
  'number.less': '{name}: mai puțin'
}
