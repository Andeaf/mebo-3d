export const cutlistNl = {
  'cutlist.title': 'Zaaglijst'
} as const

type CutlistKey = keyof typeof cutlistNl

export const cutlistEn: Record<CutlistKey, string> = {
  'cutlist.title': 'Cutting list'
}

export const cutlistRo: Record<CutlistKey, string> = {
  'cutlist.title': 'Listă de debitare'
}
