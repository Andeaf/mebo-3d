export const numbersNl = {
  'number.more': '{name} hoger',
  'number.less': '{name} lager'
} as const

export const numbersEn: Record<keyof typeof numbersNl, string> = {
  'number.more': '{name} up',
  'number.less': '{name} down'
}

export const numbersRo: Record<keyof typeof numbersNl, string> = {
  'number.more': '{name} mai mult',
  'number.less': '{name} mai puțin'
}
