import assert from 'node:assert/strict'
import { poll } from '../harness.mjs'
import {
  addItem,
  field,
  goToStep,
  saveTo,
  selectFromPriceList,
  setRoom,
  setWidth,
  total,
  undoButton,
  widthField,
  openPriceTab,
  widthsOf
} from '../world.mjs'

const notice = (session) => session.page.locator('.v-msg')
const placesOf = (document) => document.scene.cabinets.map(({ positionX, positionZ }) => [positionX, positionZ])

async function expectNotice(session, text) {
  await poll(
    async () => ((await notice(session).count()) === 0 ? '' : notice(session).innerText()),
    (shown) => shown.includes(text),
    `the notice "${text}"`
  )
}

async function addAll(session, names) {
  for (const name of names) {
    await addItem(session, name)
  }
}

const rowOf = (count) => Array.from({ length: count }, () => 'Onderkast')

export async function kitchenOf8(world) {
  const session = await world.open()
  const { page } = session
  await page.evaluate(() => {
    window.__presses = 0
    window.__pressed = []
    window.addEventListener(
      'pointerdown',
      (event) => {
        window.__presses += 1
        window.__pressed.push(event.target.closest('button')?.innerText.replace(/\s+/g, ' ') ?? event.target.id)
      },
      true
    )
  })
  await field(session, 'dim-room.width').click()
  await page.keyboard.type('4200')
  await page.keyboard.press('Tab')
  await page.keyboard.type('3200')
  await page.keyboard.press('Enter')
  await goToStep(session, 'cabinets')
  await addAll(session, ['Koelkastkolom', 'Onderkast', 'Spoelkast', 'Oven en kookplaat', 'Ladekast'])
  await page.getByRole('button', { name: 'Vooraanzicht', exact: true }).click()
  await page.getByRole('button', { name: 'Breedte 800 mm aanpassen' }).click()
  await poll(
    () => page.evaluate(() => document.activeElement?.id),
    (id) => id === 'dim-params.width',
    'the cursor in the width field'
  )
  await page.keyboard.type('900')
  await page.keyboard.press('Enter')
  await addAll(session, ['Bovenkast', 'Bovenkast', 'Bovenkast'])
  await session.shot('kitchen-front-view')
  await goToStep(session, 'finishes')
  await page.getByRole('button', { name: 'Saliegroen' }).click()
  await page.getByRole('button', { name: 'Eiken massief' }).click()
  await session.shot('kitchen-finishes')
  await openPriceTab(session, 'Prijsopbouw')
  await session.shot('kitchen-price')
  const presses = await page.evaluate(() => window.__presses)
  const pressed = await page.evaluate(() => window.__pressed)
  console.log(`     kitchen of 8: ${presses} presses: ${pressed.join(' | ')}`)
  assert.ok(presses <= 20, `${presses} presses`)
  assert.equal(await page.locator('.quote__total-amount').innerText(), await total(session))

  const { scene } = await saveTo(session, world.file('Acht.mebo'), 'Acht')
  assert.deepEqual([scene.room.widthMm, scene.room.lengthMm], [4200, 3200])
  assert.deepEqual(
    scene.cabinets.map(({ design }) => [design.kind, design.params.widthMm]),
    [
      ['fridge-column', 600],
      ['base-cabinet', 600],
      ['sink-cabinet', 900],
      ['oven-hob-cabinet', 600],
      ['drawer-cabinet', 600],
      ['wall-cabinet', 600],
      ['wall-cabinet', 900],
      ['wall-cabinet', 600]
    ]
  )
  assert.equal(scene.frontMaterialId, 'front-sage-18')
  assert.equal(scene.worktop.materialId, 'worktop-oak-40')
}

export async function widenInFullRow(world) {
  const session = await world.open()
  await addAll(session, ['Onderkast', 'Onderkast', 'Spoelkast', 'Onderkast', 'Onderkast'])
  await selectFromPriceList(session, 3)
  await setWidth(session, 900)
  const pushed = await saveTo(session, world.file('Duwen.mebo'), 'Duwen')
  assert.deepEqual(widthsOf(pushed), [600, 600, 900, 600, 600])
  assert.deepEqual(placesOf(pushed).map(([x]) => x), [-1700, -1100, -350, 400, 1000])
  await undoButton(session).click()

  await selectFromPriceList(session, 5)
  await setWidth(session, 740)
  await selectFromPriceList(session, 4)
  await setWidth(session, 1200)
  const full = await saveTo(session, world.file('Vol.mebo'), 'Vol')
  assert.deepEqual(widthsOf(full), [600, 600, 800, 1200, 740])
  await selectFromPriceList(session, 3)
  await setWidth(session, 900)
  await expectNotice(session, 'Past niet: er is 40 mm te weinig ruimte.')
  await session.shot('widen-refused')
  assert.equal(await widthField(session).inputValue(), '800')
  assert.deepEqual((await saveTo(session, world.file('Zelfde.mebo'), 'Zelfde')).scene, full.scene)
}

