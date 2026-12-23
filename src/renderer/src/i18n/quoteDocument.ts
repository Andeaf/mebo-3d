import type { QuoteWords } from '@core/quoteDocument/words'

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

export const quoteWords: QuoteWords = {
  language: 'nl',
  quote: 'OFFERTE',
  number: 'Nummer',
  version: 'Versie',
  date: 'Datum',
  validUntil: 'Geldig tot en met',
  kvk: 'KvK',
  btwNumber: 'Btw-nummer',
  iban: 'IBAN',
  months: [
    'januari',
    'februari',
    'maart',
    'april',
    'mei',
    'juni',
    'juli',
    'augustus',
    'september',
    'oktober',
    'november',
    'december'
  ],
  pageOf: 'pagina {page} van {pages}',
  concept: 'CONCEPT',
  conceptNote: 'Concept: prijzen zijn niet definitief',
  frontView: {
    back: 'Vooraanzicht achterwand',
    left: 'Vooraanzicht linkerwand',
    right: 'Vooraanzicht rechterwand',
    front: 'Vooraanzicht voorwand',
    free: 'Vooraanzicht vrijstaand'
  },
  sizesInMm: 'Maten in mm.',
  heightFromFloor: 'Hoogte vanaf de vloer.',
  heightWithPlinth: 'Hoogte vanaf de vloer, met de plint van {mm} mm.',
  heightWithoutWorktop: 'De dikte van het werkblad telt niet mee.',
  hingeSide: 'Stippellijnen komen samen aan de scharnierkant.',
  numbersBelong: 'De nummers zijn die van de regels in deze offerte.',
  columns: {
    number: 'Nr',
    description: 'Omschrijving',
    size: 'Maat in mm',
    material: 'Materiaal',
    amount: 'Bedrag'
  },
  sizeNote: 'Kasten: breedte × hoogte × diepte.',
  sizeNotePlinth: 'De hoogte is zonder plint.',
  exclBtw: 'Totaal excl. btw',
  btw: 'Btw {percent}%',
  inclBtw: 'Totaal incl. btw',
  notIncluded: 'Niet inbegrepen',
  notIncludedNames: {
    sink: 'spoelbak',
    tap: 'kraan',
    oven: 'oven',
    hob: 'kookplaat',
    fridge: 'koelkast',
    dishwasher: 'vaatwasser',
    installation: 'montage'
  },
  payment: 'Betaling',
  delivery: 'Levering',
  note: 'Opmerking',
  agreement: 'Voor akkoord',
  signedBy: 'Naam',
  signedOn: 'Datum',
  signature: 'Handtekening'
}
