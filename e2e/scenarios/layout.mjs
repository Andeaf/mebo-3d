import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { copyApp, poll, root } from '../harness.mjs'
import {
  addItem,
  addPanelPiece,
  expectTitle,
  field,
  goToStep,
  openMore,
  selectFromPriceList,
  setPlinth,
  sleep,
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

const VIEWS = ['3d', 'front', 'top']

const showView = (session, view) =>
  session.page.locator('.v-bar__group').last().locator('button').nth(VIEWS.indexOf(view)).click()

const WINDOWS = { '1280x720': [1266, 657], minimum: [1086, 637] }

const problems = (page) =>
  page.evaluate(() => {
    const found = []
    const all = (selector) => [...document.querySelectorAll(selector)]
    const scrolls = (element) => element.querySelector('.quote-fields') !== null
    const inside = (selector, area) => {
      const outer = document.querySelector(area)?.getBoundingClientRect()
      for (const element of all(selector)) {
        const box = element.getBoundingClientRect()
        const fits =
          box.left >= outer.left - 0.5 &&
          box.right <= outer.right + 0.5 &&
          (scrolls(document.querySelector(area)) ||
            (box.top >= outer.top - 0.5 && box.bottom <= outer.bottom + 0.5))
        if (!fits) {
          found.push(`${selector} "${element.textContent.slice(0, 30)}" sticks out of ${area}`)
        }
      }
    }
    const holdsItsContent = (selector) => {
      for (const element of all(selector)) {
        if ((!scrolls(element) && element.scrollHeight > element.clientHeight + 1) || element.scrollWidth > element.clientWidth + 1) {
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
    const apart = (selector, others) => {
      for (const element of all(selector)) {
        const box = element.getBoundingClientRect()
        for (const other of all(others)) {
          const against = other.getBoundingClientRect()
          if (
            box.left < against.right - 0.5 &&
            against.left < box.right - 0.5 &&
            box.top < against.bottom - 0.5 &&
            against.top < box.bottom - 0.5
          ) {
            found.push(`${selector} "${element.textContent.slice(0, 30)}" covers "${other.textContent.slice(0, 30)}"`)
          }
        }
      }
    }
    inside('.bar', '.viewport-area')
    inside('.v-bar button', '.viewport-area')
    inside('.notices > *', '.stage')
    apart('.v-bar button', '.notices > *')
    apart('.v-bar button', '.bar')
    apart('.notices > *', '.bar')
    apart('.v-label, .v-total', '.v-bar button, .bar')
    apart('.more-options', '.viewport-area')
    inside('.bar__row > *', '.bar')
    noOverlap('.bar__row > *')
    return found
  })

async function check(session, what) {
  await session.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  assert.deepEqual(await problems(session.page), [], what)
}

async function setContentSize(session, [width, height]) {
  const asked = [width, height]
  await poll(
    async () => {
      await session.app.evaluate(({ BrowserWindow }, size) => {
        const [window] = BrowserWindow.getAllWindows()
        window.setMinimumSize(400, 400)
        window.setContentSize(...size)
      }, asked)
      await sleep(300)
      const shown = await session.page.evaluate(() => [window.innerWidth, window.innerHeight])
      asked[0] += width - shown[0]
      asked[1] += height - shown[1]
      return shown
    },
    ([w, h]) => Math.abs(w - width) <= 2 && Math.abs(h - height) <= 2,
    `the window to be ${width} x ${height}`
  )
}

export async function noticesStayClear(world) {
  const session = await world.open()
  const { page } = session
  await session.answer('open', world.file('Weg.mebo'))
  await session.menu('CmdOrCtrl+O')
  await page.locator('.notice__text').waitFor()
  await setPlinth(session, 100)
  for (let count = 0; count < 7; count += 1) {
    await addItem(session, 'Onderkast')
  }
  await page.locator('.v-msg').waitFor()
  for (const [name, size] of Object.entries(WINDOWS)) {
    await setContentSize(session, size)
    for (const language of ['EN', 'RO', 'NL']) {
      await page.getByRole('button', { name: language, exact: true }).click()
      for (const view of VIEWS) {
        await showView(session, view)
        assert.equal(await page.locator('.notices > *').count(), 2)
        const tag = `${name}-${language.toLowerCase()}-notices-${view}`
        await session.shot(tag)
        await check(session, tag)
      }
    }
  }
}

export async function fits1280x720(world) {
  const session = await world.open()
  const { page } = session
  for (const tile of TILES) {
    await addItem(session, tile)
  }
  await selectFromPriceList(session, TILES.indexOf('Onderkast met lade') + 1)
  await page.locator('.bar__choice').getByRole('button', { name: '1', exact: true }).click()
  assert.equal(await page.locator('.bar .door-side').count(), 1)
  await selectFromPriceList(session, TILES.length)
  await openMore(session)
  await field(session, 'own-front').selectOption('front-blue-18')
  await addPanelPiece(session)
  await page.keyboard.press('Escape')
  for (const [name, [width, height]] of Object.entries(WINDOWS)) {
    await setContentSize(session, [width, height])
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
      await selectFromPriceList(session, 1)
      for (const view of [...VIEWS, '3d']) {
        await showView(session, view)
        await check(session, `${tag} ${view}`)
      }
      for (let number = 1; number <= TILES.length + 1; number += 1) {
        await selectFromPriceList(session, number)
        await check(session, `${tag} bar of cabinet ${number}`)
        await showView(session, 'front')
        await check(session, `${tag} front view of cabinet ${number}`)
        await showView(session, '3d')
        await openMore(session)
        await check(session, `${tag} more options of cabinet ${number}`)
        if (number <= 3) {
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
