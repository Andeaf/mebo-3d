import React, { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CompanySettings } from '@core/companySettings'
import { buildUpQuote } from '@core/customerQuote/buildUp'
import { filledPricing } from '@core/companySettings'
import { newVersion } from '@core/customerQuote/versions'
import { quoteOutcome } from '@core/customerQuote/outcome'
import { quoteForScene } from '@core/scenePricing'
import { LANGUAGES } from '@state/language'
import { useAppStore, type WorkflowStep } from '@state/store'
import { FILLED_SETTINGS, kitchenQuote, kitchenScene, QUOTE_PRICES } from '../../../../core/__tests__/quoteFixtures'
import { PriceStage } from '../../cutlist/PriceStage'
import { PiecePricePanel } from '../../piece/PiecePricePanel'
import { HardwareFields } from '../../piece/HardwareFields'
import { MoreOptions } from '../../selection/MoreOptions'
import { companySettings } from '../../settings/companySettings'
import { Header } from '../../shell/Header'
import { Notices } from '../../shell/Notices'
import { SceneQuoteProvider } from '../../shell/SceneQuoteContext'
import { FinishesStep } from '../../steps/FinishesStep'
import { PriceStep } from '../../steps/PriceStep'
import { quoteNames } from '../quoteNames'
import { formatCents } from '../words'

const SETTINGS: CompanySettings = {
  ...FILLED_SETTINGS,
  pricing: {
    ...FILLED_SETTINGS.pricing,
    boardMarkup: 23725,
    worktopMarkup: 2875,
    hardwareMarkup: 3150,
    hourlyRateCents: 6137,
    preparationFeeCents: 28743
  }
}
const QUOTE = {
  ...kitchenQuote(),
  installation: { type: 'hours', hundredths: 733 } as const,
  extras: [{ id: 'extra-1', description: 'Vaatwasser', cents: 48317, withMarkup: true }]
}
const PRICES = {
  materials: QUOTE_PRICES.materials.map((one) => ({ ...one, name: `${one.name} (voorbeeldprijs)`, example: true }))
}
const FORBIDDEN_WORDS = /opslag|marge|uurtarief|voorbereiding|kostprijs|inkoop|voorbeeldprijs|markup|preparation|example price|material cost|materiaalkosten|adaos|pregătire|preț de exemplu|cost materiale/i

const state = (): ReturnType<typeof useAppStore.getState> => useAppStore.getState()

function onScreen(): string {
  const { scene, step } = state()
  const [placed] = scene.cabinets
  const parts: readonly ReactElement[] = [
    createElement(Header, { key: 'header', onStep: () => undefined }),
    createElement(Notices, { key: 'notices' }),
    createElement(FinishesStep, { key: 'finishes' }),
    createElement(MoreOptions, { key: 'more', placed, onClose: () => undefined }),
    createElement(HardwareFields, { key: 'hardware', hardware: [], onChange: () => undefined }),
    createElement(PiecePricePanel, { key: 'piece', design: placed.design }),
    ...(step === 'price' ? [createElement(PriceStep, { key: 'step' }), createElement(PriceStage, { key: 'stage' })] : [])
  ]
  return renderToStaticMarkup(createElement(SceneQuoteProvider, null, parts))
}

function internalNumbers(): readonly string[] {
  const pricing = filledPricing(SETTINGS.pricing)
  const result = pricing === null ? null : buildUpQuote(state().scene, PRICES, QUOTE, pricing, quoteNames)
  if (result?.status !== 'ready') {
    throw new Error('the example gives no quote')
  }
  const { buildUp } = result
  const shown = new Set([
    ...buildUp.lines.map(({ customerCents }) => customerCents),
    buildUp.exclCents,
    buildUp.btwCents,
    buildUp.inclCents
  ])
  const scene = quoteForScene(state().scene, PRICES)
  const cents = [
    ...buildUp.lines.flatMap(({ costCents, markedUpCents, feeCents, exactCents }) => [costCents, markedUpCents, feeCents, exactCents]),
    ...scene.materialTotals.flatMap(({ unitPriceEur, totalEur }) => [Math.round(unitPriceEur * 100), Math.round(totalEur * 100)]),
    buildUp.costCents,
    buildUp.markupCents,
    buildUp.extrasMarkupCents,
    SETTINGS.pricing.hourlyRateCents ?? 0,
    SETTINGS.pricing.preparationFeeCents ?? 0,
    48317
  ].filter((value) => value > 0 && !shown.has(value))
  return cents.flatMap((value) => {
    const plain = (value / 100).toFixed(2)
    return [plain, plain.replace('.', ','), formatCents(value).replace(/[^\d.,]/g, '')]
  })
}

