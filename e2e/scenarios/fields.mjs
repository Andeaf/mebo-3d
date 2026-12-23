import assert from 'node:assert/strict'
import { poll } from '../harness.mjs'
import {
  addItem,
  addPanelPiece,
  cabinetPositions,
  expectDialogs,
  expectExit,
  expectTitle,
  field,
  openMore,
  readJson,
  sleep,
  undoButton,
  widthField,
  widthsOf
} from '../world.mjs'

const isDirty = async (session) => (await session.page.title()).startsWith('●')
const activeTag = (session) => session.page.evaluate(() => document.activeElement?.tagName)

async function expectValue(input, wanted) {
  await poll(() => input.inputValue(), (value) => value === wanted, `field value ${wanted}`)
}

async function type(session, input, text, key = 'Enter') {
  await input.fill(text)
  await session.page.keyboard.press(key)
}

export async function typedValueStaysWithItsCabinet(world) {
  const session = await world.openWithCabinet()
  const { page } = session
  const width = widthField(session)
  await addItem(session, 'Onderkast')
  await addItem(session, 'Onderkast')
  const spots = await cabinetPositions(session, 3)
  const click = (index) => page.mouse.click(...spots[index])
  await click(2)
  await width.fill('950')
  await click(0)
  await expectValue(width, '600')
  await click(2)
  await expectValue(width, '950')
  await session.shot('typed-value-third-cabinet')
}

export async function typedValueStaysWithItsPanel(world) {
  const session = await world.open()
  const { page } = session
  await addPanelPiece(session)
  for (const preset of ['+ Zijkant', '+ Tussenschot', '+ Lade']) {
    await page.getByRole('button', { name: preset, exact: true }).click()
  }
  const row = (text) => page.locator('.panel-list__select', { hasText: text }).click()
  const depth = field(session, 'element-z')
  await row('Zijkant links')
  const side = await depth.inputValue()
  await row('Tussenschot')
  await depth.fill('300')
  await row('Zijkant links')
  await expectValue(depth, side)
  await row('Tussenschot')
  await expectValue(depth, '300')
  const left = field(session, 'dim-panel.originX')
  const before = await left.inputValue()
  for (const text of ['', 'abc']) {
    await type(session, left, text)
    await expectValue(left, before)
  }
  await type(session, left, '222', 'Escape')
  await expectValue(left, before)
  await page.getByText('Maatwerk bewerken').waitFor()
  await page.locator('.bar').getByRole('button', { name: 'Klaar (Esc)' }).click()
  await page.getByRole('button', { name: 'Panelen bewerken' }).click()
  await row('Lade 1')
  const front = field(session, 'dim-drawer.frontHeight')
  await front.fill('180')
  await page.locator('.bar').getByRole('button', { name: 'Klaar (Esc)' }).click()
  await page.getByRole('button', { name: 'Panelen bewerken' }).click()
  await row('Lade 1')
  await expectValue(front, '180')
  await page.getByRole('button', { name: '+ Beslag toevoegen' }).click()
  const quantity = page.locator('.hardware-row .field__number')
  await type(session, quantity, '')
  await expectValue(quantity, '1')
  await type(session, quantity, '12')
  await expectValue(quantity, '12')
  await page.keyboard.press('Control+z')
  await expectValue(quantity, '1')
}

export async function flowsTakeTheTypedValue(world) {
  const session = await world.openWithCabinet()
  const width = widthField(session)
  const path = world.file('Getypt.mebo')
  await width.fill('950')
  await session.answer('save', path)
  await session.menu('CmdOrCtrl+S')
  await expectTitle(session, 'Getypt')
  assert.deepEqual(widthsOf(readJson(path)), [950])
  await width.fill('900')
  await session.answer('message', 0)
  await session.menu('CmdOrCtrl+N')
  await expectTitle(session, 'Naamloos')
  assert.deepEqual(widthsOf(readJson(path)), [900])
  await addItem(session, 'Onderkast')
  await width.fill('850')
  await session.answer('message', 2)
  await session.menu('CmdOrCtrl+O')
  await expectDialogs(session, 3)
  await expectTitle(session, '● Naamloos')
  await expectValue(width, '850')
}

export async function closingTakesTheTypedValue(world) {
  let session = await world.openWithCabinet()
  const path = world.file('Dicht.mebo')
  await widthField(session).fill('950')
  await sleep(150)
  await session.answer('message', 0)
  await session.answer('save', path)
  await session.closeWindow()
  await expectExit(session)
  assert.deepEqual(widthsOf(readJson(path)), [950])
  session = await world.open({ file: path })
  await expectTitle(session, 'Dicht')
  const [at] = await cabinetPositions(session)
  await session.page.mouse.click(...at)
  await widthField(session).fill('abc')
  await sleep(150)
  await session.closeWindow()
  await expectExit(session)
}

