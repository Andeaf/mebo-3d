import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { poll } from '../harness.mjs'
import { button, setContentSize } from '../pieces.mjs'
import { field, goToStep, readJson, sleep, total, undoButton } from '../world.mjs'

const FILE = 'company-settings-dev.json'
const SIZES = [
  [1266, 657],
  [1086, 637]
]

export const pricesMenu = (session) =>
  session.app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu().items[2].submenu.items.map(({ label, enabled, type }) => ({ label, enabled, type }))
  )

export async function openSettings(session) {
  await session.app.evaluate(({ Menu }) => {
    const { items } = Menu.getApplicationMenu().items[2].submenu
    items[items.length - 1].click()
  })
  await session.page.locator('#settings-title').waitFor()
}

export async function fillSettings(session, values) {
  for (const [name, value] of Object.entries(values)) {
    await field(session, `settings-${name}`).fill(value)
  }
}

export const SETTINGS_TYPED = {
  name: 'Voorbeeldbedrijf',
  address: 'Voorbeeldstraat 1\n0000 AA Voorbeeldstad',
  email: 'info@voorbeeld.example',
  phone: '000 000 0000',
  kvk: '00000000',
  btwNumber: 'NL000000000B00',
  boardMarkup: '40',
  worktopMarkup: '30',
  hardwareMarkup: '25',
  hourlyRateCents: '50',
  preparationFeeCents: '300'
}

const outside = (page) =>
  page.evaluate(() => {
    const area = document.querySelector('.settings')
    const bounds = area.getBoundingClientRect()
    return [...area.querySelectorAll('*')]
      .filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).position !== 'absolute')
      .filter((element) => {
        const box = element.getBoundingClientRect()
        const cut = ['BUTTON', 'LABEL', 'INPUT', 'H2', 'H3'].includes(element.tagName) && element.scrollWidth > element.clientWidth + 1
        return box.left < bounds.left - 1 || box.right > bounds.right + 1 || (cut && element.tagName !== 'INPUT')
      })
      .map((element) => `${element.tagName}.${element.className} "${element.textContent.slice(0, 40)}"`)
  })

export async function companySettingsScreen(world) {
  let session = await world.openWithCabinet()
  const { page } = session
  const path = join(world.dir, FILE)
  const before = await total(session)
  await openSettings(session)
  assert.equal(existsSync(path), false)
  for (const size of SIZES) {
    await setContentSize(session, size)
    for (const language of ['RO', 'EN', 'NL']) {
      await page.getByRole('button', { name: language, exact: true }).click()
      await sleep(100)
      assert.deepEqual(await outside(page), [], `${language} at ${size}`)
      await session.shot(`settings-${size[0]}-${language.toLowerCase()}`)
    }
  }
  await page.getByText('Nog 10 in te vullen', { exact: true }).waitFor()
  await fillSettings(session, SETTINGS_TYPED)
  await field(session, 'settings-boardMarkup').fill('1000,5')
  await field(session, 'settings-worktopMarkup').fill('237,25')
  await field(session, 'settings-worktopMarkup').press('Enter')
  await poll(async () => readJson(path).pricing, (pricing) => pricing.worktopMarkup === 23725, 'the settings on disk')
  assert.equal(readJson(path).pricing.boardMarkup, 4000)
  assert.equal(await field(session, 'settings-boardMarkup').inputValue(), '40')
  await page.getByText('Alles is ingevuld', { exact: true }).waitFor()
  await field(session, 'settings-hardwareMarkup').fill('')
  await field(session, 'settings-hardwareMarkup').press('Enter')
  await page.getByText('Nog 1 gegeven in te vullen', { exact: true }).waitFor()
  await field(session, 'settings-hardwareMarkup').fill('0')
  await field(session, 'settings-hardwareMarkup').press('Enter')
  await page.getByText('Alles is ingevuld', { exact: true }).waitFor()
  await page.keyboard.press('Delete')
  await page.keyboard.press('Control+z')
  assert.equal(await field(session, 'settings-hardwareMarkup').inputValue(), '0')
  await session.shot('settings-filled')
  await page.keyboard.press('Escape')
  await page.locator('.settings').waitFor({ state: 'detached' })
  assert.equal(await total(session), before)
  assert.ok(await undoButton(session).isEnabled())

  await session.answer('message', 1)
  await session.closeWindow()
  await session.exited
  assert.equal(readJson(path).company.address, SETTINGS_TYPED.address)

  writeFileSync(path, '{ half')
  session = await world.open()
  await openSettings(session)
  await session.page.getByText('Nog 10 in te vullen', { exact: true }).waitFor()
  assert.equal(readFileSync(join(world.dir, 'company-settings-dev-damaged.json'), 'utf-8'), '{ half')
  await session.shot('settings-damaged')
  await session.closeWindow()
  await session.exited

  const newer = '{"settingsVersion":2}'
  writeFileSync(path, newer)
  session = await world.open()
  await openSettings(session)
  await session.page.locator('.settings').getByText(/nieuwere versie/).first().waitFor()
  assert.equal(await session.page.locator('.settings input').count(), 0)
  await session.shot('settings-newer')
  await button(session, 'Klaar', '.settings').click()
  await goToStep(session, 'price')
  assert.equal(readFileSync(path, 'utf-8'), newer)
}
