import assert from 'node:assert/strict'
import { poll } from '../harness.mjs'
import {
  addItem,
  expectTitle,
  goToStep,
  saveTo,
  selectedId,
  selectFromPriceList,
  setPlinth,
  sleep,
  undoButton,
  widthsOf
} from '../world.mjs'

const showView = (session, name) => session.page.getByRole('button', { name, exact: true }).click()
const placesOf = (document) => document.scene.cabinets.map(({ positionX }) => positionX)
const bar = (session) => session.page.locator('.bar[data-cabinet-id]')

async function redrawn(session) {
  await sleep(300)
  await session.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
}

async function labelAt(session, id) {
  let earlier = null
  return poll(
    async () => {
      await redrawn(session)
      const box = await session.page.locator(`[data-width="${id}"]`).boundingBox()
      const now = [box.x + box.width / 2, box.y]
      const still = earlier !== null && now.every((value, axis) => Math.abs(value - earlier[axis]) < 0.5)
      earlier = now
      return still ? now : null
    },
    (place) => place !== null,
    `the width label of ${id} to come to rest`
  )
}

const labelX = async (session, id) => (await labelAt(session, id))[0]

async function pressPoint(session, id) {
  const { page } = session
  const canvas = await page.locator('canvas').boundingBox()
  const x = await labelX(session, id)
  for (let part = 0.86; part > 0.1; part -= 0.02) {
    const y = canvas.y + canvas.height * part
    const covered = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName !== 'CANVAS', [x, y])
    if (covered) {
      continue
    }
    await page.mouse.click(x, y)
    if ((await bar(session).count()) > 0 && (await selectedId(session)) === id) {
      return [x, y]
    }
  }
  return assert.fail(`${id} is not in the view`)
}

async function dragBy(session, id, mm, pixelsPerMm, release) {
  const { mouse } = session.page
  const [x, y] = await pressPoint(session, id)
  await mouse.move(x, y)
  await mouse.down()
  await mouse.move(x + mm * pixelsPerMm, y, { steps: 12 })
  await sleep(100)
  await release()
}

async function threeInARow(world) {
  const session = await world.open()
  await setPlinth(session, 100)
  for (const name of ['Onderkast', 'Spoelkast', 'Onderkast']) {
    await addItem(session, name)
  }
  return session
}

export async function reorderByDragging(world) {
  const session = await threeInARow(world)
  const { page } = session
  const drop = () => page.mouse.up()
  const save = (name) => saveTo(session, world.file(`${name}.mebo`), name)
  assert.deepEqual(placesOf(await save('Begin')), [-1700, -1000, -300])
  for (const view of ['Vooraanzicht', 'Bovenaanzicht']) {
    await showView(session, view)
    const scale = ((await labelX(session, 'cab-3')) - (await labelX(session, 'cab-1'))) / 1400
    await dragBy(session, 'cab-1', 750, scale, drop)
    assert.deepEqual(placesOf(await save(`${view}-heen`)), [-900, -1600, -300], view)
    await undoButton(session).click()
    assert.deepEqual(placesOf(await save(`${view}-terug`)), [-1700, -1000, -300], 'one drag is one undo step')
    await dragBy(session, 'cab-1', 750, scale, async () => {
      await page.keyboard.press('Escape')
      await page.mouse.up()
    })
    assert.deepEqual(placesOf(await save(`${view}-esc`)), [-1700, -1000, -300], 'Escape puts everything back')
  }
}

export async function reorderIn3d(world) {
  const session = await threeInARow(world)
  const { page } = session
  const save = (name) => saveTo(session, world.file(`${name}.mebo`), name)
  await page.getByRole('button', { name: 'Alles in beeld' }).click()
  const labels = []
  for (const number of [3, 1]) {
    await selectFromPriceList(session, number)
    labels.push(await labelAt(session, `cab-${number}`))
  }
  const [last, first] = labels
  const [x, y] = [first[0], first[1] - 120]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + (last[0] - first[0]) * 0.7, y + (last[1] - first[1]) * 0.7, { steps: 12 })
  await sleep(100)
  await page.mouse.up()
  assert.equal(await selectedId(session), 'cab-1')
  assert.deepEqual(placesOf(await save('Heen')), [-900, -1600, -300], `dragged from ${first} towards ${last}`)
  await undoButton(session).click()
  assert.deepEqual(placesOf(await save('Terug')), [-1700, -1000, -300])
}

export async function deleteAndDuplicateKeys(world) {
  const session = await threeInARow(world)
  const { page } = session
  const save = (name) => saveTo(session, world.file(`${name}.mebo`), name)
  await page.keyboard.press('Control+d')
  assert.deepEqual(widthsOf(await save('Vier')), [600, 800, 600, 600])
  await page.keyboard.press('Delete')
  assert.deepEqual(widthsOf(await save('Drie')), [600, 800, 600])
  assert.equal(await bar(session).count(), 0)
  await page.keyboard.press('Delete')
  await page.keyboard.press('Control+z')
  assert.deepEqual(widthsOf(await save('Terug')), [600, 800, 600, 600])
  await addItem(session, 'Onderkast')
  await page.locator('[id="dim-params.width"]').click()
  await page.keyboard.press('Delete')
  await page.keyboard.press('Escape')
  assert.equal(widthsOf(await save('Veld')).length, 5, 'Delete in a field edits the text')
}

export async function openDoors(world) {
  const session = await threeInARow(world)
  const { page } = session
  await saveTo(session, world.file('Deuren.mebo'), 'Deuren')
  const picture = async () => {
    await sleep(300)
    const { x, y, width, height } = await page.locator('canvas').boundingBox()
    return page.screenshot({ clip: { x, y: y + 130, width, height: height - 240 } })
  }
  for (const view of ['3D', 'Vooraanzicht', 'Bovenaanzicht']) {
    await showView(session, view)
    const closed = await picture()
    await page.getByRole('button', { name: 'Deuren openen' }).click()
    const open = await picture()
    assert.ok(!closed.equals(open), `the doors open in ${view}`)
    await session.shot(`open-doors-${view.toLowerCase()}`)
    await page.getByRole('button', { name: 'Deuren sluiten' }).click()
    await poll(async () => (await picture()).equals(closed), Boolean, `the doors to close in ${view}`)
  }
  await expectTitle(session, 'Deuren')
}

const shownLabels = (session) =>
  session.page.evaluate(() =>
    [...document.querySelectorAll('.v-label, .v-total')]
      .filter((element) => element.checkVisibility({ visibilityProperty: true }))
      .map((element) => element.dataset.width ?? element.dataset.total)
  )

export async function priceStepHidesTheDrawing(world) {
  const session = await threeInARow(world)
  for (const [view, wanted] of [['Vooraanzicht', 4], ['Bovenaanzicht', 3]]) {
    await showView(session, view)
    const shown = await poll(() => shownLabels(session), (labels) => labels.length >= wanted, `the labels in ${view}`)
    await goToStep(session, 'price')
    await session.page.locator('.cabinet-list__row').first().waitFor()
    await redrawn(session)
    await session.shot(`price-from-${view.toLowerCase()}`)
    assert.deepEqual(await shownLabels(session), [], `${view} is still drawn over the price`)
    await goToStep(session, 'cabinets')
    await poll(() => shownLabels(session), (labels) => labels.length === shown.length, `the labels back in ${view}`)
  }
}
