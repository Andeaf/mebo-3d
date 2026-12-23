import assert from 'node:assert/strict'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { copyApp, poll } from '../harness.mjs'
import { amountsIn, leaksIn, numberFrom, pageContent } from '../leaks.mjs'
import { pdfPages } from '../pdfText.mjs'
import { button, startWith } from '../pieces.mjs'
import { pricesMenu } from '../settings.mjs'
import { addPanelPiece, expectTitle, goToStep, openMore, openPriceTab, sleep, STEPS, total } from '../world.mjs'

const fixture = (name) => fileURLToPath(new URL(`../fixtures/${name}.mebo`, import.meta.url))
const PRICES = fileURLToPath(new URL('../../src/core/__tests__/fixtures/quotePrices.json', import.meta.url))
const PRICES_MENU = /^(Bedrijf en tarieven|Company and rates|Firmă și tarife)…$/m
const HOURS = 6.75
const PURCHASE = 473.19
const RATES = {
  ordinary: { boardMarkup: 3725, worktopMarkup: 2875, hardwareMarkup: 3150 },
  above100: { boardMarkup: 23725, worktopMarkup: 12875, hardwareMarkup: 13150 }
}

const settings = (rates) => ({
  settingsVersion: 1,
  company: {
    name: 'Voorbeeldbedrijf',
    address: 'Voorbeeldstraat 1\n0000 AA Voorbeeldstad',
    email: 'info@voorbeeld.example',
    phone: '000 000 0000',
    kvk: '00000000',
    btwNumber: 'NL000000000B00',
    iban: '',
    logo: null
  },
  pricing: {
    ...rates,
    hourlyRateCents: 6137,
    preparationFeeCents: 28743,
    roundingCents: 1000,
    btwBasisPoints: 2100,
    validDays: 30
  },
  texts: { payment: 'Betaling in twee delen.', delivery: 'Levering in overleg.', notIncluded: '' },
  pricesCheckedAt: '2026-12-23T10:00:00.000Z',
  lastQuoteNumber: null
})

async function open(world, rates) {
  const appDir = copyApp(join(world.dir, 'app'))
  copyFileSync(PRICES, join(appDir, 'data', 'materials.json'))
  writeFileSync(join(world.dir, 'company-settings-dev.json'), JSON.stringify(settings(rates)))
  const file = world.file('Keuken.mebo')
  copyFileSync(fixture('quote-everything'), file)
  const session = await world.open({ appDir, file })
  await expectTitle(session, 'Keuken')
  return { session, appDir }
}

const customerAmounts = (session) =>
  session.page
    .locator('.quote-lines td.quote-lines__amount, .quote-totals dd')
    .evaluateAll((cells) => cells.map((cell) => cell.textContent))

async function rulesOf(session, rates) {
  await openPriceTab(session, 'Offerte')
  const allowed = (await customerAmounts(session)).map(numberFrom)
  assert.ok(allowed.length > 10, `${allowed.length} customer amounts`)
  await openPriceTab(session, 'Prijsopbouw')
  const internal = await session.page.locator('.price-stage').evaluate((stage) =>
    [...stage.querySelectorAll('td, dd, th, strong')].map((cell) => cell.textContent).join(' ; ')
  )
  const shown = [...internal.matchAll(/(?<![\d.,])\d[\d.]*,\d{2}(?!\d)/g)].map(([text]) => numberFrom(text))
  const typed = [...Object.values(rates).map((value) => value / 100), 61.37, 287.43, HOURS, PURCHASE]
  const same = (a, b) => Math.abs(a - b) < 0.005
  const forbidden = [...new Set([...shown, ...typed])].filter((value) => !allowed.some((one) => same(one, value)))
  assert.ok(forbidden.length > 60, `${forbidden.length} forbidden numbers`)
  for (const value of typed) {
    assert.ok(!allowed.some((one) => same(one, value)), `${value} is also a customer amount`)
  }
  return { forbidden, allowed }
}

