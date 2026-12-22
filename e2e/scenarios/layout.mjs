import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { copyApp, poll, root } from '../harness.mjs'
import {
  addItem,
  expectTitle,
  field,
  goToStep,
  openMore,
  selectFromPriceList,
  STEPS,
  total
} from '../world.mjs'

const TILES = [
  'Onderkast',
  'Ladekast',
  'Onderkast met lade',
  'Spoelkast',
  'Oven en kookplaat',
  'Vaatwasser',
  'Koelkastkolom',
  'Kolomkast',
  'Bovenkast'
]

const WINDOWS = { '1280x720': [1266, 657], minimum: [1086, 661] }

const problems = (page) =>
  page.evaluate(() => {
    const found = []
    const all = (selector) => [...document.querySelectorAll(selector)]
    const inside = (selector, area) => {
      const outer = document.querySelector(area)?.getBoundingClientRect()
      for (const element of all(selector)) {
        const box = element.getBoundingClientRect()
        const fits =
          box.left >= outer.left - 0.5 &&
          box.right <= outer.right + 0.5 &&
          box.top >= outer.top - 0.5 &&
          box.bottom <= outer.bottom + 0.5
        if (!fits) {
          found.push(`${selector} "${element.textContent.slice(0, 30)}" sticks out of ${area}`)
        }
      }
    }
    const holdsItsContent = (selector) => {
      for (const element of all(selector)) {
        if (element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1) {
          found.push(`${selector} "${element.textContent.slice(0, 30)}" is too small for its content`)
        }
      }
    }
    const noOverlap = (selector) => {
      const boxes = all(selector).map((element) => element.getBoundingClientRect())
      boxes.slice(1).forEach((box, index) => {
        if (box.left < boxes[index].right - 0.5) {
          found.push(`${selector} ${index + 1} overlaps the one before it`)
        }
      })
    }
    const oneLine = (selector) => {
      for (const element of all(selector)) {
        if (element.getBoundingClientRect().height > 46) {
          found.push(`${selector} "${element.textContent}" wraps`)
        }
      }
    }
    inside('.header > *', '.header')
    noOverlap('.header > *')
    oneLine('.steps__step, .bar__row > .button')
    holdsItsContent('.column, .bar__name, .tile, .swatch, .total, .more-options')
    inside('.column button, .column input', '.column')
    inside('.bar', '.viewport-area')
    inside('.bar__row > *', '.bar')
    noOverlap('.bar__row > *')
    return found
  })

async function check(session, what) {
  await session.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  assert.deepEqual(await problems(session.page), [], what)
}

export async function fits1280x720(world) {
  const session = await world.open()
  const { page } = session
  for (const tile of TILES) {
    await addItem(session, tile)
  }
  await openMore(session)
  await field(session, 'own-front').selectOption('front-blue-18')
  await addItem(session, 'Maatwerkstuk')
  await page.keyboard.press('Escape')
  for (const [name, [width, height]] of Object.entries(WINDOWS)) {
    await session.app.evaluate(
      ({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(...size),
      [width, height]
    )
    await poll(
      () => page.evaluate(() => [window.innerWidth, window.innerHeight]),
      ([w, h]) => Math.abs(w - width) <= 2 && Math.abs(h - height) <= 2,
      `the window to be ${width} x ${height}`
    )
    for (const language of ['EN', 'RO', 'NL']) {
      await page.getByRole('button', { name: language, exact: true }).click()
      const tag = `${name}-${language.toLowerCase()}`
      for (const step of STEPS) {
        await goToStep(session, step)
        await check(session, `${tag} ${step}`)
        if (name !== 'minimum') {
          await session.shot(`${tag}-${step}`)
        }
      }
      for (let number = 1; number <= TILES.length + 1; number += 1) {
        await selectFromPriceList(session, number)
        await check(session, `${tag} bar of cabinet ${number}`)
        await openMore(session)
        await check(session, `${tag} more options of cabinet ${number}`)
        if (number === 1 || number === 2) {
          await session.shot(`${tag}-selected-${number}`)
        }
      }
    }
  }
}

export async function openSchema4(world) {
  const { file, prices, totalEur } = JSON.parse(
    readFileSync(join(root, 'src/core/__tests__/fixtures/schema4.json'), 'utf-8')
  )
  const appDir = copyApp(join(world.dir, 'app'))
  writeFileSync(join(appDir, 'data', 'materials.json'), JSON.stringify(prices))
  const path = world.file('Oud.mebo')
  writeFileSync(path, JSON.stringify(file))
  const session = await world.open({ appDir, file: path })
  await expectTitle(session, 'Oud')
  const wanted = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(totalEur)
  const plain = (text) => text.replace(/\s/g, ' ')
  assert.equal(plain(await total(session)), plain(wanted))
}
