import assert from 'node:assert/strict'
import { poll } from '../harness.mjs'
import { button, choice, expectTidy, setContentSize, sizeTag, startWith } from '../pieces.mjs'
import {
  addItem,
  addPanelPiece,
  field,
  goToStep,
  openMore,
  setPlinth,
  setRoom,
  sleep,
  undoButton,
  widthField
} from '../world.mjs'

const SMALL = [1266, 657]
const LANGUAGES = ['EN', 'RO', 'NL']

const wrapOf = (input) => input.locator('xpath=..')
const arrow = (input, direction) => wrapOf(input).locator('.field__arrow').nth(direction === 'up' ? 0 : 1)
const valueOf = async (input) => Number(await input.inputValue())
const undo = (session) => undoButton(session).click()

async function expectValue(input, wanted) {
  await poll(() => input.inputValue(), (value) => value === String(wanted), `field value ${wanted}`)
}

async function press(session, input, direction, ms) {
  const target = arrow(input, direction)
  await target.scrollIntoViewIfNeeded()
  const box = await target.boundingBox()
  await session.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await session.page.mouse.down()
  await sleep(ms)
  await session.page.mouse.up()
}

async function stepsByTen(input, step = 10) {
  const from = await valueOf(input)
  await arrow(input, 'up').click()
  await expectValue(input, from + step)
  await arrow(input, 'down').click({ modifiers: ['Shift'] })
  await expectValue(input, from + step - 1)
  await arrow(input, 'down').click()
  await expectValue(input, from - 1)
  await arrow(input, 'up').click({ modifiers: ['Shift'] })
  await expectValue(input, from)
}

export async function arrowsInEveryStep(world) {
  const session = await world.open()
  await stepsByTen(field(session, 'dim-room.width'))
  await stepsByTen(field(session, 'dim-room.wallHeight'))
  await setPlinth(session, 100)
  const plinth = field(session, 'dim-finishes.plinthHeight')
  await stepsByTen(plinth)
  await addItem(session, 'Onderkast')
  const width = widthField(session)
  assert.equal(await wrapOf(width).locator('.field__arrow').count(), 0)
  await openMore(session)
  await field(session, 'dim-selection.fromLeft').fill('1000')
  await field(session, 'dim-selection.fromLeft').press('Enter')
  for (const id of ['dim-params.depth', 'dim-params.height', 'dim-selection.fromLeft', 'dim-selection.fromRight']) {
    await stepsByTen(field(session, id))
  }
  const depth = field(session, 'dim-params.depth')
  await depth.fill('695')
  await arrow(depth, 'up').click()
  await expectValue(depth, 700)
  assert.equal(await arrow(depth, 'up').getAttribute('aria-disabled'), 'true')
  await arrow(depth, 'up').click({ force: true })
  await expectValue(depth, 700)
  await undo(session)
  await expectValue(depth, 560)
  await width.fill('900')
  await arrow(depth, 'up').click()
  await expectValue(width, 900)
  await expectValue(depth, 570)
  await undo(session)
  await expectValue(depth, 560)
  await expectValue(width, 900)
  assert.equal(await arrow(depth, 'up').getAttribute('aria-label'), 'Diepte: meer')
  assert.equal(await arrow(depth, 'up').getAttribute('tabindex'), '-1')
}

