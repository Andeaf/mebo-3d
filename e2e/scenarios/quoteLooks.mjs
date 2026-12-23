import assert from 'node:assert/strict'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { screenshotDir } from '../harness.mjs'
import { join } from 'node:path'
import { pdfPages } from '../pdfText.mjs'
import { button, expectTidy, setContentSize } from '../pieces.mjs'
import { fillSettings, openSettings, SETTINGS_TYPED } from '../settings.mjs'
import { expectTitle, goToStep, openPriceTab, STEPS } from '../world.mjs'

const KITCHEN = fileURLToPath(new URL('../fixtures/quote-kitchen.mebo', import.meta.url))

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data])
  const size = Buffer.alloc(4)
  size.writeUInt32BE(data.length)
  const check = Buffer.alloc(4)
  check.writeUInt32BE(crc32(body))
  return Buffer.concat([size, body, check])
}

function transparentPng(width, height) {
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 6, 0, 0, 0], 8)
  const rows = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width / 2; x += 1) {
      rows.set([30, 80, 200, 255], y * (width * 4 + 1) + 1 + x * 4)
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

async function openKitchen(world, settings = SETTINGS_TYPED) {
  const file = world.file('Keuken.mebo')
  copyFileSync(KITCHEN, file)
  const session = await world.open({ file })
  await expectTitle(session, 'Keuken')
  await openSettings(session)
  await fillSettings(session, settings)
  return session
}

export async function logoOnTheQuote(world) {
  const session = await openKitchen(world)
  const { page } = session
  const choose = async (name, bytes) => {
    writeFileSync(world.file(name), bytes)
    await page.locator('.settings input[type="file"]').setInputFiles(world.file(name))
  }
  await choose('logo.svg.png', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
  await page.locator('.settings').getByText('Deze afbeelding kan niet worden gelezen', { exact: false }).waitFor()
  assert.equal(await page.locator('.settings__logo').count(), 0)
  await choose('logo.png', transparentPng(2400, 300))
  await page.locator('.settings__logo').waitFor()
  assert.equal(await page.locator('.settings__logo').evaluate((image) => image.naturalWidth), 1200)
  await session.shot('settings-logo')
  await button(session, 'Klaar', '.settings').click()
  await openPriceTab(session, 'Offerte')
  await session.answer('save', world.file('logo.pdf'))
  await page.getByRole('button', { name: 'PDF opslaan', exact: true }).click()
  await page.locator('.quote-sheet__result').getByText('logo.pdf', { exact: false }).waitFor()
  const bytes = readFileSync(world.file('logo.pdf'))
  copyFileSync(world.file('logo.pdf'), join(screenshotDir, 'example-logo.pdf'))
  assert.match(pdfPages(bytes)[0], /OFFERTE/)
  assert.ok(bytes.toString('latin1').split('/Subtype /Image').length > 2, 'the picture and the logo are in the PDF')
}

export async function customerViewFitsASmallWindow(world) {
  const session = await openKitchen(world)
  const { page } = session
  await button(session, 'Klaar', '.settings').click()
  await page.locator('.customer-switch').click()
  for (const [name, size] of Object.entries({ minimum: [1086, 637], laptop: [1266, 657] })) {
    await setContentSize(session, size)
    for (const language of ['EN', 'NL', 'RO']) {
      await page.getByRole('button', { name: language, exact: true }).click()
      for (const step of STEPS) {
        await goToStep(session, step)
        await expectTidy(session, `${name} ${language} ${step}`, { scrolls: step === 'price' })
      }
    }
    await session.shot(`customer-view-${name}-ro`)
  }
}

export async function aStepClosesTheSettings(world) {
  const session = await openKitchen(world)
  await goToStep(session, 'room')
  assert.equal(await session.page.locator('.settings').count(), 0)
  await session.page.locator('.column .step__title').waitFor()
}
