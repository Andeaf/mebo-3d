import assert from 'node:assert/strict'
import { poll } from '../harness.mjs'
import { button, choice, expectTidy, expectView, labelIn3D, part, pieceView, setContentSize, startWith, still } from '../pieces.mjs'
import {
  addItem,
  addPanelPiece,
  expectTitle,
  field,
  goToStep,
  labelAt,
  openMore,
  redoButton,
  saveTo,
  selectFromPriceList,
  total,
  undoButton
} from '../world.mjs'

const LAPTOP = [1266, 657]
const WORDS = {
  EN: { group: 'Opens to the', left: 'Left', right: 'Right' },
  RO: { group: 'Se deschide spre', left: 'Stânga', right: 'Dreapta' },
  NL: { group: 'Draait open naar', left: 'Links', right: 'Rechts' }
}
const SENTENCES = {
  EN: { left: 'Opens to the left', right: 'Opens to the right' },
  RO: { left: 'Se deschide spre stânga', right: 'Se deschide spre dreapta' },
  NL: { left: 'Draait open naar links', right: 'Draait open naar rechts' }
}
const SIDES = ['right', 'left']
const outwards = { left: -1, right: 1 }

const language = (session, name) => button(session, name, '.header').click()
const doorSide = (session, words) => session.page.getByRole('group', { name: words.group, exact: true })
const byWord = (session, words, side) => doorSide(session, words).locator('button', { hasText: words[side] })
const pressedWords = (session) =>
  session.page.locator('.door-side [aria-pressed="true"]').evaluateAll((all) => all.map((one) => one.textContent))

async function drawnSides(locator) {
  return locator.evaluate((element) => {
    const middle = (selector) => {
      const { left, width } = element.querySelector(selector).getBoundingClientRect()
      return left + width / 2
    }
    const front = middle('.door-side__front')
    return { handle: Math.sign(middle('.door-side__handle') - front), leaf: Math.sign(middle('.door-side__leaf') - front) }
  })
}

const handleSides2D = (session) =>
  session.page.locator('.drawing [data-role="door"]').evaluateAll((doors) =>
    doors.map((door) => {
      const [front, handle] = [door.querySelector('.drawing__front'), door.querySelector('rect[rx]:not([data-hinge])')].map(
        (rect) => {
          const { left, width } = rect.getBoundingClientRect()
          return left + width / 2
        }
      )
      return Math.sign(handle - front)
    })
  )

async function picture(session) {
  await still(session)
  const clip = await session.page.locator('canvas').boundingBox()
  if ((await session.page.locator('.bar').count()) > 0) {
    const [buttons, bar] = [await session.page.locator('.v-bar').boundingBox(), await session.page.locator('.bar').boundingBox()]
    clip.y = buttons.y + buttons.height + 1
    clip.height = bar.y - clip.y - 10
  }
  await session.page.evaluate(() => {
    window.pixelsOf = async (text) => {
      const bytes = Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
      context.drawImage(bitmap, 0, 0)
      return context.getImageData(0, 0, bitmap.width, bitmap.height)
    }
  })
  return { clip, png: (await session.page.screenshot({ clip })).toString('base64') }
}

function difference(session, wanted, other, { darker }) {
  return session.page.evaluate(
    async ([a, b, x, width, onlyDarker]) => {
      const [one, two] = [await window.pixelsOf(a), await window.pixelsOf(b)]
      let [count, sum] = [0, 0]
      for (let index = 0; index < one.data.length; index += 4) {
        const steps = [0, 1, 2].map((at) => two.data[index + at] - one.data[index + at])
        const far = steps.reduce((all, step) => all + (onlyDarker ? step : Math.abs(step)), 0)
        if (far > (onlyDarker ? 240 : 90)) {
          count += 1
          sum += (index / 4) % one.width
        }
      }
      return { count, x: x + ((sum / count) * width) / one.width }
    },
    [wanted.png, other.png, wanted.clip.x, wanted.clip.width, darker]
  )
}

const darkerIn = (session, wanted, other) => difference(session, wanted, other, { darker: true })
const changedAround = (session, before, after) => difference(session, before, after, { darker: false })