export async function invalidTextChangesNothing(world) {
  const session = await world.openWithCabinet()
  const { page } = session
  await session.answer('save', world.file('Leeg.mebo'))
  await session.menu('CmdOrCtrl+S')
  await expectTitle(session, 'Leeg')
  await openMore(session)
  for (const id of [
    'dim-params.width',
    'dim-params.height',
    'dim-params.depth',
    'dim-selection.fromLeft',
    'dim-selection.fromRight'
  ]) {
    const input = field(session, id)
    const before = await input.inputValue()
    for (const text of ['', 'abc', '1e3', '12,34,5']) {
      await type(session, input, text)
      await expectValue(input, before)
    }
  }
  await sleep(150)
  assert.equal(await isDirty(session), false)
  await undoButton(session).click()
  assert.ok(await undoButton(session).isDisabled())
}

export async function numbersReadTheSameEverywhere(world) {
  for (const locale of ['nl-NL', 'en-US']) {
    const session = await world.openWithCabinet({ extraArgs: [`--lang=${locale}`] })
    const width = widthField(session)
    for (const [text, value] of [
      ['600,5', '601'],
      ['700', '700'],
      ['600.5', '601'],
      ['1.200', '1200'],
      ['800', '800'],
      ['1.200,0', '1200']
    ]) {
      await type(session, width, text)
      await expectValue(width, value)
    }
    await width.fill('700,5')
    await session.page.keyboard.press('ArrowUp')
    await expectValue(width, '711')
    await session.page.keyboard.press('ArrowUp')
    await expectValue(width, '721')
    await session.page.keyboard.press('Shift+ArrowDown')
    await expectValue(width, '720')
    await session.page.keyboard.press('Escape')
    await expectValue(width, '720')
    await session.kill()
  }
}

export async function enterCommitsEscapeCancels(world) {
  const session = await world.openWithCabinet()
  const { page } = session
  const width = widthField(session)
  await type(session, width, '950')
  await expectValue(width, '950')
  assert.equal(await activeTag(session), 'BODY')
  await page.keyboard.press('Control+z')
  await expectValue(width, '600')
  await page.keyboard.press('Control+y')
  await expectValue(width, '950')
  await type(session, width, '700', 'Escape')
  await expectValue(width, '950')
  assert.equal(await activeTag(session), 'BODY')
}

export async function undoAfterSliderAndDropdown(world) {
  const session = await world.openWithCabinet()
  const { page } = session
  await openMore(session)
  const fromLeft = field(session, 'dim-selection.fromLeft')
  await type(session, fromLeft, '1700')
  await expectValue(fromLeft, '1700')
  const at = await fromLeft.inputValue()
  const material = field(session, 'carcass-material')
  const before = await material.inputValue()
  const values = await material.locator('option').evaluateAll((all) => all.map((option) => option.value))
  await material.focus()
  await material.selectOption(values.find((value) => value !== before))
  await page.keyboard.press('Control+z')
  await expectValue(material, before)
  await page.keyboard.press('ArrowRight')
  await sleep(200)
  await expectValue(fromLeft, at)
  assert.equal(await activeTag(session), 'SELECT')
  await page.evaluate(() => document.activeElement.blur())
  await page.keyboard.press('ArrowRight')
  await expectValue(fromLeft, String(Number(at) + 1))

  await addPanelPiece(session)
  await page.getByRole('button', { name: '+ Tussenschot', exact: true }).click()
  const left = field(session, 'dim-panel.originX')
  const start = Number(await left.inputValue())
  const slider = page.locator('.field__slider[aria-label="Vanaf links"]')
  await slider.focus()
  await page.keyboard.press('ArrowRight')
  const moved = await poll(async () => Number(await left.inputValue()), (value) => value !== start, 'the slider to move')
  assert.equal(String(moved), await slider.inputValue())
  await page.keyboard.press('Control+z')
  await expectValue(left, String(start))
  await page.keyboard.press('Control+y')
  await expectValue(left, String(moved))
}

export async function typedTextKeepsItsOwnUndo(world) {
  const session = await world.openWithCabinet()
  const { page } = session
  const width = widthField(session)
  for (const value of ['900', '1000']) {
    await width.fill(value)
    await width.press('Enter')
    await sleep(1100)
  }
  await page.keyboard.press('Control+z')
  await expectValue(width, '900')
  await width.click()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('70')
  await page.keyboard.press('Control+z')
  await expectValue(width, '900')
  await page.keyboard.press('Control+y')
  await expectValue(width, '70')
  await page.keyboard.press('Control+z')
  await expectValue(width, '900')
  await page.keyboard.press('Control+z')
  await sleep(200)
  await expectValue(width, '900')
  await page.keyboard.press('Escape')
  await expectValue(width, '900')
  await page.keyboard.press('Control+y')
  await expectValue(width, '1000')
}
