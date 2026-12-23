import assert from 'node:assert/strict'
import { poll } from '../harness.mjs'
import { addPanelPiece, expectTitle, field, goToStep, saveTo, total, undoButton } from '../world.mjs'
import {
  amount,
  button,
  choice,
  counted,
  expectTidy,
  expectView,
  group,
  labelIn3D,
  openStarters,
  part,
  selectedNumbers,
  setContentSize,
  sizeTag,
  startWith,
  still
} from '../pieces.mjs'

const BAR = '.piece-bar'
const doorsButton = (session) => session.page.locator('.piece-bar > .button').first()
const pieceOf = (document) => document.scene.cabinets[0].design

async function leafCount(session, wanted) {
  await poll(() => session.page.locator('.front-picture__part').count(), (count) => count === wanted, `${wanted} compartments`)
}

export async function starters(world) {
  const session = await world.open()
  const { page } = session
  await openStarters(session)
  const tiles = page.locator('.starters__tile')
  assert.deepEqual(await tiles.locator('.tile__label').allTextContents(), [
    'Kledingkast',
    'Tv-meubel',
    'Boekenkast',
    'Leeg'
  ])
  const drawings = await tiles.locator('svg').evaluateAll((all) => all.map((svg) => svg.innerHTML))
  assert.equal(new Set(drawings).size, 4)
  assert.equal(await page.locator('.v-empty').count(), 0)
  await expectTidy(session, 'starters')
  await session.shot('starters')
  await button(session, 'Meer').click()
  await button(session, 'Paneel voor paneel bouwen').waitFor()
  await session.shot('starters-more')
  await page.keyboard.press('Escape')
  assert.equal(await button(session, 'Paneel voor paneel bouwen').count(), 0)
  await page.keyboard.press('Escape')
  await page.locator('.catalogue').waitFor()
  await openStarters(session)
  await button(session, 'Terug').click()
  await page.locator('.catalogue').waitFor()
  await expectTitle(session, 'Naamloos')
  for (const [starter, wide] of [['Kledingkast', 1800], ['Tv-meubel', 1800], ['Boekenkast', 900], ['Leeg', 1200]]) {
    await startWith(session, starter)
    assert.equal(await field(session, 'compartment-widthMm').inputValue(), String(wide))
    await expectTidy(session, starter)
    await session.shot(`starter-${starter.toLowerCase()}`)
    await undoButton(session).click()
    await page.locator('.catalogue').waitFor()
  }
}

export async function tvBenchFromEmpty(world) {
  const session = await world.open()
  const { click, type, actions } = counted(session)
  await openStartersCounted(session, click)
  await click(button(session, /^Leeg/, '.starters'))
  await type(field(session, 'compartment-widthMm'), 2400)
  await type(field(session, 'compartment-heightMm'), 400)
  await type(field(session, 'compartment-depthMm'), 400)
  await click(choice(session, 'Plaatsing', 'Aan de wand'))
  await click(choice(session, 'Verdelen in', '3'))
  await click(choice(session, 'Inhoud', 'Lades'))
  await expectTidy(session, 'tv bench')
  await session.shot('tv-bench-front')
  await click(button(session, 'Klaar', BAR))
  assert.ok(actions.length <= 10, `${actions.length} actions:\n${actions.join('\n')}`)
  assert.equal(actions.length, 9)
  await amount(session, 143.14)
  await still(session)
  await session.shot('tv-bench-done')
  const { spec } = pieceOf(await saveTo(session, world.file('Bank.mebo'), 'Bank'))
  assert.deepEqual([spec.widthMm, spec.heightMm, spec.depthMm, spec.mountingHeightMm], [2400, 400, 400, 300])
  assert.deepEqual(spec.root.parts.map((one) => one.content.content), Array(3).fill({ type: 'drawers', count: 1 }))
}

async function openStartersCounted(session, click) {
  assert.equal(await session.page.locator('.catalogue').count(), 0)
  await session.page.locator('.steps__step').nth(1).click()
  await click(button(session, 'Maatwerkstuk', '.catalogue'))
}

