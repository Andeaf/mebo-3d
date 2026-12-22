import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { poll } from '../harness.mjs'
import {
  addItem,
  expectTitle,
  field,
  pressPoint,
  readJson,
  saveTo,
  selectFromPriceList,
  setPlinth,
  setWidth,
  sleep,
  undoButton
} from '../world.mjs'

const CONTENT = [1266, 657]
const LANGUAGES = ['EN', 'RO', 'NL']

const notice = (session) => session.page.locator('.v-msg')
const spansOf = ({ scene }) =>
  scene.cabinets.map(({ design, positionX }) => {
    const width = design.params?.widthMm ?? design.spec.widthMm
    return [positionX - width / 2, positionX + width / 2]
  })

async function expectText(session, text) {
  await poll(
    async () => (await notice(session).allInnerTexts()).join(''),
    (shown) => shown.includes(text),
    `the notice "${text}"`
  )
}

async function smallWindow(session) {
  await poll(
    async () => {
      await session.app.evaluate(({ BrowserWindow }, [width, height]) => {
        const [window] = BrowserWindow.getAllWindows()
        window.setMinimumSize(400, 400)
        window.setContentSize(width, height)
      }, CONTENT)
      await sleep(300)
      return session.page.evaluate(() => [window.innerWidth, window.innerHeight])
    },
    ([width, height]) => Math.abs(width - CONTENT[0]) <= 2 && Math.abs(height - CONTENT[1]) <= 2,
    'the small window'
  )
}

const covered = (page) =>
  page.evaluate(() => {
    const box = document.querySelector('.v-msg').getBoundingClientRect()
    const stage = document.querySelector('.stage').getBoundingClientRect()
    const found = [...document.querySelectorAll('.v-bar button, .bar, .header')]
      .filter((element) => {
        const other = element.getBoundingClientRect()
        return (
          other.width > 0 &&
          box.left < other.right - 0.5 &&
          other.left < box.right - 0.5 &&
          box.top < other.bottom - 0.5 &&
          other.top < box.bottom - 0.5
        )
      })
      .map((element) => element.className || element.textContent)
    return box.right > stage.right + 0.5 || box.bottom > stage.bottom + 0.5 ? [...found, 'outside the stage'] : found
  })

async function inThreeLanguages(session, name) {
  for (const language of LANGUAGES) {
    await session.page.getByRole('button', { name: language, exact: true }).click()
    await sleep(150)
    assert.deepEqual(await covered(session.page), [], `${name} in ${language}`)
    await session.shot(`${name}-${language.toLowerCase()}`)
  }
}

async function kitchen(world, units, uppers) {
  const session = await world.open()
  await smallWindow(session)
  await setPlinth(session, 100)
  for (const name of units) {
    await addItem(session, name)
  }
  for (let count = 0; count < uppers; count += 1) {
    await addItem(session, 'Bovenkast')
  }
  return session
}

export async function lineUpOffer(world) {
  const session = await kitchen(world, ['Onderkast', 'Spoelkast', 'Onderkast'], 3)
  const { page } = session
  const save = (name) => saveTo(session, world.file(`${name}.mebo`), name)
  const units = [[-2000, -1400], [-1400, -600], [-600, 0]]
  assert.deepEqual(spansOf(await save('Gelijk')), [...units, ...units])
  await selectFromPriceList(session, 2)
  await setWidth(session, 900)
  await expectText(session, '2 bovenkasten lopen niet meer gelijk met de kasten eronder.')
  await inThreeLanguages(session, 'line-up')
  const wide = [[-2000, -1400], [-1400, -500], [-500, 100]]
  assert.deepEqual(spansOf(await save('Breder')), [...wide, ...units])
  await sleep(8000)
  assert.equal(await notice(session).count(), 1, 'the offer waits for an answer')
  await page.getByRole('button', { name: 'Gelijk zetten', exact: true }).click()
  assert.equal(await notice(session).count(), 0)
  assert.deepEqual(spansOf(await save('Weer gelijk')), [...wide, ...wide])
  await session.shot('line-up-accepted')
  await undoButton(session).click()
  assert.deepEqual(spansOf(await save('Een terug')), [...wide, ...units])
}

export async function lineUpBlocked(world) {
  const session = await kitchen(world, ['Onderkast', 'Onderkast'], 3)
  const { page } = session
  await selectFromPriceList(session, 1)
  await setWidth(session, 700)
  await expectText(session, '2 bovenkasten lopen niet meer gelijk met de kasten eronder. Gelijk zetten kan hier niet')
  assert.equal(await page.getByRole('button', { name: 'Gelijk zetten', exact: true }).count(), 0)
  await inThreeLanguages(session, 'line-up-blocked')
}