export async function doorSideOfACompartment(world) {
  const session = await world.open()
  const { page } = session
  await setContentSize(session, LAPTOP)
  await startWith(session, 'Kledingkast')
  assert.equal(await page.locator('.door-side').count(), 0, 'nothing is selected')
  await part(session, 1).click()
  const price = await total(session)
  for (const [name, words] of Object.entries(WORDS)) {
    await language(session, name)
    const shots = {}
    for (const side of SIDES) {
      await pieceView(session, '2D').click()
      await byWord(session, words, side).click()
      assert.deepEqual(await pressedWords(session), [words[side]])
      assert.deepEqual(
        await byWord(session, words, side).evaluate((one) => [one.getAttribute('aria-label'), one.title]),
        [SENTENCES[name][side], SENTENCES[name][side]]
      )
      const drawn = await drawnSides(byWord(session, words, side))
      assert.deepEqual(drawn, { handle: -outwards[side], leaf: outwards[side] }, `the drawing of ${words[side]}`)
      assert.equal((await handleSides2D(session))[0], drawn.handle, `the handle in 2D for ${words[side]}`)
      await expectTidy(session, `door side ${name}`)
      await session.shot(`door-compartment-${name.toLowerCase()}-${side}`)
      await pieceView(session, '3D').click()
      shots[side] = await picture(session)
    }
    const [labelX] = await labelIn3D(session, await part3D(session, 1))
    for (const [side, other] of [SIDES, [...SIDES].reverse()]) {
      const handle = await darkerIn(session, shots[side], shots[other])
      assert.ok(handle.count > 20, `a handle of ${handle.count} pixels`)
      assert.equal(Math.sign(handle.x - labelX), -outwards[side], `the handle in 3D for ${words[side]}`)
    }
  }
  await session.shot('door-compartment-3d')
  assert.equal(await total(session), price)
}

const part3D = (session, number) =>
  session.page
    .locator('.part-number--3d')
    .evaluateAll((all, wanted) => all.find((one) => one.textContent === wanted).dataset.compartment, String(number))

export async function doorSideOfSeveral(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Kledingkast')
  const words = WORDS.NL
  await button(session, 'Kies alle 3').click()
  assert.deepEqual(await pressedWords(session), [], 'the third door opens to the other side')
  assert.deepEqual(await handleSides2D(session), [1, 1, -1])
  await session.shot('door-several-mixed')
  await byWord(session, words, 'left').click()
  assert.deepEqual(await handleSides2D(session), [1, 1, 1])
  assert.deepEqual(await pressedWords(session), ['Links'])
  await undoButton(session).click()
  assert.deepEqual(await handleSides2D(session), [1, 1, -1], 'one undo step')
  await part(session, 2).click()
  await choice(session, 'Deuren', '2').click()
  assert.equal(await page.locator('.door-side').count(), 0, 'a pair has no side')
  await button(session, 'Kies alle 3').click()
  assert.equal(await page.locator('.door-side').count(), 0, 'not all doors are single')
  await part(session, 1).click()
  await button(session, 'Meer', '.column--parts').click()
  assert.equal(await page.locator('.door-side').count(), 1)
  assert.equal(await page.locator('#compartment-more .door-side').count(), 0)
  await choice(session, 'Deuren', 'Geen').click()
  assert.equal(await page.locator('.door-side').count(), 0, 'no door')
}

async function cutListText(session) {
  await goToStep(session, 'price')
  await button(session, 'Zaaglijst', '.price-stage').click()
  const text = await session.page.locator('.price-stage').innerText()
  await session.page.locator('.price-stage__bar .segmented__option').first().click()
  return text
}

const hingeIn = (document) => document.scene.cabinets[0].design.params.doorHinge

