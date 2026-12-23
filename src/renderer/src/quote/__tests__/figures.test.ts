import { describe, expect, it } from 'vitest'
import { quoteOutcome } from '@core/customerQuote/outcome'
import type { ProjectQuote } from '@core/customerQuote/types'
import { newVersion, withSavedVersion } from '@core/customerQuote/versions'
import type { SceneDesign } from '@core/scene'
import { FILLED_SETTINGS, kitchenQuote, kitchenScene, QUOTE_PRICES } from '../../../../core/__tests__/quoteFixtures'
import { changeNote, customerFigures, headerPrice, NO_FIGURES, type CustomerFigures } from '../figures'
import { quoteNames } from '../quoteNames'

const SCENE = kitchenScene()

function figuresOf(quote: ProjectQuote, scene: SceneDesign = SCENE, db: typeof QUOTE_PRICES | null = QUOTE_PRICES): CustomerFigures {
  return customerFigures(quoteOutcome(scene, db, quote, FILLED_SETTINGS, quoteNames), quote, scene)
}

function savedQuote(): ProjectQuote {
  const { now } = figuresOf(kitchenQuote())
  if (now === null) {
    throw new Error('the example gives no quote')
  }
  const stamp = { number: '2026-014', date: '2026-12-23', validDays: 30, savedAt: '2026-12-23T10:00:00.000Z', concept: false }
  return withSavedVersion(kitchenQuote(), newVersion(kitchenQuote(), now, SCENE, stamp))
}

const dearer = { materials: QUOTE_PRICES.materials.map((one) => ({ ...one, pricePerUnitEur: one.pricePerUnitEur * 2 })) }

describe('the customer price', () => {
  it('is the total with btw, and a dash without a quote', () => {
    expect(headerPrice(figuresOf(kitchenQuote()))).toEqual({ inclCents: 241395, earlier: null })
    expect(headerPrice(NO_FIGURES)).toEqual({ inclCents: null, earlier: null })
    expect(figuresOf(kitchenQuote(), SCENE, null)).toMatchObject({ now: null, canSave: false })
  })

  it('shows both amounts when the saved one differs', () => {
    const quote = savedQuote()
    expect(headerPrice(figuresOf(quote)).earlier).toBeNull()
    const changed = headerPrice(figuresOf(quote, SCENE, dearer))
    expect(changed.earlier?.inclCents).toBe(241395)
    expect(changed.inclCents).toBeGreaterThan(241395)
  })
})

describe('what changed since saving', () => {
  const quote = savedQuote()

  it('is nothing right after saving', () => {
    expect(changeNote(figuresOf(quote), false)).toBeNull()
  })

  it('is the new amount after a price change', () => {
    const figures = figuresOf(quote, SCENE, dearer)
    expect(changeNote(figures, false)).toEqual({ key: 'quote.changed.amount', cents: figures.now?.inclCents })
    expect(changeNote(figures, true)).toEqual({ key: 'quote.changed.customer', cents: figures.now?.inclCents })
  })

  it('is the design when the amount stayed the same', () => {
    const scene = { ...SCENE, room: { ...SCENE.room, wallHeightMm: SCENE.room.wallHeightMm + 100 } }
    expect(changeNote(figuresOf(quote, scene), false)).toEqual({ key: 'quote.changed.design' })
    expect(changeNote(figuresOf(quote, scene), true)).toBeNull()
  })

  it('cannot be told without prices', () => {
    expect(changeNote(figuresOf(quote, SCENE, null), false)).toEqual({ key: 'quote.changed.unknown' })
  })
})