export async function wardrobeFromEmpty(world) {
  const session = await world.open()
  const { click, type, actions } = counted(session)
  await openStartersCounted(session, click)
  await click(button(session, /^Leeg/, '.starters'))
  await type(field(session, 'compartment-widthMm'), 1800)
  await type(field(session, 'compartment-heightMm'), 2400)
  await type(field(session, 'compartment-depthMm'), 600)
  await click(choice(session, 'Verdelen in', '3'))
  await click(choice(session, 'Deuren', '1'))
  await click(part(session, 1))
  await click(choice(session, 'Inhoud', 'Planken'))
  await click(part(session, 2))
  await click(choice(session, 'Inhoud', 'Roede'))
  await click(part(session, 3))
  await click(choice(session, 'Inhoud', 'Lades'))
  await expectTidy(session, 'wardrobe')
  await session.shot('wardrobe-front-closed')
  await doorsButton(session).click()
  await session.shot('wardrobe-front-open')
  await click(button(session, 'Klaar', BAR))
  assert.ok(actions.length <= 15, `${actions.length} actions:\n${actions.join('\n')}`)
  assert.equal(actions.length, 14)
  await amount(session, 397.53)
  await still(session)
  await session.shot('wardrobe-done-closed')
  await button(session, 'Deuren openen').click()
  await still(session)
  await session.shot('wardrobe-done-open')
  const { spec } = pieceOf(await saveTo(session, world.file('Kast.mebo'), 'Kast'))
  assert.deepEqual(spec.root.parts.map((one) => one.content.content), [
    { type: 'shelves', count: 4 },
    { type: 'rail' },
    { type: 'drawers', count: 4 }
  ])
}

export async function fromTheirStarters(world) {
  const session = await world.open()
  const bench = counted(session)
  await openStartersCounted(session, bench.click)
  await bench.click(button(session, /^Tv-meubel/, '.starters'))
  await bench.type(field(session, 'compartment-widthMm'), 2400)
  await bench.click(button(session, 'Klaar', BAR))
  assert.equal(bench.actions.length, 4)
  await amount(session, 143.14)
  await undoButton(session).click()
  await undoButton(session).click()
  const wardrobe = counted(session)
  await wardrobe.click(button(session, 'Maatwerkstuk', '.catalogue'))
  await wardrobe.click(button(session, /^Kledingkast/, '.starters'))
  await wardrobe.click(button(session, 'Klaar', BAR))
  assert.equal(wardrobe.actions.length, 3)
  await amount(session, 397.53)
}

export async function sameCompartmentInBothViews(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Kledingkast')
  const ids = await page.locator('.front-picture__part').evaluateAll((all) => all.map((one) => one.dataset.compartment))
  const title = page.locator('#compartment-selected')
  await part(session, 2).click()
  await choice(session, 'Weergave', '3D').click()
  assert.equal(await title.innerText(), 'Vak 2')
  await page.locator(`.part-number--picked[data-compartment="${ids[1]}"]`).waitFor()
  await still(session)
  await session.shot('wardrobe-3d-closed')
  for (const hidden of [false, true]) {
    if (hidden) {
      await button(session, 'Deuren verbergen').click()
      await still(session)
    }
    for (const lower of [0, 220]) {
      for (const [index, id] of ids.entries()) {
        const [x, y] = await labelIn3D(session, id)
        await page.mouse.click(x, y + lower)
        await poll(() => title.innerText(), (text) => text === `Vak ${index + 1}`, `compartment ${index + 1} in 3D`)
      }
    }
  }
  await session.shot('wardrobe-3d-open')
  await choice(session, 'Weergave', '2D').click()
  assert.deepEqual(await selectedNumbers(session), [3])
  assert.equal(await page.locator('[data-role="door"]').count(), 0)
  await button(session, 'Deuren tonen').click()
  assert.equal(await page.locator('[data-role="door"]').count(), 3)
  assert.equal(await page.locator('[data-hinge="hinge-left"]').count(), 10)
  assert.equal(await page.locator('[data-hinge="hinge-right"]').count(), 5)
  await undoButton(session).click()
  await page.locator('.catalogue').waitFor()
  await expectTitle(session, 'Naamloos')
}