async function expectNoLeak(session, rules, where) {
  const menu = await session.app.evaluate(({ BrowserWindow, Menu }) => {
    const labels = (items) => items.flatMap(({ label, sublabel, submenu }) => [label, sublabel ?? '', ...labels(submenu?.items ?? [])])
    return [BrowserWindow.getAllWindows()[0].getTitle(), ...labels(Menu.getApplicationMenu().items)].join('\n')
  })
  const leaks = [
    ...leaksIn(await pageContent(session.page), rules),
    ...leaksIn(menu.replace(PRICES_MENU, ''), rules)
  ]
  assert.deepEqual(leaks, [], where)
}

async function walk(session, rules, { shots }) {
  const { page } = session
  for (const language of ['EN', 'RO', 'NL']) {
    await page.getByRole('button', { name: language, exact: true }).click()
    for (const step of STEPS) {
      await goToStep(session, step)
      await sleep(80)
      await expectNoLeak(session, rules, `${language} ${step}`)
      if (step !== 'price') {
        for (const index of [1, 2, 0]) {
          await page.locator('.v-bar__group').last().locator('button').nth(index).click()
          await sleep(80)
          await expectNoLeak(session, rules, `${language} ${step} view ${index}`)
        }
      }
      if (shots) {
        await session.shot(`customer-view-${language.toLowerCase()}-${step}`)
      }
    }
  }
}

async function selectEach(session, rules) {
  const { page } = session
  await goToStep(session, 'cabinets')
  await page.locator('.v-bar__group').last().locator('button').nth(1).click()
  for (const label of await page.locator('.width-label').all()) {
    await label.click()
    await openMore(session)
    await expectNoLeak(session, rules, 'more options')
    await page.keyboard.press('Escape')
  }
  await page.locator('.v-bar__group').last().locator('button').nth(0).click()
}

export async function customerSeesNoCost(world) {
  const { session, appDir } = await open(world, RATES.ordinary)
  const { page } = session
  const rules = await rulesOf(session, RATES.ordinary)
  await page.locator('.customer-switch').click()
  await poll(() => total(session), (text) => rules.allowed.includes(numberFrom(text)), 'the customer price')
  assert.equal(numberFrom(await total(session)), Math.max(...rules.allowed))
  assert.ok((await pricesMenu(session)).filter(({ type }) => type === 'normal').every(({ enabled }) => !enabled))
  await walk(session, rules, { shots: true })
  await selectEach(session, rules)

  for (const [kind, put] of Object.entries({
    tooltip: () => document.querySelector('.total').setAttribute('title', '37,25%'),
    hidden: () => document.body.insertAdjacentHTML('beforeend', '<i hidden data-planted>€ 9,99</i>'),
    field: () => document.body.insertAdjacentHTML('beforeend', '<input data-planted value="61,37">'),
    word: () => document.body.insertAdjacentHTML('beforeend', '<p data-planted>incl. opslag</p>')
  })) {
    await page.evaluate(put)
    assert.notDeepEqual(leaksIn(await pageContent(page), rules), [], `the test must see a planted ${kind}`)
    await page.evaluate(() => {
      document.querySelector('.total').removeAttribute('title')
      document.querySelectorAll('[data-planted]').forEach((element) => element.remove())
    })
  }

  const prices = join(appDir, 'data', 'materials.json')
  const good = readFileSync(prices, 'utf-8')
  writeFileSync(prices, good.replace(/("pricePerUnitEur": )(\d+)(\.\d+)?/, '$114,50'))
  await session.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('menu:action', 'reload-prices'))
  await sleep(400)
  assert.match(await total(session), /\d/)
  await session.page.locator('.customer-switch').click()
  await session.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('menu:action', 'reload-prices'))
  await page.locator('.notice__text').first().waitFor()
  await page.locator('.customer-switch').click()
  await poll(() => total(session), (text) => !/\d/.test(text), 'no price')
  await goToStep(session, 'price')
  await expectNoLeak(session, { ...rules, forbidden: [...rules.forbidden, 14.5] }, 'an unreadable price list')
  await session.shot('customer-view-no-prices')
}

