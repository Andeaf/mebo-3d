export const quoteDocumentNl = {
  'quoteName.base-cabinet': 'Onderkast',
  'quoteName.wall-cabinet': 'Bovenkast',
  'quoteName.tall-cabinet': 'Kolomkast',
  'quoteName.drawer-cabinet': 'Ladekast',
  'quoteName.drawer-door-cabinet': 'Onderkast met lade',
  'quoteName.sink-cabinet': 'Kast voor spoelbak',
  'quoteName.oven-hob-cabinet': 'Kast voor oven en kookplaat',
  'quoteName.dishwasher-space': 'Front voor vaatwasser',
  'quoteName.fridge-column': 'Kast voor koelkast',
  'quoteName.custom-piece': 'Maatwerkstuk',
  'quoteName.compartment-piece': 'Maatwerkstuk',
  'quoteName.worktop': 'Werkblad',
  'quoteName.plinth': 'Plint',
  'quoteName.installation': 'Montage'
} as const

export type QuoteDocumentKey = keyof typeof quoteDocumentNl