export async function compartmentKeyboard(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Kledingkast')
  await part(session, 1).focus()
  await page.keyboard.press('Enter')
  assert.deepEqual(await selectedNumbers(session), [1])
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Enter')
  assert.deepEqual(await selectedNumbers(session), [1, 2])
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  assert.deepEqual(await selectedNumbers(session), [3])
  assert.match(await part(session, 3).getAttribute('aria-label'), /^Vak 3: 4 lades, 576 × 2364 mm$/)
  const before = await total(session)
  for (const key of ['ArrowLeft', 'ArrowUp', 'PageUp', 'Delete', 'r']) {
    await page.keyboard.press(key)
  }
  assert.equal(await total(session), before)
  assert.equal(await page.locator('.front-picture__part').count(), 3)
  await button(session, 'Meer', '.column--parts').click()
  await page.locator('#compartment-name').waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#compartment-name').count(), 0)
  assert.deepEqual(await selectedNumbers(session), [3])
  await field(session, 'compartment-widthMm').fill('2222')
  await page.keyboard.press('Escape')
  assert.equal(await field(session, 'compartment-widthMm').inputValue(), '1800')
  assert.deepEqual(await selectedNumbers(session), [3])
  await page.keyboard.press('Escape')
  assert.deepEqual(await selectedNumbers(session), [])
  await expectTidy(session, 'nothing selected')
  await session.shot('nothing-selected')
  await page.keyboard.press('Escape')
  await page.locator('.catalogue').waitFor()
}

export async function compartmentSizes(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Kledingkast')
  const tags = page.locator('.size-tag__mm')
  const sizes = () => tags.allTextContents()
  assert.deepEqual(await sizes(), ['576', '576', '576', '1800', '2400'])
  await tags.first().click()
  await page.keyboard.type('400')
  await session.shot('size-typing')
  await page.keyboard.press('Escape')
  assert.deepEqual(await sizes(), ['576', '576', '576', '1800', '2400'])
  await tags.first().click()
  await page.keyboard.type('500')
  await page.keyboard.press('Enter')
  await poll(sizes, (now) => now[0] === '500' && now[1] === '614', 'the other two to share the rest')
  await page.locator('.v-msg').waitFor({ state: 'detached' })
  assert.equal(await page.locator('.size-tag__lock').count(), 1)
  await expectTidy(session, 'a fixed size')
  await session.shot('size-fixed')
  await tags.nth(3).click()
  await page.keyboard.type('1700')
  await page.keyboard.press('Enter')
  await poll(sizes, (now) => now.join() === '500,564,564,1700,2400', 'the fixed size to stay')
  await page.locator('.size-tag__lock').click()
  await poll(sizes, (now) => now[0] === '542,7', 'equal parts again')
  await tags.first().click()
  await page.keyboard.press('Enter')
  assert.equal(await page.locator('.size-tag__lock').count(), 0)
  await tags.first().click()
  await page.keyboard.type('5000')
  await page.keyboard.press('Enter')
  assert.match(await page.locator('.v-msg').innerText(), /De breedte moet tussen \d+ en 1\d{3} mm liggen/)
  await session.shot('size-refused')
  assert.deepEqual((await sizes())[0], '542,7')
}

