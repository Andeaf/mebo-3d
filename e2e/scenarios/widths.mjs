import assert from 'node:assert/strict'
import { poll } from '../harness.mjs'
import { button, setContentSize, startWith } from '../pieces.mjs'
import { addPanelPiece, addItem, field, saveTo, setRoom, setWidth, sleep, undoButton } from '../world.mjs'

const spansOf = ({ scene }) =>
  scene.cabinets.map(({ design, positionX }) => {
    const width = design.params?.widthMm ?? design.spec.widthMm
    return [positionX - width / 2, positionX + width / 2].map((mm) => mm + scene.room.widthMm / 2)
  })

const envelopeWidth = (session) => field(session, 'dim-params.width')
const wallNotice = (session) => session.page.locator('.v-msg--wall')

async function typeWidth(session, value) {
  await envelopeWidth(session).fill(String(value))
  await envelopeWidth(session).press('Enter')
}

async function wardrobeAt900(world) {
  const session = await world.open()
  await setRoom(session, 4000, 3000)
  await startWith(session, 'Kledingkast')
  await field(session, 'compartment-widthMm').fill('1200')
  await field(session, 'compartment-widthMm').press('Enter')
  await button(session, 'Klaar', '.piece-bar').click()
  await session.page.locator('.bar .button--disclosure').click()
  await field(session, 'dim-selection.fromLeft').fill('900')
  await field(session, 'dim-selection.fromLeft').press('Enter')
  await addPanelPiece(session)
  await poll(() => envelopeWidth(session).count(), (count) => count === 1, 'the piece editor')
  await typeWidth(session, 1200)
  return session
}

export async function widthThereAndBack(world) {
  const session = await wardrobeAt900(world)
  const { page } = session
  const spans = async (name) => spansOf(await saveTo(session, world.file(`${name}.mebo`), name))
  assert.deepEqual(await spans('begin'), [[900, 2100], [2100, 3300]])

  const slider = page.locator('.column input[type="range"]').first()
  const slide = async (values) => {
    for (const value of values) {
      await slider.fill(String(value))
      await sleep(40)
    }
  }
  await slide([1400, 1800, 2200, 2560])
  assert.deepEqual(await spans('wide'), [[240, 1440], [1440, 4000]])
  await session.shot('width-2560')
  await slide([2200, 1800, 1400, 1200])
  assert.deepEqual(await spans('back'), [[900, 2100], [2100, 3300]])
  await session.shot('width-back-to-1200')
  await slide([900, 600])
  assert.deepEqual(await spans('narrow'), [[900, 2100], [2100, 2700]])

  await sleep(1100)
  await typeWidth(session, 2560)
  await sleep(1100)
  await typeWidth(session, 1200)
  assert.deepEqual(await spans('typed'), [[900, 2100], [2100, 3300]])
  await undoButton(session).click()
  assert.deepEqual(await spans('undone'), [[240, 1440], [1440, 4000]])
}

export async function widthOnAnotherWall(world) {
  const session = await world.open()
  const { page } = session
  await setContentSize(session, [1266, 657])
  await setRoom(session, 3000, 5000)
  await addItem(session, 'Onderkast')
  await setWidth(session, 1200)
  await addPanelPiece(session)
  await typeWidth(session, 1200)
  await typeWidth(session, 2200)
  assert.equal(await envelopeWidth(session).inputValue(), '1200')
  await wallNotice(session).waitFor()
  assert.match(await wallNotice(session).innerText(), /Past niet: er is 400 mm te weinig ruimte\. Tegen de rechterwand is wel plek voor 2200 mm\./)
  for (const language of ['EN', 'RO', 'NL']) {
    await page.getByRole('button', { name: language, exact: true }).click()
    await sleep(150)
    await session.shot(`other-wall-${language.toLowerCase()}`)
  }
  await sleep(8000)
  await button(session, 'Klaar (Esc)', '.bar').click()
  assert.equal(await wallNotice(session).count(), 1)
  await wallNotice(session).getByRole('button', { name: /2200/ }).click()
  assert.equal(await wallNotice(session).count(), 0)
  await session.shot('other-wall-used')
  const { scene } = await saveTo(session, world.file('Wand.mebo'), 'Wand')
  assert.deepEqual([scene.cabinets[1].design.spec.widthMm, scene.cabinets[1].rotationDeg], [2200, 270])
  assert.equal(scene.cabinets[0].rotationDeg, 0)
  await undoButton(session).click()
  const undone = await saveTo(session, world.file('Terug.mebo'), 'Terug')
  assert.deepEqual([undone.scene.cabinets[1].design.spec.widthMm, undone.scene.cabinets[1].rotationDeg], [1200, 0])
}