const holds = (text: string, number: string): boolean =>
  new RegExp(`(?<![\\d.,])${number.replaceAll('.', '\\.')}(?!\\d)`).test(text)

beforeEach(() => {
  vi.stubGlobal('window', { api: {}, localStorage: { getItem: () => null, setItem: () => undefined } })
  Object.assign(React, { useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read() })
  useAppStore.setState(useAppStore.getInitialState(), true)
  useAppStore.setState({ scene: kitchenScene(), quote: QUOTE, priceDb: PRICES, materialsState: 'ready' })
  companySettings.setState({ status: 'ready', settings: SETTINGS })
})

describe('customer view', () => {
  it.each(LANGUAGES)('shows no internal number or word in any step (%s)', (language) => {
    state().setLanguage(language)
    state().setCustomerView(true)
    for (const step of ['room', 'cabinets', 'finishes', 'price'] satisfies readonly WorkflowStep[]) {
      state().setStep(step)
      const page = onScreen()
      expect(page.match(FORBIDDEN_WORDS)?.[0]).toBeUndefined()
      expect(internalNumbers().filter((number) => holds(page, number))).toEqual([])
      expect(page).not.toMatch(/\*<\/span>/)
    }
  })

  it('finds the same numbers and words when the view is off', () => {
    state().setStep('price')
    state().setPriceTab('build-up')
    const page = onScreen()
    expect(page).toMatch(FORBIDDEN_WORDS)
    expect(internalNumbers().filter((number) => holds(page, number)).length).toBeGreaterThan(20)
  })

  it('has no tabs, hours, extra lines or settings, but the customer and both buttons', () => {
    state().setStep('price')
    state().setCustomerView(true)
    useAppStore.setState({ priceTab: 'build-up' })
    const page = onScreen()
    for (const id of ['quote-hours', 'quote-extra-1-amount', 'quote-number', 'breakdown-title']) {
      expect(page).not.toContain(`id="${id}"`)
    }
    for (const id of ['quote-name', 'quote-address', 'quote-email', 'quote-title', 'quote-note']) {
      expect(page).toContain(`id="${id}"`)
    }
    expect(page).toContain('PDF opslaan')
    expect(page).not.toContain('Bedrijf en tarieven')
  })

  it('shows a dash while no quote is possible', () => {
    companySettings.setState({ status: 'newer' })
    state().setCustomerView(true)
    const page = onScreen()
    expect(page).toContain('<strong class="total__amount">–</strong>')
    expect(page).toContain('prijs nog niet beschikbaar')
  })

  it('says nothing about the content of a damaged price list', () => {
    useAppStore.setState({
      priceDb: null,
      materialsState: 'error',
      materialsError: { kind: 'decimal-comma', line: 3, found: '14,50', suggestion: '14.50' }
    })
    expect(onScreen()).toContain('14,50')
    state().setCustomerView(true)
    expect(onScreen()).not.toMatch(/14[.,]50/)
  })

  it('shows both amounts when the saved quote differs', () => {
    const { customer } = quoteOutcome(state().scene, PRICES, QUOTE, SETTINGS, quoteNames)
    if (customer === null) {
      throw new Error('the example gives no quote')
    }
    const stamp = { number: '1', date: '2027-01-12', validDays: 30, savedAt: '2027-01-12T10:00:00.000Z', concept: false }
    state().recordQuoteVersion(newVersion(QUOTE, customer, state().scene, stamp))
    state().setCustomerView(true)
    expect(onScreen()).not.toContain('Offerte van')
    companySettings.setState({ settings: { ...SETTINGS, pricing: { ...SETTINGS.pricing, preparationFeeCents: 128743 } } })
    expect(onScreen()).toContain(`Offerte van 12 jan: ${formatCents(customer.inclCents)}`)
  })
})
