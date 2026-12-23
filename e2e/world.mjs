import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, poll, tempDir } from './harness.mjs'

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
export const readJson = (path) => JSON.parse(readFileSync(path, 'utf-8'))
export const widthsOf = (document) => document.scene.cabinets.map((cabinet) => cabinet.design.params?.widthMm)

export function createWorld(name) {
  const dir = tempDir()
  const sessions = []
  const world = {
    name,
    dir,
    recovery: join(dir, 'recovery-dev.json'),
    damaged: join(dir, 'recovery-dev-damaged.json'),
    file: (fileName) => join(dir, fileName),
    open: async (options = {}) => {
      const session = await launch({ userData: dir, ...options })
      session.gone = false
      void session.exited.then(() => (session.gone = true))
      sessions.push(session)
      return session
    },
    openWithCabinet: async (options) => {
      const session = await world.open(options)
      await addItem(session, 'Onderkast')
      return session
    },
    errors: () => sessions.flatMap((session) => session.errors),
    recoveryExists: (wanted, what) =>
      poll(async () => existsSync(world.recovery), (value) => value === wanted, `recovery file ${wanted}: ${what}`),
    recoveryWidth: (wanted) =>
      poll(
        async () => (existsSync(world.recovery) ? widthsOf(readJson(world.recovery).project)[0] : null),
        (value) => value === wanted,
        `recovery file with width ${wanted}`
      ),
    shotOfFailure: async () => {
      const last = sessions.at(-1)
      if (last !== undefined && !last.gone) {
        await last.shot(`FAIL-${name}`).catch(() => undefined)
      }
    },
    stop: async () => {
      for (const session of sessions) {
        if (!session.gone) {
          await session.kill()
        }
      }
    }
  }
  return world
}

export const field = (session, id) => session.page.locator(`[id="${id}"]`)
export const widthField = (session) => field(session, 'dim-params.width')
export const total = (session) => session.page.locator('.total__amount').innerText()
export const undoButton = (session) => session.page.locator('.header__history button').nth(0)
export const redoButton = (session) => session.page.locator('.header__history button').nth(1)

export async function setWidth(session, value) {
  await widthField(session).fill(String(value))
  await widthField(session).press('Enter')
}

export const expectTitle = (session, wanted) =>
  poll(() => session.page.title(), (title) => title === `${wanted} — Mebo 3D`, `title ${wanted}`)

export const expectDialogs = (session, count) =>
  poll(() => session.calls(), (calls) => calls.length >= count, `${count} dialogs`)

export async function expectExit(session) {
  await Promise.race([
    session.exited,
    sleep(20000).then(() => assert.fail('the window did not close'))
  ])
}

export const STEPS = ['room', 'cabinets', 'finishes', 'price']

export async function goToStep(session, step) {
  const button = session.page.locator('.steps__step').nth(STEPS.indexOf(step))
  if ((await button.getAttribute('aria-current')) !== 'step') {
    await button.click()
  }
}

export async function addItem(session, name) {
  await goToStep(session, 'cabinets')
  const close = session.page.locator('.more-options__head button')
  if ((await close.count()) > 0) {
    await close.click()
  }
  await session.page.locator('.catalogue').getByRole('button', { name, exact: true }).click()
}

export async function addPanelPiece(session) {
  await addItem(session, 'Maatwerkstuk')
  const starters = session.page.locator('.column')
  await starters.getByRole('button', { name: 'Meer', exact: true }).click()
  await starters.getByRole('button', { name: 'Paneel voor paneel bouwen', exact: true }).click()
}

export async function setRoom(session, width, length) {
  await goToStep(session, 'room')
  for (const [id, value] of [['dim-room.width', width], ['dim-room.length', length]]) {
    await field(session, id).fill(String(value))
    await field(session, id).press('Enter')
  }
}

export async function setPlinth(session, mm) {
  await goToStep(session, 'finishes')
  await field(session, 'dim-finishes.plinthHeight').fill(String(mm))
  await field(session, 'dim-finishes.plinthHeight').press('Enter')
}

export async function openMore(session) {
  const more = session.page.locator('.bar .button--disclosure')
  if ((await more.getAttribute('aria-expanded')) === 'false') {
    await more.evaluate((button) => button.click())
  }
}

const PRICE_TABS = ['Offerte', 'Prijsopbouw', 'Zaaglijst']

export async function openPriceTab(session, name) {
  await goToStep(session, 'price')
  await session.page.locator('.price-stage__bar .segmented__option').nth(PRICE_TABS.indexOf(name)).click()
}

export async function selectFromPriceList(session, number) {
  await openPriceTab(session, 'Prijsopbouw')
  await session.page.locator('.cabinet-list__row').nth(number - 1).click()
}

export async function saveTo(session, path, name) {
  await session.answer('save', path)
  await session.menu('CmdOrCtrl+Shift+S')
  await expectTitle(session, name)
  return readJson(path)
}

export const selectionBar = (session) => session.page.locator('.bar[data-cabinet-id]')
export const selectedId = (session) => selectionBar(session).getAttribute('data-cabinet-id')
export const selectedName = (session) => session.page.locator('.bar__name strong').innerText()

const STILL_FRAMES = 6

export async function labelAt(session, id) {
  const label = session.page.locator(`[data-width="${id}"]`)
  await label.waitFor()
  return label.evaluate(
    (element, frames) =>
      new Promise((done) => {
        let earlier = null
        let still = 0
        const look = () => {
          const { x, y, width } = element.getBoundingClientRect()
          const now = [x + width / 2, y]
          still = earlier !== null && now.every((value, axis) => value === earlier[axis]) ? still + 1 : 0
          earlier = now
          if (still === frames) {
            done(now)
          } else {
            requestAnimationFrame(look)
          }
        }
        look()
      }),
    STILL_FRAMES
  )
}

export async function pressPoint(session, id) {
  const { page } = session
  const canvas = await page.locator('canvas').boundingBox()
  const [x, labelY] = await labelAt(session, id)
  const heights = await page.evaluate(
    ([px, ys]) => ys.filter((y) => document.elementFromPoint(px, y)?.tagName === 'CANVAS'),
    [x, Array.from({ length: 38 }, (_, index) => canvas.y + canvas.height * (0.12 + index * 0.02))]
  )
  heights.sort((a, b) => Math.abs(a - labelY) - Math.abs(b - labelY))
  for (const y of heights) {
    await page.mouse.click(x, y)
    if ((await selectionBar(session).count()) > 0 && (await selectedId(session)) === id) {
      return [x, y]
    }
  }
  return assert.fail(`${id} is not in the view`)
}

export async function cabinetPositions(session, count = 1) {
  const spots = []
  for (let number = count; number > 0; number -= 1) {
    await selectFromPriceList(session, number)
    spots.unshift(await pressPoint(session, `cab-${number}`))
  }
  return spots
}
