import type { QuoteNames } from '@core/customerQuote/buildUp'
import { PIECE_STARTERS } from '@core/compartment/starters'
import { dictionaries, quoteText } from '../i18n'

function ownNames(): ReadonlyMap<string, string> {
  const names = new Map<string, string>()
  for (const words of [dictionaries.en, dictionaries.ro]) {
    for (const starter of PIECE_STARTERS) {
      names.set(words[`starter.${starter}`].toLowerCase(), dictionaries.nl[`starter.${starter}`])
    }
    for (const kind of ['custom-piece', 'compartment-piece'] as const) {
      names.set(words[`kind.${kind}`].toLowerCase(), quoteText(`quoteName.${kind}`))
    }
  }
  return names
}

export const quoteNames: QuoteNames = {
  kinds: {
    'base-cabinet': quoteText('quoteName.base-cabinet'),
    'wall-cabinet': quoteText('quoteName.wall-cabinet'),
    'tall-cabinet': quoteText('quoteName.tall-cabinet'),
    'drawer-cabinet': quoteText('quoteName.drawer-cabinet'),
    'drawer-door-cabinet': quoteText('quoteName.drawer-door-cabinet'),
    'sink-cabinet': quoteText('quoteName.sink-cabinet'),
    'oven-hob-cabinet': quoteText('quoteName.oven-hob-cabinet'),
    'dishwasher-space': quoteText('quoteName.dishwasher-space'),
    'fridge-column': quoteText('quoteName.fridge-column'),
    'custom-piece': quoteText('quoteName.custom-piece'),
    'compartment-piece': quoteText('quoteName.compartment-piece')
  },
  worktop: quoteText('quoteName.worktop'),
  plinth: quoteText('quoteName.plinth'),
  installation: quoteText('quoteName.installation'),
  ownNames: ownNames()
}