export async function arrowsHeld(world) {
  const session = await world.openWithCabinet()
  const { page } = session
  await openMore(session)
  const depth = field(session, 'dim-params.depth')
  await depth.fill('400')
  await depth.press('Enter')
  await press(session, depth, 'up', 1400)
  const held = await valueOf(depth)
  assert.ok(held >= 450 && held <= 560, `held to ${held}`)
  await sleep(300)
  await expectValue(depth, held)
  await undo(session)
  await expectValue(depth, 400)

  await arrow(depth, 'up').click()
  await arrow(depth, 'up').click()
  await expectValue(depth, 420)
  await undo(session)
  await expectValue(depth, 410)
  await undo(session)
  await expectValue(depth, 400)

  await depth.focus()
  await page.keyboard.press('ArrowUp')
  await expectValue(depth, 410)
  await page.keyboard.press('Shift+ArrowDown')
  await expectValue(depth, 409)
  await page.keyboard.press('Escape')
  await expectValue(depth, 409)
  await undo(session)
  await undo(session)
  await expectValue(depth, 400)
  await depth.focus()
  await page.keyboard.down('ArrowUp')
  await sleep(1300)
  await page.keyboard.up('ArrowUp')
  assert.ok((await valueOf(depth)) >= 450)
  await page.keyboard.press('Control+z')
  await expectValue(depth, 400)

  await depth.fill('650')
  await press(session, depth, 'up', 1300)
  await expectValue(depth, 700)
  await undo(session)
  await expectValue(depth, 400)

  const target = await arrow(depth, 'up').boundingBox()
  await page.mouse.move(target.x + 5, target.y + 5)
  await page.mouse.down()
  await sleep(800)
  await page.keyboard.press('Control+z')
  await expectValue(depth, 400)
  await sleep(300)
  await expectValue(depth, 400)
  await page.mouse.up()
  assert.equal(await page.locator('.more-options').count(), 1)

  await page.mouse.down()
  await sleep(700)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  const stopped = await valueOf(depth)
  assert.ok(stopped > 400)
  await sleep(300)
  await expectValue(depth, stopped)
  await undoButton(session).evaluate((one) => one.click())
  await expectValue(depth, 400)
  await page.mouse.up()

  await depth.focus()
  await page.evaluate(() => {
    window.repeats = 0
    window.addEventListener('keydown', (event) => (window.repeats += event.repeat ? 1 : 0), true)
  })
  for (let count = 0; count < 3; count += 1) {
    await page.keyboard.down('ArrowUp')
  }
  await page.keyboard.up('ArrowUp')
  assert.equal(await page.evaluate(() => window.repeats), 2)
  await expectValue(depth, 410)
  await undo(session)
  await expectValue(depth, 400)
}

export async function arrowsStopAtARefusal(world) {
  const session = await world.open()
  const { page } = session
  await setRoom(session, 2000, 3000)
  await addItem(session, 'Onderkast')
  await addPanelPiece(session)
  const width = field(session, 'dim-params.width')
  await width.fill('1200')
  await width.press('Enter')
  await page.evaluate(() => {
    window.refusals = 0
    new MutationObserver((all) => {
      window.refusals += all.flatMap((one) => [...one.addedNodes]).filter((node) => node.classList?.contains('v-msg')).length
    }).observe(document.querySelector('.notices'), { childList: true, subtree: true })
  })
  await press(session, width, 'up', 2600)
  await expectValue(width, 1400)
  await page.locator('.v-msg').waitFor()
  assert.equal(await page.evaluate(() => window.refusals), 1)
  await session.shot('arrows-refused')
  await undo(session)
  await expectValue(width, 1200)
}

export async function arrowsInPieces(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Kledingkast')
  await stepsByTen(field(session, 'compartment-widthMm'))
  await stepsByTen(field(session, 'compartment-depthMm'))
  const tag = page.locator('.size-tag').first()
  await tag.locator('.size-tag__mm').click()
  const typing = tag.locator('.field__number')
  await expectValue(typing, 576)
  await arrow(typing, 'up').click()
  await expectValue(typing, 586)
  await press(session, typing, 'up', 1200)
  assert.ok((await valueOf(typing)) > 606)
  await undo(session)
  await poll(() => tag.innerText(), (text) => text.trim() === '586', 'the hold in the drawing to be undone')
  await button(session, 'Klaar', '.piece-bar').click()

  await addPanelPiece(session)
  await stepsByTen(field(session, 'dim-params.height'))
  await page.getByRole('button', { name: '+ Tussenschot', exact: true }).click()
  await field(session, 'element-y').fill('500')
  await field(session, 'element-y').press('Enter')
  await stepsByTen(field(session, 'element-y'))
  await stepsByTen(field(session, 'dim-panel.originX'))
  await page.getByRole('button', { name: '+ Beslag toevoegen' }).click()
  const quantity = page.locator('.hardware-row .field__number')
  assert.equal(await arrow(quantity, 'down').getAttribute('aria-disabled'), 'true')
  await arrow(quantity, 'up').click()
  await expectValue(quantity, 2)
  await arrow(quantity, 'up').click({ modifiers: ['Shift'] })
  await expectValue(quantity, 3)
  await quantity.focus()
  await page.keyboard.press('ArrowDown')
  await expectValue(quantity, 2)
  await undo(session)
  await expectValue(quantity, 3)
}

