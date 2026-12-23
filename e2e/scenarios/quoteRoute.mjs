import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { copyApp, poll } from '../harness.mjs'
import { pdfPages } from '../pdfText.mjs'
import { choice } from '../pieces.mjs'
import { addItem, expectDialogs, expectExit, expectTitle, field, goToStep, readJson, total } from '../world.mjs'

const SETTINGS_ITEM = 'Bedrijf en tarieven…'
const RELOAD_ITEM = 'Prijzen herladen'
const SETTINGS = [
  [/^Naam/, 'Voorbeeldbedrijf'],
  [/^Adres/, 'Voorbeeldstraat 1'],
  [/^E-mail/, 'info@voorbeeld.example'],
  [/^KvK/, '00000000'],
  [/^Btw-nummer/, 'NL000000000B00'],
  [/^Opslag.*plaat/i, '37,25'],
  [/^Opslag.*blad/i, '28,75'],
  [/^Opslag.*beslag/i, '31,5'],
  [/^Uurtarief/, '61,37'],
  [/^Voorbereiding/, '287,43']
]
const PRICES_CHECKED = /prijzen in de prijslijst/i

const digits = (text) => text.replace(/[^\d.,]/g, '')
const press = (session, name) =>
  session.page.locator('.price-stage__actions').getByRole('button', { name, exact: true }).click()
const result = (session) => session.page.locator('.quote-sheet__result')
const expectResult = (session, wanted) =>
  poll(() => result(session).allInnerTexts(), (texts) => texts.some((text) => text.includes(wanted)), wanted)

const clickMenu = (session, label) =>
  session.app.evaluate(({ Menu }, wanted) => {
    const items = Menu.getApplicationMenu().items.flatMap((item) => item.submenu?.items ?? [])
    items.find((item) => item.label === wanted).click()
  }, label)

async function fill(locator, value) {
  await locator.fill(value)
  await locator.blur()
}

async function openQuote(session) {
  await goToStep(session, 'price')
  await session.page.locator('.price-stage__bar').getByRole('button', { name: 'Offerte', exact: true }).click()
}

async function fillSettings(session) {
  await clickMenu(session, SETTINGS_ITEM)
  const screen = session.page.locator('.settings')
  await screen.waitFor()
  await session.shot('quote-settings-empty')
  for (const [label, value] of SETTINGS) {
    await fill(screen.getByLabel(label).first(), value)
  }
  await screen.getByLabel(PRICES_CHECKED).check()
  await session.shot('quote-settings-filled')
  await screen.getByRole('button', { name: 'Klaar', exact: true }).click()
}

async function fillCustomer(session, name = 'Testklant') {
  await fill(field(session, 'quote-name'), name)
  await fill(field(session, 'quote-address'), 'Teststraat 2\n0000 AA Teststad')
  await fill(field(session, 'quote-email'), 'klant@voorbeeld.example')
}

const shownAmounts = async (session) => [
  ...(await session.page.locator('.quote-lines td.quote-lines__amount').allInnerTexts()),
  ...(await session.page.locator('.quote-totals dd').allInnerTexts())
].map(digits)

async function readyKitchen(world) {
  const appDir = copyApp(join(world.dir, 'app'))
  const session = await world.open({ appDir })
  await fillSettings(session)
  for (const tile of ['Ladekast', 'Spoelkast', 'Vaatwasser', 'Onderkast', 'Bovenkast']) {
    await addItem(session, tile)
  }
  await openQuote(session)
  return { session, appDir }
}

