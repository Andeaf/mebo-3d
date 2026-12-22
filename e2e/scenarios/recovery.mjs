import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { poll, root } from '../harness.mjs'
import {
  addItem,
  cabinetPositions,
  expectDialogs,
  expectExit,
  expectTitle,
  field,
  openMore,
  pressPoint,
  readJson,
  setWidth,
  sleep,
  undoButton,
  widthField,
  widthsOf
} from '../world.mjs'

async function savedProject(world, name, width) {
  const path = world.file(`${name}.mebo`)
  const session = await world.openWithCabinet({ answers: { save: [path] } })
  await setWidth(session, width)
  await session.menu('CmdOrCtrl+S')
  await expectTitle(session, name)
  await session.closeWindow()
  await expectExit(session)
  assert.ok(!existsSync(world.recovery), 'nothing left after save and close')
  return path
}

async function crash(world, width, options) {
  const session = await world.open(options)
  if (options?.file === undefined) {
    await addItem(session, 'Onderkast')
  }
  if (options?.file !== undefined) {
    await cabinetPositions(session)
  }
  await setWidth(session, width)
  await world.recoveryWidth(width)
  await session.kill()
}

export async function killAndContinue(world) {
  await crash(world, 950)
  const kept = readFileSync(world.recovery)
  let session = await world.open({ answers: { message: ['hold'] } })
  const [question] = await expectDialogs(session, 1)
  assert.deepEqual(question.options.buttons, ['Verdergaan', 'Weggooien'])
  await sleep(1500)
  assert.deepEqual(readFileSync(world.recovery), kept, 'untouched while the question is open')
  await session.release(0)
  await expectTitle(session, '● Naamloos')
  await session.shot('recovered')
  await session.answer('save', world.file('Terug.mebo'))
  await session.menu('CmdOrCtrl+S')
  await expectTitle(session, 'Terug')
  assert.deepEqual(widthsOf(readJson(world.file('Terug.mebo'))), [950])
  await world.recoveryExists(false, 'after saving')
}

export async function killAndDiscard(world) {
  await crash(world, 950)
  const session = await world.open({ answers: { message: [1] } })
  await expectDialogs(session, 1)
  await world.recoveryExists(false, 'after discarding')
  await expectTitle(session, 'Naamloos')
  assert.equal(await widthField(session).count(), 0)
  assert.ok(await undoButton(session).isDisabled())
}

export async function recoveredProjectKeepsItsFile(world) {
  const path = await savedProject(world, 'Keuken', 700)
  const before = readFileSync(path)
  await crash(world, 950, { file: path })
  assert.deepEqual(readFileSync(path), before, 'the .mebo is untouched')
  const session = await world.open({ answers: { message: [0] } })
  await expectTitle(session, '● Keuken')
  assert.deepEqual(readFileSync(path), before)
  await session.menu('CmdOrCtrl+S')
  await expectTitle(session, 'Keuken')
  assert.deepEqual(widthsOf(readJson(path)), [950])
  assert.ok((await session.calls()).every((call) => call.kind !== 'save'))
}

export async function doubleClickWithRecovery(world) {
  const other = await savedProject(world, 'Ander', 700)
  await crash(world, 950)
  let session = await world.open({ file: other, answers: { message: [0, 2] } })
  const calls = await expectDialogs(session, 2)
  assert.equal(calls[1].options.buttons.length, 3)
  await expectTitle(session, '● Naamloos')
  await world.recoveryWidth(950)
  await session.kill()
  session = await world.open({ file: other, answers: { message: [1] } })
  await expectTitle(session, 'Ander')
  await world.recoveryExists(false, 'after discarding')
  assert.equal((await session.calls()).length, 1)
}

export async function damagedRecovery(world) {
  writeFileSync(world.recovery, '{ "recoveryVersion": 1, "sav')
  const session = await world.open()
  await session.page.locator('.notice__text').waitFor()
  await expectTitle(session, 'Naamloos')
  assert.equal((await session.calls()).length, 0)
  assert.equal(readFileSync(world.damaged, 'utf-8'), '{ "recoveryVersion": 1, "sav')
  await session.shot('recovery-damaged')
}