export async function doorSideOfAKitchenCabinet(world) {
  const session = await world.openWithCabinet()
  const { page } = session
  await setContentSize(session, LAPTOP)
  await page.locator('.bar__choice').getByRole('button', { name: '1', exact: true }).click()
  await page.locator('.v-bar > button').first().click()
  await still(session)
  await session.shot('door-open-corner-3d')
  await page.locator('.v-bar__group').last().locator('button').nth(2).click()
  await still(session)
  await session.shot('door-open-corner-top')
  await page.locator('.v-bar > button').first().click()
  await page.locator('.v-bar__group').last().locator('button').nth(0).click()
  await openMore(session)
  await field(session, 'dim-selection.fromLeft').fill('1500')
  await field(session, 'dim-selection.fromLeft').press('Enter')
  await page.locator('.more-options__head button').click()
  const doors = (count) => page.locator('.bar__choice').getByRole('button', { name: String(count), exact: true }).click()
  await doors(2)
  assert.equal(await page.locator('.door-side').count(), 0, 'two doors have no side')
  await doors(1)
  const price = await total(session)
  assert.equal(hingeIn(await saveTo(session, world.file('Links.mebo'), 'Links')), 'left')
  const list = await cutListText(session)
  await selectFromPriceList(session, 1)

  for (const [name, words] of Object.entries(WORDS)) {
    await language(session, name)
    for (const side of SIDES) {
      await byWord(session, words, side).click()
      assert.deepEqual(await pressedWords(session), [words[side]])
      assert.deepEqual(await drawnSides(byWord(session, words, side)), { handle: -outwards[side], leaf: outwards[side] })
    }
    await session.shot(`door-bar-${name.toLowerCase()}`)
  }

  const views = page.locator('.v-bar__group').last().locator('button')
  const doorsButton = page.locator('.v-bar > button').first()
  await views.nth(1).click()
  const closed = {}
  for (const side of SIDES) {
    await byWord(session, WORDS.NL, side).click()
    closed[side] = await picture(session)
  }
  const [frontX] = await labelAt(session, 'cab-1')
  for (const [side, other] of [SIDES, [...SIDES].reverse()]) {
    const handle = await darkerIn(session, closed[side], closed[other])
    assert.equal(Math.sign(handle.x - frontX), -outwards[side], `the handle from the front: ${side}`)
  }
  await views.nth(2).click()
  const [topX] = await labelAt(session, 'cab-1')
  for (const side of SIDES) {
    await byWord(session, WORDS.NL, side).click()
    const shut = await picture(session)
    await doorsButton.click()
    const leaf = await changedAround(session, shut, await picture(session))
    await session.shot(`door-open-top-${side}`)
    assert.ok(leaf.count > 20, `an open door of ${leaf.count} pixels`)
    assert.equal(Math.sign(leaf.x - topX), outwards[side], `the open door from above: ${side}`)
    await doorsButton.click()
  }
  await views.nth(0).click()

  await byWord(session, WORDS.NL, 'right').click()
  assert.equal(await total(session), price)
  assert.equal(hingeIn(await saveTo(session, world.file('Rechts.mebo'), 'Rechts')), 'right')
  await undoButton(session).click()
  assert.deepEqual(await pressedWords(session), ['Links'], 'one undo step')
  await redoButton(session).click()
  await doors(2)
  assert.equal(await page.locator('.door-side').count(), 0)
  await doors(1)
  assert.deepEqual(await pressedWords(session), ['Rechts'], 'the side is kept')
  assert.equal(await cutListText(session), list)
  await selectFromPriceList(session, 1)
  await session.answer('open', world.file('Links.mebo'))
  await session.answer('message', 1)
  await session.menu('CmdOrCtrl+O')
  await expectTitle(session, 'Links')
  await session.answer('open', world.file('Rechts.mebo'))
  await session.menu('CmdOrCtrl+O')
  await expectTitle(session, 'Rechts')
  await selectFromPriceList(session, 1)
  assert.deepEqual(await pressedWords(session), ['Rechts'], 'from the file')
  await doorsButton.click()
  await still(session)
  await session.shot('door-open-3d')
}

export async function doorSideOfEveryKind(world) {
  const session = await world.open()
  const { page } = session
  for (const [kind, single] of [
    ['Onderkast', true],
    ['Bovenkast', true],
    ['Kolomkast', true],
    ['Onderkast met lade', true],
    ['Spoelkast', true],
    ['Koelkastkolom', null],
    ['Ladekast', false],
    ['Vaatwasser', false]
  ]) {
    await addItem(session, kind)
    if (single === true) {
      await field(session, 'dim-params.width').fill('500')
      await field(session, 'dim-params.width').press('Enter')
      await page.locator('.bar__choice').getByRole('button', { name: '1', exact: true }).click()
    }
    assert.equal(await page.locator('.bar .door-side').count(), single === false ? 0 : 1, kind)
    if (single !== false) {
      assert.deepEqual(await pressedWords(session), ['Links'], `${kind} starts on the left`)
      await byWord(session, WORDS.NL, 'right').click()
      assert.deepEqual(await pressedWords(session), ['Rechts'], kind)
    }
  }
  const { scene } = await saveTo(session, world.file('Alle.mebo'), 'Alle')
  assert.deepEqual(
    scene.cabinets.map(({ design }) => design.params.doorHinge ?? null),
    ['right', 'right', 'right', 'right', 'right', 'right', null, null]
  )
}