export async function rowOffer(world) {
  const session = await world.open()
  const { page } = session
  const accept = page.getByRole('button', { name: 'Maak 400 mm' })
  await addAll(session, rowOf(7))
  await expectNotice(session, 'Geplaatst tegen de linkerwand. Langs de achterwand is nog 400 mm over. Zal ik hem 400 mm breed maken?')
  await session.shot('row-offer')
  await accept.click()
  const accepted = await saveTo(session, world.file('Vierhonderd.mebo'), 'Vierhonderd')
  assert.equal(widthsOf(accepted)[6], 400)
  assert.deepEqual(placesOf(accepted)[6], [1800, -1220])
  await undoButton(session).click()
  const undone = await saveTo(session, world.file('Terug.mebo'), 'Terug')
  assert.equal(widthsOf(undone)[6], 600)
  assert.deepEqual(placesOf(undone)[6], [-1720, 260])

  await undoButton(session).click()
  await selectFromPriceList(session, 6)
  await addItem(session, 'Oven en kookplaat')
  await poll(() => page.locator('.bar__name strong').innerText(), (name) => name === 'Oven en kookplaat', 'the oven')
  await expectNotice(session, 'Geplaatst tegen de linkerwand: op de bedoelde plek was geen ruimte.')
  assert.equal(await page.getByRole('button', { name: /^Maak/ }).count(), 0)

  await session.answer('message', 1)
  await session.menu('CmdOrCtrl+N')
  await page.locator('.steps__step[aria-current="step"]', { hasText: 'Ruimte' }).waitFor()
  await setRoom(session, 4000, 2000)
  await addAll(session, rowOf(7))
  await expectNotice(session, 'Geen plek voor 600 mm. Langs de achterwand is nog 400 mm over. Zal ik hem 400 mm breed maken?')
  await accept.click()
  assert.deepEqual(widthsOf(await saveTo(session, world.file('Kort.mebo'), 'Kort')), [600, 600, 600, 600, 600, 600, 400])
  await undoButton(session).click()
  assert.equal(widthsOf(await saveTo(session, world.file('Zes.mebo'), 'Zes')).length, 6)
}

export async function narrowRoom(world) {
  const session = await world.open()
  await setRoom(session, 2000, 3000)
  await addAll(session, rowOf(5))
  await addItem(session, 'Oven en kookplaat')
  await expectNotice(session, 'Er is niet genoeg ruimte vóór de kasten.')
  assert.doesNotMatch(await notice(session).innerText(), /\d/)
  await session.shot('narrow-room')
  assert.equal(widthsOf(await saveTo(session, world.file('Smal.mebo'), 'Smal')).length, 5)
}

export async function wallAboveBase(world) {
  const session = await world.open()
  await addAll(session, ['Koelkastkolom', 'Onderkast', 'Spoelkast', 'Oven en kookplaat', 'Ladekast'])
  await addAll(session, ['Bovenkast', 'Bovenkast', 'Bovenkast'])
  const saved = await saveTo(session, world.file('Boven.mebo'), 'Boven')
  assert.deepEqual(widthsOf(saved).slice(5), [600, 800, 600])
  assert.deepEqual(placesOf(saved).slice(5), [
    [-1100, -1340],
    [-400, -1340],
    [300, -1340]
  ])
  await session.shot('wall-above-base')
}

export async function lKitchen(world) {
  const session = await world.open()
  const { page } = session
  await addAll(session, ['Onderkast', 'Onderkast', 'Spoelkast', 'Onderkast', 'Onderkast'])
  await setWidth(session, 790)
  await addItem(session, 'Spoelkast')
  const saved = await saveTo(session, world.file('Hoek.mebo'), 'Hoek')
  assert.deepEqual(placesOf(saved)[4], [995, -1220])
  assert.deepEqual(placesOf(saved)[5], [1720, -490])
  await session.shot('l-kitchen')
  await openPriceTab(session, 'Prijsopbouw')
  await page.getByText('4000 × 590 mm').waitFor()
  await page.getByText('820 × 590 mm').waitFor()
}

export async function widthLabelTwice(world) {
  const session = await world.openWithCabinet()
  const { page } = session
  await page.getByRole('button', { name: 'Vooraanzicht', exact: true }).click()
  for (const attempt of [1, 2]) {
    await page.getByRole('button', { name: 'Breedte 600 mm aanpassen' }).click()
    await poll(
      () =>
        page.evaluate(() => {
          const input = document.activeElement
          return [input?.id, input?.selectionStart, input?.selectionEnd]
        }),
      ([id, from, to]) => id === 'dim-params.width' && from === 0 && to === 3,
      `the width selected after click ${attempt}`
    )
    await page.keyboard.press('Escape')
  }
}