export async function cornerReason(world) {
  const session = await kitchen(world, ['Onderkast', 'Onderkast', 'Spoelkast', 'Onderkast', 'Onderkast'], 0)
  const save = (name) => saveTo(session, world.file(`${name}.mebo`), name)
  await setWidth(session, 790)
  await addItem(session, 'Spoelkast')
  const plan = await save('Hoek')
  assert.equal(plan.scene.cabinets[5].rotationDeg, 270)
  plan.scene.cabinets[4].design.params.widthMm = 600
  plan.scene.cabinets[4].positionX = 900
  writeFileSync(world.file('Plan.mebo'), JSON.stringify(plan))
  await session.answer('open', world.file('Plan.mebo'))
  await session.menu('CmdOrCtrl+O')
  await expectTitle(session, 'Plan')
  await selectFromPriceList(session, 3)
  await setWidth(session, 1000)
  await expectText(
    session,
    'Past niet: er is 10 mm te weinig ruimte. De hoek met de rechterwand blijft 50 mm vrij, zodat deuren en lades daar open kunnen.'
  )
  await inThreeLanguages(session, 'corner')
  assert.deepEqual((await save('Na')).scene, plan.scene)
}

const wallGap = ({ scene }, index) => {
  const { design, positionX, positionZ, rotationDeg } = scene.cabinets[index]
  const { widthMm, lengthMm } = scene.room
  const half = design.spec.depthMm / 2
  return {
    0: positionZ - half + lengthMm / 2,
    90: positionX - half + widthMm / 2,
    180: lengthMm / 2 - positionZ - half,
    270: widthMm / 2 - positionX - half
  }[rotationDeg]
}

export async function benchStaysOnWall(world) {
  const session = await world.open()
  const { page } = session
  const path = world.file('Tv.mebo')
  await addItem(session, 'Maatwerkstuk')
  await page.locator('.column').getByRole('button', { name: 'Tv-meubel', exact: true }).click()
  await field(session, 'compartment-widthMm').waitFor()
  await page.getByRole('button', { name: 'Klaar', exact: true }).click()
  await page.getByRole('button', { name: 'Bovenaanzicht', exact: true }).click()
  await selectFromPriceList(session, 1)
  const start = (await saveTo(session, path, 'Tv')).scene.cabinets[0]
  const [x, y] = await pressPoint(session, 'cab-1')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y + 130, { steps: 12 })
  await sleep(100)
  await session.shot('bench-dragged')
  await page.mouse.up()
  const dragged = await saveTo(session, path, 'Tv')
  assert.equal(wallGap(dragged, 0), 0)
  assert.notDeepEqual(dragged.scene.cabinets[0], start)
  await page.keyboard.press('r')
  const turned = await saveTo(session, path, 'Tv')
  assert.notEqual(turned.scene.cabinets[0].rotationDeg, dragged.scene.cabinets[0].rotationDeg)
  assert.equal(wallGap(turned, 0), 0)
  await session.shot('bench-turned')
  await session.closeWindow()
  await session.exited
  const again = await world.open({ file: path })
  await expectTitle(again, 'Tv')
  assert.deepEqual((await saveTo(again, world.file('Weer.mebo'), 'Weer')).scene, turned.scene)
  assert.deepEqual(readJson(path).scene, turned.scene)
}

export async function pieceRefusals(world) {
  const session = await world.open()
  const { page } = session
  await smallWindow(session)
  await addItem(session, 'Onderkast')
  await addItem(session, 'Maatwerkstuk')
  await page.locator('.column').getByRole('button', { name: 'Tv-meubel', exact: true }).click()
  await page.getByRole('button', { name: 'Klaar', exact: true }).click()
  const full = await saveTo(session, world.file('Vol.mebo'), 'Vol')
  const [unit, bench] = full.scene.cabinets
  unit.design.params.widthMm = 800
  bench.design.spec.widthMm = 800
  const poses = [[0, -720, 0], [720, 0, 270], [0, 720, 180], [-720, 0, 90]]
  full.scene.plinth.heightMm = 0
  Object.assign(full.scene.room, { widthMm: 2000, lengthMm: 2000 })
  full.scene.cabinets = [
    { ...bench, id: 'cab-1', positionX: 0, positionZ: 0, rotationDeg: 0 },
    ...poses.map(([positionX, positionZ, rotationDeg], index) => ({
      ...unit,
      id: `cab-${index + 2}`,
      positionX,
      positionZ,
      rotationDeg
    }))
  ]
  writeFileSync(world.file('Los.mebo'), JSON.stringify(full))
  await session.answer('open', world.file('Los.mebo'))
  await session.menu('CmdOrCtrl+O')
  await expectTitle(session, 'Los')
  await selectFromPriceList(session, 1)
  await page.keyboard.press('ArrowRight')
  await expectText(session, 'Aan geen enkele wand is plaats voor dit stuk op deze hoogte.')
  await inThreeLanguages(session, 'no-wall')
  await page.keyboard.press('ArrowRight')
  await expectText(session, 'Aan geen enkele wand')
  assert.deepEqual((await saveTo(session, world.file('Zelfde.mebo'), 'Zelfde')).scene, full.scene)
  await setWidth(session, 100)
  await poll(
    async () => (await notice(session).allInnerTexts()).join(''),
    (shown) => shown !== '' && !shown.includes('wand'),
    'the reason of the piece'
  )
  await inThreeLanguages(session, 'piece-refused')
}