export async function doorSideFits(world) {
  const session = await world.open()
  const { page } = session
  const faults = () =>
    page.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect()
      const [bar, area] = [box('.bar'), box('.viewport-area')]
      const items = [...document.querySelectorAll('.bar__row > *')].map((one) => one.getBoundingClientRect())
      const name = document.querySelector('.bar__name strong')
      return [
        bar.left < area.left || bar.right > area.right ? 'the bar is wider than the view' : [],
        items.some((one) => one.right > bar.right + 0.5) ? 'the last button sticks out' : [],
        items.some((one, index) => index > 0 && one.left < items[index - 1].right - 0.5) ? 'two controls overlap' : [],
        name.scrollHeight > name.clientHeight + 1 ? 'the name is cut' : []
      ].flat()
    })
  await addItem(session, 'Onderkast met lade')
  await page.locator('.bar__choice').getByRole('button', { name: '1', exact: true }).click()
  for (const width of [1086, 1180, 1266, 1350, 1420, 1500]) {
    await setContentSize(session, [width, 700])
    for (const name of Object.keys(WORDS)) {
      await language(session, name)
      await still(session)
      assert.deepEqual(await faults(), [], `${name} at ${width}`)
    }
    await session.shot(`door-bar-width-${width}`)
  }
  await startWith(session, 'Kledingkast')
  await part(session, 1).click()
  await part(session, 2).click({ modifiers: ['Shift'] })
  await choice(session, 'Deuren', '2').click()
  await field(session, 'compartment-widthMm').fill('900')
  await field(session, 'compartment-widthMm').press('Enter')
  await button(session, 'Deuren over 2').click()
  await choice(session, 'Deuren', '1').click()
  await part(session, 1).click()
  await page.getByText('De deur loopt door').waitFor()
  await setContentSize(session, [1086, 637])
  for (const name of Object.keys(WORDS)) {
    await language(session, name)
    assert.equal(await page.locator('.door-side').count(), 1)
    await expectTidy(session, `a shared door in ${name}`)
    await session.shot(`door-shared-${name.toLowerCase()}`)
  }
}

export async function pieceViewStays(world) {
  let session = await world.open()
  const done = () => button(session, 'Klaar', '.piece-bar').click()
  await startWith(session, 'Tv-meubel', '2D')
  await session.shot('view-2d')
  for (const name of Object.keys(WORDS)) {
    await language(session, name)
    assert.deepEqual(await session.page.locator('.piece-bar__views button').allTextContents(), ['2D', '3D'])
    assert.equal(await session.page.locator('.piece-bar__views button[title]').count(), 2)
  }
  await pieceView(session, '3D').click()
  await done()
  await button(session, 'Vakken bewerken').click()
  await expectView(session, '3D')
  await done()
  await saveTo(session, world.file('Bank.mebo'), 'Bank')
  await session.menu('CmdOrCtrl+N')
  await expectTitle(session, 'Naamloos')
  await startWith(session, 'Leeg', '3D')
  await pieceView(session, '3D').click()
  await done()
  await session.answer('message', 1)
  await session.answer('open', world.file('Bank.mebo'))
  await session.menu('CmdOrCtrl+O')
  await expectTitle(session, 'Bank')
  await selectFromPriceList(session, 1)
  await button(session, 'Vakken bewerken').click()
  await expectView(session, '3D')
  await session.closeWindow()
  await session.exited
  session = await world.open()
  await startWith(session, 'Leeg', '2D')
}

async function pieceOnScreen(session) {
  const { clip, png } = await picture(session)
  const covered = await session.page.locator('.notices > *').evaluateAll((all) =>
    all.map((one) => {
      const { left, right, top, bottom } = one.getBoundingClientRect()
      return [left - 24, right + 24, top - 24, bottom + 24]
    })
  )
  const seen = await session.page.evaluate(async ([text, notices, from]) => {
    const { data, width, height } = await window.pixelsOf(text)
    const boxOf = (matches) => {
      const [columns, rows] = [new Uint32Array(width), new Uint32Array(height)]
      for (let index = 0; index < data.length; index += 4) {
        if (matches(data[index], data[index + 1], data[index + 2])) {
          const [column, row] = [(index / 4) % width, Math.floor(index / 4 / width)]
          const [x, y] = [from.x + (column / width) * from.width, from.y + (row / height) * from.height]
          if (!notices.some(([left, right, top, bottom]) => x > left && x < right && y > top && y < bottom)) {
            columns[column] += 1
            rows[row] += 1
          }
        }
      }
      const span = (counts) => [counts.findIndex((n) => n > 4), counts.findLastIndex((n) => n > 4)]
      const [left, right] = span(columns)
      const [top, bottom] = span(rows)
      return { left: left / width, right: right / width, top: top / height, bottom: bottom / height }
    }
    return {
      front: boxOf((r, g, b) => b - r > 24),
      whole: boxOf((r, g, b) => b - r > 24 || (Math.abs(r - b) < 24 && r + g + b < 480 && r + g + b > 150))
    }
  }, [png, covered, clip])
  const inPixels = ({ left, right, top, bottom }) => ({
    left: left * clip.width,
    right: right * clip.width,
    top: top * clip.height,
    bottom: bottom * clip.height
  })
  return { size: clip, front: inPixels(seen.front), whole: inPixels(seen.whole) }
}