export async function compartmentSteps(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Leeg')
  const states = [await total(session)]
  const step = async (action) => {
    await action()
    await poll(() => total(session), (now) => now !== states.at(-1), `a new price after step ${states.length}`)
    states.push(await total(session))
  }
  await step(() => choice(session, 'Verdelen in', '3').click())
  await leafCount(session, 3)
  await step(() => choice(session, 'Inhoud', 'Planken').click())
  await step(() => button(session, 'Aantal planken: meer').click())
  await step(() => button(session, 'Aantal planken: meer').click())
  await step(() => choice(session, 'Deuren', '1').click())
  await part(session, 3).click()
  await choice(session, 'Richting', 'Boven elkaar').click()
  await step(() => choice(session, 'Verdelen in', '2').click())
  await leafCount(session, 4)
  assert.deepEqual(await selectedNumbers(session), [3, 4])
  await expectTidy(session, 'columns and rows')
  await session.shot('columns-and-rows')
  await part(session, 4).click()
  await step(() => choice(session, 'Inhoud', 'Lades').click())
  await step(() => button(session, 'Aantal lades: minder').click())
  await session.shot('columns-and-rows-filled')
  for (const wanted of states.slice(0, -1).reverse()) {
    await undoButton(session).click()
    await poll(() => total(session), (now) => now === wanted, `undo back to ${wanted}`)
  }
  await leafCount(session, 1)
  assert.deepEqual(await selectedNumbers(session), [1])
}

export async function doorsAcross(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Kledingkast')
  await part(session, 1).click()
  await part(session, 3).click({ modifiers: ['Shift'] })
  assert.equal(await button(session, 'Deuren over 2').isEnabled(), false)
  await part(session, 2).click()
  await part(session, 3).click({ modifiers: ['Shift'] })
  await button(session, 'Deuren over 2').click()
  assert.equal(await page.locator('[data-role="door"]').count(), 3)
  await page.locator('.v-msg').waitFor()
  await session.shot('doors-across-refused')
  await choice(session, 'Deuren', '2').click()
  await poll(() => page.locator('[data-role="door"]').count(), (count) => count === 3, 'one door and a pair')
  await button(session, 'Kies alle 3').click()
  await choice(session, 'Deuren', 'Geen').click()
  await poll(() => page.locator('[data-role="door"]').count(), (count) => count === 0, 'no doors')
}

export async function refusals(world) {
  const session = await world.open()
  const { page } = session
  const notice = page.locator('.v-msg')
  await startWith(session, 'Leeg')
  const door = choice(session, 'Deuren', '1')
  assert.equal(await door.getAttribute('aria-disabled'), 'true')
  await door.click({ force: true })
  assert.match(await notice.innerText(), /hoogstens 600 mm breed/)
  await session.shot('refused-door')
  await choice(session, 'Verdelen in', '3').click()
  await part(session, 1).click()
  await choice(session, 'Inhoud', 'Lades').click()
  await field(session, 'compartment-widthMm').fill('300')
  await page.keyboard.press('Enter')
  await poll(() => notice.innerText(), (text) => /minstens \d+ mm breed/.test(text), 'the smallest width')
  assert.equal(await field(session, 'compartment-widthMm').inputValue(), '1200')
  await expectTidy(session, 'a refusal')
  await session.shot('refused-width')
}

export async function convertPiece(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Kledingkast')
  const before = await total(session)
  await button(session, 'Meer', '.column--parts').click()
  await expectTidy(session, 'more', { scrolls: true })
  await session.shot('editor-more')
  const open = button(session, 'Omzetten in losse panelen…')
  const dialog = page.locator('dialog.dialog')
  await open.click()
  await expectTidy(session, 'question', { scrolls: true })
  await session.shot('convert-question')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  assert.equal(await total(session), before)
  assert.equal(await page.locator('.front-picture__part').count(), 3)
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Omzetten in losse panelen…')
  await open.click()
  await button(session, 'Annuleren', '.dialog').click()
  await dialog.waitFor({ state: 'detached' })
  await open.click()
  await button(session, 'Omzetten', '.dialog').click()
  await page.getByText('Maatwerk bewerken').waitFor()
  await poll(() => total(session), (now) => now === before, 'the same price')
  await still(session)
  await session.shot('converted')
  await undoButton(session).click()
  await leafCount(session, 3)
  assert.equal(await total(session), before)
}