export async function recoveryRemovedWhenClean(world) {
  const session = await world.openWithCabinet()
  await setWidth(session, 950)
  await world.recoveryWidth(950)
  await undoButton(session).click()
  await undoButton(session).click()
  await expectTitle(session, 'Naamloos')
  await world.recoveryExists(false, 'after undoing to the saved state')
  await addItem(session, 'Onderkast')
  await setWidth(session, 900)
  await world.recoveryWidth(900)
  await session.answer('message', 1)
  await session.closeWindow()
  await expectExit(session)
  assert.ok(!existsSync(world.recovery), 'closed without saving')
}

const AUTOSAVE_DELAY_MS = Number(
  /AUTOSAVE_DELAY_MS = (\d+)/.exec(readFileSync(join(root, 'src/state/recoveryAutosave.ts'), 'utf-8'))[1]
)

const recoveryAfterAutosaveIsDue = (session) =>
  session.page.evaluate(async (dueMs) => {
    await new Promise((done) => setTimeout(done, dueMs))
    return (await window.api.readRecovery()).text
  }, AUTOSAVE_DELAY_MS + 1)

export async function noRecoveryDuringDrag(world) {
  const session = await world.openWithCabinet()
  const { page } = session
  await setWidth(session, 650)
  await world.recoveryWidth(650)
  const before = readFileSync(world.recovery)
  const fromLeft = field(session, 'dim-selection.fromLeft')
  await openMore(session)
  const from = await fromLeft.inputValue()
  await page.keyboard.press('Escape')
  const at = await pressPoint(session, 'cab-1')
  await page.mouse.down()
  await page.mouse.move(at[0] + 120, at[1] + 60, { steps: 10 })
  assert.equal(await recoveryAfterAutosaveIsDue(session), String(before))
  await openMore(session)
  await field(session, 'dim-params.height').waitFor()
  assert.notEqual((await fromLeft.count()) === 0 ? null : await fromLeft.inputValue(), from)
  assert.deepEqual(readFileSync(world.recovery), before)
  await page.mouse.up()
  const [started] = JSON.parse(before).project.scene.cabinets
  await poll(
    async () => readJson(world.recovery).project.scene.cabinets[0],
    (landed) => landed.positionX !== started.positionX || landed.positionZ !== started.positionZ,
    'the landing place in the recovery file'
  )
  const recovered = readJson(world.recovery).project.scene
  const path = world.file('Geland.mebo')
  await session.answer('save', path)
  await session.menu('CmdOrCtrl+S')
  await expectTitle(session, 'Geland')
  assert.deepEqual(readJson(path).scene, recovered)
}

const delayWrites = (session, ms) =>
  session.app.evaluate((_, delay) => {
    globalThis.__mebo.writeDelayMs = delay
  }, ms)

export async function editDuringSlowSave(world) {
  const path = world.file('Traag.mebo')
  const session = await world.openWithCabinet({ answers: { save: [path] } })
  await setWidth(session, 700)
  await session.menu('CmdOrCtrl+S')
  await expectTitle(session, 'Traag')
  await setWidth(session, 800)
  await delayWrites(session, 1500)
  await session.menu('CmdOrCtrl+S')
  await poll(async () => widthsOf(readJson(path))[0], (width) => width === 800, 'the save on disk')
  await setWidth(session, 900)
  await sleep(1800)
  await expectTitle(session, '● Traag')
  await world.recoveryWidth(900)

  await session.answer('message', 0)
  await session.answer('message', 0)
  await session.closeWindow()
  await poll(async () => widthsOf(readJson(path))[0], (width) => width === 900, 'the save while closing')
  await setWidth(session, 950)
  await expectExit(session)
  assert.deepEqual(widthsOf(readJson(path)), [950])
}
