import assert from 'node:assert/strict'
import { poll } from '../harness.mjs'
import {
  addItem,
  expectExit,
  expectTitle,
  openMore,
  redoButton,
  saveTo,
  setRoom,
  selectedName,
  setWidth,
  total,
  undoButton,
  widthsOf
} from '../world.mjs'

const KINDS = [
  ['Onderkast', 'base-cabinet'],
  ['Bovenkast', 'wall-cabinet'],
  ['Kolomkast', 'tall-cabinet'],
  ['Ladekast', 'drawer-cabinet'],
  ['Onderkast met lade', 'drawer-door-cabinet'],
  ['Spoelkast', 'sink-cabinet'],
  ['Oven en kookplaat', 'oven-hob-cabinet'],
  ['Koelkastkolom', 'fridge-column'],
  ['Vaatwasser', 'dishwasher-space']
]

async function stepsUntilDisabled(button) {
  let steps = 0
  while (await button.isEnabled()) {
    await button.click()
    steps += 1
    assert.ok(steps < 60, 'the history does not end')
  }
  return steps
}

async function addEveryKind(session) {
  for (const [label] of KINDS) {
    await addItem(session, label)
    await poll(() => selectedName(session), (name) => name === label, `${label} selected`)
  }
}

async function buildPiece(session) {
  const { page } = session
  await addItem(session, 'Maatwerkstuk')
  await page.getByText('Maatwerk bewerken').waitFor()
  for (const preset of ['Zijkant', 'Zijkant', 'Bodem', 'Bovenblad', 'Achterwand', 'Tussenschot', 'Tussenschot']) {
    await page.getByRole('button', { name: `+ ${preset}`, exact: true }).click()
  }
  await page.getByRole('button', { name: '+ Lade', exact: true }).click()
}

export async function everyKind(world) {
  const session = await world.open()
  const before = await total(session)
  await addEveryKind(session)
  assert.notEqual(await total(session), before)
  await session.shot('every-kind')
  const saved = await saveTo(session, world.file('Alles.mebo'), 'Alles')
  assert.equal(saved.schemaVersion, 5)
  assert.deepEqual(
    saved.scene.cabinets.map((cabinet) => cabinet.design.kind),
    KINDS.map(([, kind]) => kind)
  )
}

export async function customPiece(world) {
  const session = await world.open()
  const { page } = session
  await buildPiece(session)
  await page.locator('.panel-list__role', { hasText: 'Lade 1' }).waitFor()
  assert.equal(await page.locator('.panel-list__role', { hasText: 'Tussenschot' }).count(), 2)
  await page.locator('.panel-list__select', { hasText: 'Tussenschot' }).first().click()
  await session.shot('custom-piece-editor')
  await page.keyboard.press('Escape')
  await page.locator('.catalogue').waitFor()
  await session.shot('custom-piece-scene')
  const { spec } = (await saveTo(session, world.file('Stuk.mebo'), 'Stuk')).scene.cabinets[0].design
  assert.equal(spec.panels.filter((panel) => panel.role === 'divider').length, 2)
  assert.equal(spec.panels.length, 7)
  assert.equal(spec.drawers.length, 1)
}

export async function viewAfterPiece(world) {
  const session = await world.open()
  const { page } = session
  const placeOfNewCabinet = async () => {
    await addItem(session, 'Onderkast')
    await page.waitForTimeout(400)
    const { x, y } = await page.getByRole('button', { name: 'Breedte 600 mm aanpassen' }).boundingBox()
    await undoButton(session).click()
    return [x, y]
  }
  const before = await placeOfNewCabinet()
  const width = async () => (await page.locator('canvas').boundingBox()).width
  const wide = await width()
  await addItem(session, 'Maatwerkstuk')
  await poll(width, (now) => now < wide, 'the editor to take its room')
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /^Klaar/ }).click()
  await page.waitForTimeout(400)
  await undoButton(session).click()
  const after = await placeOfNewCabinet()
  assert.ok(after.every((value, axis) => Math.abs(value - before[axis]) <= 2), `${before} became ${after}`)
}

export async function saveAndReopen(world) {
  let session = await world.open()
  await setRoom(session, 6000, 5000)
  await addItem(session, 'Onderkast')
  await setWidth(session, 850)
  await addEveryKind(session)
  await buildPiece(session)
  await session.page.keyboard.press('Escape')
  const amount = await total(session)
  const saved = await saveTo(session, world.file('Keuken.mebo'), 'Keuken')
  assert.equal(widthsOf(saved)[0], 850)
  await session.closeWindow()
  await expectExit(session)
  assert.equal((await poll(async () => session.gone, Boolean, 'exit')), true)

  session = await world.open()
  await session.answer('open', world.file('Keuken.mebo'))
  await session.menu('CmdOrCtrl+O')
  await expectTitle(session, 'Keuken')
  assert.equal(await total(session), amount)
  await session.shot('reopened')
  const again = await saveTo(session, world.file('Kopie.mebo'), 'Kopie')
  assert.deepEqual(again.scene, saved.scene)
  assert.equal(again.metadata.createdAt, saved.metadata.createdAt)
}

export async function undoToStart(world) {
  const session = await world.open()
  const { page } = session
  const start = await total(session)
  await addItem(session, 'Onderkast')
  await setWidth(session, 900)
  await addEveryKind(session)
  await openMore(session)
  await page.getByRole('button', { name: 'Kwartslag draaien (R)' }).click()
  await buildPiece(session)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Verwijderen', exact: true }).click()
  await expectTitle(session, '● Naamloos')
  const end = await total(session)
  const undone = await stepsUntilDisabled(undoButton(session))
  assert.equal(undone, 22)
  await expectTitle(session, 'Naamloos')
  assert.equal(await total(session), start)
  const base = await saveTo(session, world.file('Begin.mebo'), 'Begin')
  assert.deepEqual(widthsOf(base), [])
  await session.shot('undone-to-start')
  assert.equal(await stepsUntilDisabled(redoButton(session)), undone)
  assert.equal(await total(session), end)
}