export async function deleteConvertedDoor(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Kledingkast')
  const before = await total(session)
  await button(session, 'Meer', '.column--parts').click()
  await button(session, 'Omzetten in losse panelen…').click()
  await button(session, 'Omzetten', '.dialog').click()
  await page.getByText('Maatwerk bewerken').waitFor()
  const hinges = page.locator('.column--piece .hardware-row', { has: page.locator('option:checked', { hasText: 'Scharnier' }) })
  assert.equal(await hinges.count(), 0)
  await page.locator('.panel-list__select', { hasText: 'Deur' }).first().click()
  assert.equal(await hinges.count(), 1)
  assert.equal(await hinges.locator('.field__number').inputValue(), '5')
  await hinges.scrollIntoViewIfNeeded()
  await still(session)
  await session.shot('converted-door')
  await page.keyboard.press('Delete')
  await poll(() => total(session), (now) => now !== before, 'a lower price')
  await goToStep(session, 'price')
  await button(session, 'Zaaglijst', '.price-stage').click()
  const row = page.locator('.cutlist__table--hardware tr', { hasText: 'Scharnier' }).locator('td').nth(1)
  assert.equal(await row.textContent(), '10')
  await undoButton(session).click()
  await poll(() => row.textContent(), (count) => count === '15', 'the hinges to be back')
  assert.equal(await total(session), before)
}

async function setSize(session, name, mm) {
  await field(session, `compartment-${name}`).fill(String(mm))
  await session.page.keyboard.press('Enter')
  assert.equal(await field(session, `compartment-${name}`).inputValue(), String(mm))
}

export async function higherThanTheRoom(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Kledingkast')
  const warning = page.locator('.notice__text')
  assert.equal(await warning.count(), 0)
  await setSize(session, 'heightMm', 2700)
  await warning.waitFor()
  assert.equal(await warning.textContent(), '#1 Kledingkast komt tot 2700 mm. De ruimte is 2600 mm hoog.')
  await expectTidy(session, 'the warning')
  await session.shot('higher-than-the-room')
  await setSize(session, 'widthMm', 1700)
  assert.equal(await warning.count(), 1)
  await setSize(session, 'heightMm', 2600)
  await warning.waitFor({ state: 'detached' })
}

export async function deletePanelElement(world) {
  const session = await world.open()
  const { page } = session
  await addPanelPiece(session)
  for (const preset of ['Zijkant', 'Zijkant', 'Bodem']) {
    await button(session, `+ ${preset}`).click()
  }
  await button(session, '+ Lade').click()
  const rows = page.locator('.panel-list__row')
  assert.equal(await rows.count(), 4)
  const [id, text] = await page
    .locator('.column--piece .field__number')
    .first()
    .evaluate((input) => [input.id, input.value])
  await field(session, id).focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('Delete')
  assert.equal(await field(session, id).inputValue(), text.slice(1))
  await page.keyboard.press('Escape')
  assert.equal(await rows.count(), 4)
  await page.keyboard.press('Delete')
  await poll(() => rows.count(), (count) => count === 3, 'the drawer to go')
  await page.keyboard.press('Delete')
  assert.equal(await rows.count(), 3)
  await page.locator('.panel-list__select', { hasText: 'Bodem' }).click()
  await page.keyboard.press('Delete')
  await poll(() => rows.count(), (count) => count === 2, 'the bottom to go')
  await undoButton(session).click()
  await poll(() => rows.count(), (count) => count === 3, 'the bottom to be back')
  await undoButton(session).click()
  await poll(() => rows.count(), (count) => count === 4, 'the drawer to be back')
}

