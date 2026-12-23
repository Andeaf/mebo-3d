import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { copyApp, poll } from '../harness.mjs'
import { expectTitle, goToStep, openPriceTab, total } from '../world.mjs'

const LANGUAGES = {
  EN: { width: 'Width', total: 'Total (excl. VAT)', add: 'Add a cabinet', file: 'File', title: 'Untitled' },
  RO: { width: 'Lățime', total: 'Total (fără TVA)', add: 'Adaugă un corp', file: 'Fișier', title: 'Fără titlu' },
  NL: { width: 'Breedte', total: 'Totaal (excl. btw)', add: 'Kast toevoegen', file: 'Bestand', title: 'Naamloos' }
}

const choose = (session, name) => session.page.getByRole('button', { name, exact: true }).click()
const firstMenu = (session) => session.app.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].label)

export async function languages(world) {
  let session = await world.openWithCabinet()
  const amount = await total(session)
  for (const [name, words] of Object.entries(LANGUAGES)) {
    await choose(session, name)
    await goToStep(session, 'cabinets')
    await session.page.getByRole('heading', { name: words.add, exact: true }).waitFor()
    await session.shot(`language-${name.toLowerCase()}-cabinets`)
    await goToStep(session, 'finishes')
    await session.shot(`language-${name.toLowerCase()}-finishes`)
    await openPriceTab(session, 'Prijsopbouw')
    await session.page.getByText(words.total, { exact: true }).waitFor()
    await session.shot(`language-${name.toLowerCase()}-price`)
    await goToStep(session, 'room')
    await session.page.locator('.field__label', { hasText: words.width }).first().waitFor()
    await poll(() => firstMenu(session), (label) => label === words.file, `menu ${words.file}`)
    await expectTitle(session, `● ${words.title}`)
    assert.equal(await total(session), amount)
    await session.shot(`language-${name.toLowerCase()}-room`)
  }
  await choose(session, 'RO')
  await session.answer('message', 1)
  await session.closeWindow()
  await session.exited
  session = await world.open()
  await expectTitle(session, LANGUAGES.RO.title)
}

export async function priceListComma(world) {
  const appDir = copyApp(join(world.dir, 'app'))
  const file = join(appDir, 'data', 'materials.json')
  const good = readFileSync(file, 'utf-8')
  const price = /("pricePerUnitEur": )(\d+)(\.\d+)?/
  const bad = good.replace(price, '$114,50')
  const line = good.slice(0, price.exec(good).index).split('\n').length
  writeFileSync(file, bad)
  const session = await world.open({ appDir })
  const error = session.page.locator('.notice__text')
  const reload = () =>
    session.app.evaluate(({ Menu }) => Menu.getApplicationMenu().items[2].submenu.items[1].click())
  await error.waitFor()
  for (const [name, words] of Object.entries({
    NL: `regel ${line}: schrijf 14.50 in plaats van 14,50`,
    EN: `line ${line}: write 14.50 instead of 14,50`,
    RO: `linia ${line}: scrie 14.50 în loc de 14,50`
  })) {
    await choose(session, name)
    assert.ok((await error.innerText()).includes(words), await error.innerText())
    await session.shot(`price-comma-${name.toLowerCase()}`)
  }
  assert.equal(readFileSync(file, 'utf-8'), bad)
  writeFileSync(file, good)
  await reload()
  await poll(() => error.count(), (count) => count === 0, 'the prices to come back')
  await poll(() => total(session), (shown) => /\d/.test(shown), 'the total to come back')
}