export async function customerSeesNoCostInTheEditors(world) {
  const { session } = await open(world, RATES.ordinary)
  const { page } = session
  const known = await rulesOf(session, RATES.ordinary)
  const check = async (where) =>
    expectNoLeak(session, { ...known, allowed: [...known.allowed, numberFrom(await total(session))] }, where)
  await page.locator('.customer-switch').click()
  await startWith(session, 'Kledingkast')
  await check('the compartment editor')
  await session.shot('customer-view-compartments')
  await page.locator('.front-picture__part').first().click()
  await check('a chosen compartment')
  await button(session, 'Klaar').first().click()
  await addPanelPiece(session)
  for (const preset of ['Zijkant', 'Legplank']) {
    await page.locator('.column').getByRole('button', { name: new RegExp(preset) }).first().click()
  }
  await check('the panel editor')
  await session.shot('customer-view-panels')
}

export async function refusedProjectShowsNoAmount(world) {
  const { session } = await open(world, RATES.ordinary)
  const { page } = session
  const broken = JSON.parse(readFileSync(fixture('quote-everything'), 'utf-8'))
  broken.quote.extras[0].cents = 47319.5
  writeFileSync(world.file('Kapot.mebo'), JSON.stringify(broken))
  await page.locator('.customer-switch').click()
  await session.answer('open', world.file('Kapot.mebo'))
  await session.menu('CmdOrCtrl+O')
  await page.getByText('Het projectbestand kan niet worden geopend of opgeslagen.').waitFor()
  assert.doesNotMatch(await pageContent(page), /47319/)
  await page.locator('.customer-switch').click()
  await page.getByText('47319', { exact: false }).waitFor()
}

export async function customerSeesNoCostAbove100(world) {
  const { session } = await open(world, RATES.above100)
  const rules = await rulesOf(session, RATES.above100)
  await session.page.locator('.customer-switch').click()
  await walk(session, rules, { shots: false })
}

const metadataText = (value) => {
  if (!value.startsWith('<')) {
    return value.slice(1, -1)
  }
  const bytes = Buffer.from(value.slice(1, -1), 'hex')
  return bytes[0] === 0xfe && bytes[1] === 0xff ? Buffer.from(bytes.subarray(2)).swap16().toString('utf16le') : bytes.toString('latin1')
}

async function pdfWithoutCost(world, rates, name) {
  const { session } = await open(world, rates)
  const { page } = session
  const rules = await rulesOf(session, rates)
  await page.locator('.customer-switch').click()
  await goToStep(session, 'price')
  for (const [label, file] of [
    ['Per regel', `${name}.pdf`],
    ['Eén prijs', `${name}-een-prijs.pdf`]
  ]) {
    const again = page.getByRole('button', { name: 'Nieuwe versie', exact: true })
    if ((await again.count()) > 0) {
      await again.click()
    }
    await page.getByRole('button', { name: label, exact: true }).click()
    await session.answer('save', world.file(file))
    await page.getByRole('button', { name: 'PDF opslaan', exact: true }).click()
    await page.locator('.quote-sheet__result').getByText(basename(file), { exact: false }).waitFor()
    await expectNoLeak(session, rules, `after saving ${file}`)
    const bytes = readFileSync(world.file(file))
    for (const drawn of [false, true]) {
      const text = pdfPages(bytes, { drawn }).join('\n')
      assert.deepEqual(leaksIn(text, rules), [], `${file} drawn ${drawn}`)
      assert.ok(amountsIn(text).length >= 3)
    }
    const raw = bytes.toString('latin1')
    const metadata = [...raw.matchAll(/\/(Title|Author|Subject|Keywords|Creator|Producer)\s*(\([^)]*\)|<[^>]*>)/g)]
      .map(([, key, value]) => `${key} ${metadataText(value)}`)
      .join('\n')
    assert.match(metadata, /^Title \S*\d/m)
    assert.deepEqual(leaksIn(metadata, rules), [], 'metadata')
    assert.doesNotMatch(metadata, /Author|Keywords|Subject/)
  }
  const calls = (await session.calls()).filter(({ kind }) => kind === 'save')
  for (const { options } of calls) {
    assert.deepEqual(leaksIn(basename(options.defaultPath), rules), [], 'the file name')
  }
}

export const pdfHoldsNoCost = (world) => pdfWithoutCost(world, RATES.ordinary, 'Offerte')
export const pdfHoldsNoCostAbove100 = (world) => pdfWithoutCost(world, RATES.above100, 'Offerte-hoog')