export async function editorLanguages(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Kledingkast')
  await part(session, 1).click()
  await part(session, 2).click({ modifiers: ['Shift'] })
  await choice(session, 'Inhoud', 'Lades').click()
  for (const [name, size] of [['small', [1086, 637]], ['1280x720', [1266, 657]]]) {
    await setContentSize(session, size)
    for (const language of ['EN', 'RO', 'NL']) {
      await button(session, language, '.header').click()
      const tag = `editor-${name}-${language.toLowerCase()}`
      await expectTidy(session, tag)
      await session.shot(tag)
      const views = page.locator('.piece-bar .segmented__option')
      await views.nth(1).click()
      await expectTidy(session, `${tag} 3D`)
      await views.nth(0).click()
      const more = page.locator('.part-panel__more > .button')
      await more.click()
      await expectTidy(session, `${tag} more`, { scrolls: true })
      await session.shot(`${tag}-more`)
      await more.click()
    }
  }
  await undoButton(session).click()
  await undoButton(session).click()
  for (const language of ['EN', 'RO', 'NL']) {
    await button(session, language, '.header').click()
    await page.locator('.catalogue .tile').last().click()
    await expectTidy(session, `starters ${language}`)
    await session.shot(`starters-${language.toLowerCase()}`)
    await page.keyboard.press('Escape')
  }
}

export async function grainOfTheFronts(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Tv-meubel')
  await button(session, 'Meer', '.column--parts').click()
  await field(session, 'compartment-front').selectOption('front-oak-18')
  const grains = () =>
    page.locator('[data-role="drawer-front"] [data-grain]').evaluateAll((all) => all.map((one) => one.dataset.grain))
  await poll(grains, (now) => now.join() === 'x,x,x', 'horizontal grain')
  await session.shot('bench-oak-horizontal')
  await group(session, 'Houtnerf van de fronten').getByRole('button', { name: 'Staand' }).click()
  await poll(grains, (now) => now.join() === 'y,y,y', 'vertical grain')
  await session.shot('bench-oak-vertical')
  await page.keyboard.press('Escape')
  await sizeTag(session, 'width').waitFor()
  await choice(session, 'Plaatsing', 'Op de vloer').click()
  await button(session, 'Meer', '.column--parts').click()
  await page.getByLabel('Op een plint').check()
  await page.getByText('Totale hoogte: 500 mm').waitFor()
  await session.shot('bench-on-plinth')
  await choice(session, 'Weergave', '3D').click()
  await still(session)
  await session.shot('bench-on-plinth-3d')
}

export async function keysLeaveThePieceAlone(world) {
  const session = await world.open()
  const { page } = session
  for (const [starter, remembered] of [['Tv-meubel', '2D'], ['Kledingkast', '3D']]) {
    await startWith(session, starter, remembered)
    await part(session, 2).click()
    const before = await saveTo(session, world.file(`${starter}-1.mebo`), `${starter}-1`)
    for (const view of ['2D', '3D']) {
      await choice(session, 'Weergave', view).click()
      await page.evaluate(() => document.activeElement?.blur())
      for (const key of ['ArrowLeft', 'Shift+ArrowUp', 'PageUp', 'PageDown', 'Delete', 'r', 'm', 'Control+d']) {
        await page.keyboard.press(key)
      }
    }
    const after = await saveTo(session, world.file(`${starter}-2.mebo`), `${starter}-2`)
    assert.deepEqual(after.scene, before.scene)
    await still(session)
    await session.shot(`editor-3d-${starter.toLowerCase()}`)
    await undoButton(session).click()
    await page.locator('.catalogue').waitFor()
  }
}

export async function openThePieceAgain(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Tv-meubel')
  await choice(session, 'Weergave', '3D').click()
  await button(session, 'Klaar', BAR).click()
  await still(session)
  await session.shot('tv-bench-scene')
  await button(session, 'Vakken bewerken').click()
  await expectView(session, '3D')
  await choice(session, 'Weergave', '2D').click()
  await leafCount(session, 3)
  assert.deepEqual(await selectedNumbers(session), [])
  await part(session, 2).click()
  await choice(session, 'Inhoud', 'Leeg').click()
  await button(session, 'Klaar', BAR).click()
  await still(session)
  const label = await page.locator('.v-label').first().boundingBox()
  await page.mouse.dblclick(label.x + label.width / 2, label.y - 30)
  await leafCount(session, 3)
  await undoButton(session).click()
  await part(session, 2).click()
  assert.equal(await choice(session, 'Inhoud', 'Lades').getAttribute('aria-pressed'), 'true')
  await undoButton(session).click()
  await page.locator('.catalogue').waitFor()
}
