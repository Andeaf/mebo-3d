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

export async function selectFromPriceList(session, number) {
  await goToStep(session, 'price')
  await session.page.locator('.cabinet-list__row').nth(number - 1).click()
}

export async function saveTo(session, path, name) {
  await session.answer('save', path)
  await session.menu('CmdOrCtrl+Shift+S')
  await expectTitle(session, name)
  return readJson(path)
}

const selectionBar = (session) => session.page.locator('.bar[data-cabinet-id]')
const isSelected = async (session) => (await selectionBar(session).count()) > 0
export const selectedId = (session) => selectionBar(session).getAttribute('data-cabinet-id')
export const selectedName = (session) => session.page.locator('.bar__name strong').innerText()

async function emptyFloor(session, box) {
  for (const gy of [0.8, 0.76, 0.84, 0.72]) {
    for (const gx of [0.5, 0.56, 0.44]) {
      const at = [box.x + box.width * gx, box.y + box.height * gy]
      await session.page.mouse.click(...at)
      if (!(await isSelected(session))) {
        return at
      }
    }
  }
  return null
}

async function scanForCabinets(session, box, empty) {
  const { page } = session
  const hits = new Map()
  for (let gx = 0.2; gx < 0.85; gx += 0.04) {
    for (const gy of [0.5, 0.56, 0.62]) {
      const at = [box.x + box.width * gx, box.y + box.height * gy]
      await page.mouse.click(...at)
      if (await isSelected(session)) {
        const id = await selectedId(session)
        if (!hits.has(id)) {
          hits.set(id, at)
        }
        await page.mouse.click(...empty)
      }
    }
  }
  return [...hits.values()]
}

export async function cabinetPositions(session, count = 1) {
  const box = await session.page.locator('canvas').boundingBox()
  const empty = await poll(() => emptyFloor(session, box), (at) => at !== null, 'the 3D view to take a click')
  return poll(
    () => scanForCabinets(session, box, empty),
    (spots) => spots.length === count,
    `${count} cabinets in the 3D view`
  )
}