async function expectRoomForFourDigits(session, what) {
  const inputs = session.page.locator('.field__number')
  const count = await inputs.count()
  assert.ok(count > 0, what)
  for (let index = 0; index < count; index += 1) {
    const input = inputs.nth(index)
    await input.fill('9999')
    const [needed, there] = await input.evaluate((one) => [one.scrollWidth, one.clientWidth])
    assert.ok(needed <= there, `${what}: field ${index + 1} needs ${needed} of ${there}`)
    await input.press('Escape')
  }
  const small = await session.page.locator('.field__arrow').evaluateAll((all) =>
    all.map((one) => one.getBoundingClientRect()).filter(({ width, height }) => width < 24 || height < 20).length
  )
  assert.equal(small, 0, `${what}: arrows that are too small`)
}

async function inEveryLanguage(session, what, options) {
  for (const language of LANGUAGES) {
    await session.page.getByRole('button', { name: language, exact: true }).click()
    const tag = `arrows-${what}-${language.toLowerCase()}`
    await expectRoomForFourDigits(session, tag)
    await expectTidy(session, tag, options)
    await session.shot(tag)
  }
}

export async function arrowsFit(world) {
  const session = await world.open()
  const { page } = session
  await setContentSize(session, SMALL)
  await inEveryLanguage(session, 'room')
  await addItem(session, 'Bovenkast')
  await openMore(session)
  await inEveryLanguage(session, 'more', { scrolls: true })
  await goToStep(session, 'finishes')
  await page.locator('.column .button--disclosure').click()
  await inEveryLanguage(session, 'finishes', { scrolls: true })
}

export async function arrowsFitInPieces(world) {
  const session = await world.open()
  const { page } = session
  await setContentSize(session, SMALL)
  await startWith(session, 'Kledingkast')
  await inEveryLanguage(session, 'sizes')
  await choice(session, 'Plaatsing', 'Aan de wand').click()
  await button(session, 'Meer', '.column--parts').click()
  await inEveryLanguage(session, 'piece', { scrolls: true })
  for (const id of ['height', 'width', await page.locator('.size-tag').first().getAttribute('data-size')]) {
    await sizeTag(session, id).locator('.size-tag__mm').click()
    const input = sizeTag(session, id).locator('.field__number')
    await input.fill('9999')
    const [needed, there] = await input.evaluate((one) => [one.scrollWidth, one.clientWidth])
    assert.ok(needed <= there, `${id} needs ${needed} of ${there}`)
    await session.shot(`arrows-drawing-${id.replace(/\W/g, '-')}`)
    await input.press('Escape')
  }
  await button(session, 'Klaar', '.piece-bar').click()
  await addPanelPiece(session)
  await inEveryLanguage(session, 'envelope', { scrolls: true })
  await page.getByRole('button', { name: '+ Tussenschot', exact: true }).click()
  await page.getByRole('button', { name: '+ Beslag toevoegen' }).click()
  await inEveryLanguage(session, 'panel', { scrolls: true })
  await page.locator('.hardware-row').scrollIntoViewIfNeeded()
  await session.shot('arrows-hardware-nl')
  await page.getByRole('button', { name: 'RO', exact: true }).click()
  await page.locator('.hardware-row').scrollIntoViewIfNeeded()
  await session.shot('arrows-hardware-ro')
}
