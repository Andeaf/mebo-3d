import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { copyApp, poll, screenshotDir } from '../harness.mjs'
import { numberFrom } from '../leaks.mjs'
import { choice } from '../pieces.mjs'
import { fillSettings, openSettings, SETTINGS_TYPED } from '../settings.mjs'
import { expectTitle, field, goToStep, openPriceTab, sleep } from '../world.mjs'

const fixture = (name) => fileURLToPath(new URL(`../fixtures/${name}.mebo`, import.meta.url))
const PRICES = fileURLToPath(new URL('../../src/core/__tests__/fixtures/quotePrices.json', import.meta.url))

const amounts = async (session) =>
  (
    await session.page
      .locator('.quote-lines td.quote-lines__amount, .quote-totals dd')
      .evaluateAll((cells) => cells.map((cell) => cell.textContent))
  ).map(numberFrom)

async function openExample(world, name, { checked }) {
  const appDir = copyApp(join(world.dir, 'app'))
  copyFileSync(PRICES, join(appDir, 'data', 'materials.json'))
  const file = world.file(`${name}.mebo`)
  copyFileSync(fixture(name), file)
  const session = await world.open({ appDir, file })
  await expectTitle(session, name)
  await openSettings(session)
  await fillSettings(session, {
    ...SETTINGS_TYPED,
    payment: '40% bij opdracht, 60% na montage.',
    delivery: 'Zes weken na akkoord.',
    notIncluded: 'Elektra en loodgieterswerk.'
  })
  if (checked) {
    await session.page.locator('.settings').getByLabel(/prijzen in de prijslijst/i).check()
  }
  await session.page.locator('.settings .button--done').click()
  await openPriceTab(session, 'Offerte')
  return session
}

async function savePdf(world, session, name) {
  const { page } = session
  await session.answer('save', world.file(name))
  await page.getByRole('button', { name: 'PDF opslaan', exact: true }).click()
  await page.locator('.quote-sheet__result').getByText(name, { exact: false }).waitFor()
  mkdirSync(screenshotDir, { recursive: true })
  copyFileSync(world.file(name), join(screenshotDir, name))
}

export async function exampleKitchenQuote(world) {
  const session = await openExample(world, 'quote-kitchen', { checked: true })
  const { page } = session
  const lines = [220, 150, 50, 140, 140, 250, 20, 300, 600, 125]
  const totals = [1995, 418.95, 2413.95]
  assert.deepEqual(await amounts(session), [...lines, ...totals])
  await session.shot('example-kitchen-quote')
  await openPriceTab(session, 'Prijsopbouw')
  await session.shot('example-kitchen-build-up')
  const rows = await page
    .locator('.price-stage table')
    .first()
    .locator('tbody tr')
    .evaluateAll((all) => all.map((row) => [...row.cells].map((cell) => cell.textContent)))
  const first = rows[0].join(' ')
  for (const wanted of ['68,28', '43,20', '111,48', '149,59', '68,00', '217,59', '220,00']) {
    assert.ok(first.includes(wanted), `${wanted} in ${first}`)
  }
  const stage = await page.locator('.price-stage').innerText()
  for (const wanted of ['494,46', '165,48', '120,00', '300,00', '10,06']) {
    assert.ok(stage.includes(wanted), `${wanted} on the build-up tab`)
  }
  await openPriceTab(session, 'Zaaglijst')
  await session.shot('example-kitchen-cut-list')
  await openPriceTab(session, 'Offerte')
  await page.getByRole('button', { name: 'Voorbeeld', exact: true }).click()
  await page.locator('.quote-preview').waitFor()
  await poll(
    () =>
      session.app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].webContents.mainFrame.framesInSubtree.length
      ),
    (count) => count === 4,
    'the PDF viewer'
  )
  await sleep(1500)
  await session.shot('example-kitchen-preview')
  await savePdf(world, session, 'example-normal.pdf')
  await session.shot('example-kitchen-saved')
  await page.getByRole('button', { name: 'Nieuwe versie', exact: true }).click()
  await page.getByRole('button', { name: 'Eén prijs', exact: true }).click()
  assert.deepEqual(await amounts(session), totals)
  await savePdf(world, session, 'example-one-price.pdf')
}

export async function exampleWardrobeQuote(world) {
  const session = await openExample(world, 'quote-wardrobe', { checked: false })
  assert.deepEqual(await amounts(session), [840, 200, 1040, 218.4, 1258.4])
  await session.shot('example-wardrobe-concept')
  await savePdf(world, session, 'example-concept.pdf')
}

export async function actionsForOneQuote(world) {
  const project = JSON.parse(readFileSync(fixture('quote-kitchen'), 'utf-8'))
  const session = await openExample(world, 'quote-kitchen', { checked: true })
  const { page } = session
  await page.getByRole('button', { name: 'Offerte leegmaken', exact: true }).click()
  await page.getByRole('button', { name: 'Leegmaken', exact: true }).click()
  await goToStep(session, 'cabinets')
  let actions = 0
  const click = async (locator) => {
    actions += 1
    await locator.click()
  }
  const type = async (id, value) => {
    actions += 1
    await field(session, id).fill(value)
  }
  const add = page.getByRole('button', { name: '+ Regel toevoegen', exact: true })
  const began = Date.now()
  await click(page.locator('.steps__step').nth(3))
  await type('quote-name', project.quote.customer.name)
  await type('quote-address', project.quote.customer.address)
  await type('quote-email', project.quote.customer.email)
  await click(choice(session, 'Montage', 'Uren'))
  await type('quote-hours', '6')
  await click(add)
  await type('quote-extra-1-description', 'Vaatwasser')
  await type('quote-extra-1-amount', '480')
  await click(add)
  await type('quote-extra-2-description', 'Ledverlichting')
  await type('quote-extra-2-amount', '125')
  await click(page.getByLabel('Met opslag', { exact: true }).nth(1))
  await click(page.getByLabel('Vaatwasser', { exact: true }))
  await session.answer('save', world.file('Offerte.pdf'))
  await click(page.getByRole('button', { name: 'PDF opslaan', exact: true }))
  actions += 1
  await page.locator('.quote-sheet__result').getByText('Offerte.pdf', { exact: false }).waitFor()
  assert.equal((await amounts(session)).at(-1), 2413.95)
  console.log(`one quote: ${actions} actions, ${Date.now() - began} ms by the test`)
  assert.ok(actions <= 20)
}

export async function fiftyVersionsSayWhyThereIsNoMore(world) {
  const session = await openExample(world, 'quote-wardrobe', { checked: true })
  await savePdf(world, session, 'vol.pdf')
  await session.menu('CmdOrCtrl+S')
  await sleep(500)
  const project = JSON.parse(readFileSync(world.file('quote-wardrobe.mebo'), 'utf-8'))
  const [first] = project.quote.versions
  project.quote.versions = Array.from({ length: 50 }, (_, index) => ({ ...first, version: index + 1 }))
  writeFileSync(world.file('Vol.mebo'), JSON.stringify(project))
  await session.answer('open', world.file('Vol.mebo'))
  await session.menu('CmdOrCtrl+O')
  await expectTitle(session, 'Vol')
  await openPriceTab(session, 'Offerte')
  await session.page.getByText('het hoogste aantal versies bereikt', { exact: false }).waitFor()
  assert.ok(await session.page.getByRole('button', { name: 'Nieuwe versie', exact: true }).isDisabled())
}