export async function quoteFromEmptyToSaved(world) {
  const { session, appDir } = await readyKitchen(world)
  const { page } = session
  const year = new Date().getFullYear()
  assert.equal(await field(session, 'quote-number').inputValue(), `${year}-001`)
  await fillCustomer(session)
  await choice(session, 'Montage', 'Uren').click()
  await fill(field(session, 'quote-hours'), '6,5')
  await page.getByRole('button', { name: '+ Regel toevoegen', exact: true }).click()
  await fill(field(session, 'quote-extra-1-description'), 'Ledverlichting')
  await fill(field(session, 'quote-extra-1-amount'), '125')
  await page.getByLabel('Met opslag', { exact: true }).uncheck()
  await page.getByLabel('Vaatwasser', { exact: true }).check()
  const amounts = await shownAmounts(session)
  assert.ok(amounts.includes('125,00'))
  await session.shot('quote-filled')

  await press(session, 'Voorbeeld')
  await page.locator('.quote-preview').waitFor()
  await session.shot('quote-preview')
  const pdf = world.file('Offerte 1.pdf')
  const project = world.file('Keuken.mebo')
  await session.answer('save', project, pdf)
  await press(session, 'PDF opslaan')
  await expectResult(session, 'Offerte 1.pdf')
  await expectTitle(session, 'Keuken')
  const saveCalls = (await session.calls()).filter(({ kind }) => kind === 'save')
  assert.equal(saveCalls.length, 2)
  assert.match(saveCalls[1].options.defaultPath, new RegExp(`Offerte ${year}-001 - Testklant - CONCEPT\\.pdf$`))
  await session.shot('quote-saved')

  const text = pdfPages(readFileSync(pdf)).join('\n').replace(/\s+/g, ' ')
  for (const wanted of ['Testklant', 'Voorbeeldbedrijf', `${year}-001`, 'Ledverlichting', 'CONCEPT', ...amounts]) {
    assert.ok(text.includes(wanted), `${wanted} is not in the PDF`)
  }
  for (const internal of ['37,25', '28,75', '31,5', '61,37', '287,43', '6,5']) {
    const number = new RegExp(`(?<![\\d.,])${internal.replaceAll('.', '\\.')}0?(?!\\d)`)
    assert.doesNotMatch(text, number, `${internal} is in the PDF`)
  }
  assert.equal(readJson(project).quote.versions.length, 1)

  const prices = join(appDir, 'data', 'materials.json')
  const list = readJson(prices)
  list.materials.forEach((material) => (material.pricePerUnitEur *= 2))
  writeFileSync(prices, JSON.stringify(list))
  await clickMenu(session, RELOAD_ITEM)
  await page.locator('.quote-notice').getByText('De offerte zou nu', { exact: false }).waitFor()
  assert.deepEqual(await shownAmounts(session), amounts)
  assert.ok(await field(session, 'quote-name').isDisabled())
  await session.shot('quote-changed')

  await press(session, 'Nieuwe versie')
  assert.notDeepEqual(await shownAmounts(session), amounts)
  const second = await shownAmounts(session)
  await session.answer('save', world.file('Offerte 2.pdf'))
  await press(session, 'PDF opslaan')
  await expectResult(session, 'Offerte 2.pdf')
  await expectTitle(session, 'Keuken')
  const { versions } = readJson(project).quote
  assert.deepEqual(versions.map(({ version, number }) => [version, number]), [[1, `${year}-001`], [2, `${year}-001`]])
  await session.closeWindow()
  await expectExit(session)

  const again = await world.open({ appDir, file: project })
  await expectTitle(again, 'Keuken')
  await openQuote(again)
  assert.deepEqual(await shownAmounts(again), second)
  assert.equal(await again.page.locator('.quote-versions li').count(), 1)
  assert.equal(await again.page.getByRole('button', { name: 'PDF openen', exact: true }).count(), 0)
}

export async function quoteCancelledAtEachDialog(world) {
  const { session } = await readyKitchen(world)
  await fillCustomer(session)
  await press(session, 'PDF opslaan')
  await expectResult(session, 'Sla eerst het project op')
  await expectDialogs(session, 1)

  const project = world.file('Keuken.mebo')
  await session.answer('save', project)
  await press(session, 'PDF opslaan')
  await expectResult(session, 'geannuleerd')
  await expectTitle(session, 'Keuken')
  assert.deepEqual(readJson(project).quote.versions, [])
  assert.ok(await field(session, 'quote-name').isEnabled())

  const pdf = world.file('Offerte.pdf')
  await session.answer('save', pdf)
  await press(session, 'PDF opslaan')
  await expectResult(session, 'Offerte.pdf')
  assert.ok(existsSync(pdf))
  assert.equal(readJson(project).quote.versions.length, 1)
}

export async function quoteOnlyEditIsKept(world) {
  let session = await world.open()
  await openQuote(session)
  await fill(field(session, 'quote-name'), 'Testklant')
  await expectTitle(session, '● Naamloos')
  await session.closeWindow()
  const [question] = await expectDialogs(session, 1)
  assert.equal(question.kind, 'message')
  await poll(
    async () => (existsSync(world.recovery) ? readJson(world.recovery).project.quote.customer.name : null),
    (name) => name === 'Testklant',
    'the customer in the recovery file'
  )
  await session.kill()
  session = await world.open({ answers: { message: [0] } })
  await expectTitle(session, '● Naamloos')
  await openQuote(session)
  assert.equal(await field(session, 'quote-name').inputValue(), 'Testklant')
}

export async function customerViewInEveryLanguage(world) {
  const { session } = await readyKitchen(world)
  const { page } = session
  const cost = digits(await total(session))
  await page.locator('.customer-switch').click()
  await poll(() => total(session), (shown) => digits(shown) !== cost && /\d/.test(shown), 'the customer price')
  assert.equal(await page.locator('.price-stage__bar .segmented').count(), 0)
  for (const language of ['EN', 'RO', 'NL']) {
    await page.getByRole('button', { name: language, exact: true }).click()
    for (const step of ['room', 'cabinets', 'finishes', 'price']) {
      await goToStep(session, step)
      assert.ok(!(await page.content()).includes(cost), `the material cost is in ${step}`)
      await session.shot(`customer-view-${language.toLowerCase()}-${step}`)
    }
  }
}