function expectInView({ size, front, whole }, what) {
  const text = `${what}: ${JSON.stringify({ size, front, whole })}`
  assert.ok(whole.left > 20 && whole.right < size.width - 20, `inside from left to right, ${text}`)
  assert.ok(whole.top > 60 && whole.bottom < size.height - 15, `inside from top to bottom, ${text}`)
  const large = (whole.right - whole.left) / (size.width - 120) > 0.6 || (whole.bottom - whole.top) / (size.height - 140) > 0.6
  assert.ok(large, `not too small, ${text}`)
  assert.ok(Math.max(front.left - whole.left, whole.right - front.right) > 12, `the side is visible, ${text}`)
}

async function atRest(session) {
  let last = null
  await poll(
    async () => {
      const { png } = await picture(session)
      const same = png === last
      last = png
      return same
    },
    (same) => same,
    'the picture to stand still',
    30000
  )
}

export async function resizeIn3d(world) {
  const session = await world.open()
  const { page } = session
  await setContentSize(session, LAPTOP)
  await startWith(session, 'Kledingkast')
  await button(session, 'Meer', '.column--parts').click()
  await field(session, 'compartment-front').selectOption('front-blue-18')
  await field(session, 'compartment-carcass').selectOption('hpl-18')
  await button(session, 'Meer', '.column--parts').click()
  await pieceView(session, '3D').click()
  const size = async (name, mm) => {
    await field(session, `compartment-${name}Mm`).fill(String(mm))
    await page.keyboard.press('Enter')
    assert.equal(await field(session, `compartment-${name}Mm`).inputValue(), String(mm))
  }
  const seen = [await pieceOnScreen(session)]
  expectInView(seen[0], 'at the start')
  await session.shot('view-3d-start')
  for (const [name, mm] of [['width', 3000], ['depth', 900], ['height', 2700], ['width', 900], ['height', 1200], ['depth', 350]]) {
    await size(name, mm)
    const now = await pieceOnScreen(session)
    await session.shot(`view-3d-${name}-${mm}`)
    expectInView(now, `${name} ${mm}`)
    assert.notDeepEqual(now.whole, seen.at(-1).whole)
    seen.push(now)
    const notice = page.locator('.notices > *')
    if ((await notice.count()) > 0) {
      const box = await notice.first().boundingBox()
      assert.ok(box.y + box.height < now.size.y + now.whole.top || box.x + box.width <= now.size.x + now.whole.left, 'clear of the notice')
    }
  }
  await choice(session, 'Plaatsing', 'Aan de wand').click()
  expectInView(await pieceOnScreen(session), 'on the wall')

  const rightSide = await pieceOnScreen(session)
  assert.ok(rightSide.whole.right - rightSide.front.right > 12, 'seen from the right')
  assert.ok(rightSide.front.left - rightSide.whole.left < 5, 'nothing of the left side is seen')
  const [x, y] = [rightSide.size.x + 60, rightSide.size.y + rightSide.size.height - 60]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 120, y, { steps: 10 })
  await page.mouse.up()
  await atRest(session)
  const turned = await pieceOnScreen(session)
  assert.ok(turned.front.left - turned.whole.left > 12, `turned to the left side, ${JSON.stringify(turned)}`)
  await size('width', 1000)
  const kept = await pieceOnScreen(session)
  await session.shot('view-3d-turned-by-hand')
  expectInView(kept, 'after turning')
  assert.ok(kept.front.left - kept.whole.left > 12, 'the side turned to by hand stays')
  await page.mouse.move(kept.size.x + 60, kept.size.y + kept.size.height - 60)
  await page.mouse.wheel(0, 240)
  await atRest(session)
  const zoomed = await pieceOnScreen(session)
  const furthest = (one, other) => Math.max(...Object.keys(one.whole).map((edge) => Math.abs(one.whole[edge] - other.whole[edge])))
  assert.ok(furthest(zoomed, kept) > 10, 'the wheel changes the distance')
  await button(session, 'Kies alle 3').click()
  await choice(session, 'Inhoud', 'Leeg').click()
  await page.keyboard.press('Escape')
  const after = await pieceOnScreen(session)
  assert.ok(furthest(after, zoomed) <= 2, 'other contents leave the camera alone')
}

