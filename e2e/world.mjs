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
export const total = (session) => session.page.locator('.panel--price .quote__total-amount').last().innerText()
export const undoButton = (session) => session.page.locator('.toolbar__button--icon').nth(0)
export const redoButton = (session) => session.page.locator('.toolbar__button--icon').nth(1)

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

export async function addItem(session, name) {
  await session.page.locator('.toolbar button[aria-haspopup]').click()
  await session.page.getByRole('menuitem', { name, exact: true }).click()
}

const isSelected = async (session) => (await field(session, 'position-x').count()) > 0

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
        const x = Number(await field(session, 'position-x').inputValue())
        if (!hits.has(x)) {
          hits.set(x, at)
        }
        await page.mouse.click(...empty)
      }
    }
  }
  return [...hits.entries()].sort(([a], [b]) => a - b).map(([, at]) => at)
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