const colours = (locator) =>
  locator.evaluate((element) => {
    const parse = (text) => {
      const [r, g, b, a = 1] = text.match(/[\d.]+/g).map(Number)
      return { rgb: [r, g, b], a }
    }
    let behind = element
    while (parse(getComputedStyle(behind).backgroundColor).a === 0) {
      behind = behind.parentElement
    }
    const { rgb: found, a: opacity } = parse(getComputedStyle(behind).backgroundColor)
    if (opacity !== 1) {
      throw new Error(`a half-open background of ${opacity}`)
    }
    const light = (rgb) => {
      const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const text = parse(getComputedStyle(element).color).rgb
    const [high, low] = [light(text), light(found)].sort((a, b) => b - a)
    return { text, background: found, contrast: (high + 0.05) / (low + 0.05) }
  })

const isRed = ([r, g, b]) => r - Math.max(g, b) > 60
const isGreen = ([r, g, b]) => g - Math.max(r, b) > 30
const isNeutral = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) < 12

async function eachState(session, locator, what, accept) {
  const states = {
    rest: async () => session.page.mouse.move(2, 2),
    hover: async () => locator.hover(),
    focus: async () => {
      await session.page.mouse.move(2, 2)
      await locator.focus()
    }
  }
  for (const [state, enter] of Object.entries(states)) {
    await enter()
    const found = await colours(locator)
    assert.ok(found.contrast >= 4.5, `${what}, ${state}: ${JSON.stringify(found)}`)
    assert.ok(accept(found), `the colour of ${what}, ${state}: ${JSON.stringify(found)}`)
  }
}

const red = ({ text }) => isRed(text)
const green = ({ text, background }) => isGreen(background) && isNeutral(text)

export async function doneIsGreenDeleteIsRed(world) {
  const session = await world.open()
  const { page } = session
  await setContentSize(session, LAPTOP)
  await startWith(session, 'Kledingkast')
  await eachState(session, button(session, 'Klaar', '.piece-bar'), 'Done in the compartment editor', green)
  await field(session, 'compartment-heightMm').fill('2700')
  await page.keyboard.press('Enter')
  await eachState(session, page.locator('.notice__close'), 'closing a notice', ({ text }) => isNeutral(text))
  await page.locator('.notice__close').click()
  await button(session, 'Klaar', '.piece-bar').click()
  const bin = button(session, 'Verwijderen', '.bar')
  await eachState(session, bin, 'delete in the selection bar', red)
  assert.equal(await bin.locator('path').evaluate((path) => getComputedStyle(path).stroke), await bin.evaluate((one) => getComputedStyle(one).color))
  await session.shot('colour-selection-bar')
  await openMore(session)
  await eachState(session, page.locator('.more-options__head button'), 'closing the options', ({ text }) => isNeutral(text))

  await addPanelPiece(session)
  for (const preset of ['Zijkant', 'Bodem', 'Lade']) {
    await button(session, `+ ${preset}`).click()
  }
  await button(session, '+ Beslag toevoegen', '.column--piece').first().click()
  await eachState(session, button(session, 'Klaar (Esc)', '.bar'), 'Done in the panel editor', green)
  const removals = page.locator('.column--piece').getByRole('button', { name: 'Verwijderen', exact: true })
  for (const chosen of ['Bodem', 'Lade 1']) {
    await page.locator('.panel-list__select', { hasText: chosen }).click()
    const count = await removals.count()
    assert.ok(count >= 5, `${count} delete buttons with ${chosen} selected`)
    assert.equal(await page.locator('.panel-list__row--active .panel-list__delete').count(), 1)
    for (let index = 0; index < count; index += 1) {
      await eachState(session, removals.nth(index), `delete ${index + 1} with ${chosen} selected`, red)
    }
  }
  await page.locator('.panel-list').first().scrollIntoViewIfNeeded()
  await page.mouse.move(2, 2)
  await session.shot('colour-panel-editor')
}
