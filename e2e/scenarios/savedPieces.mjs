import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, rmdirSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { poll } from '../harness.mjs'
import { addPanelPiece, expectExit, expectTitle, field, saveTo, selectedName, undoButton } from '../world.mjs'
import { button, expectTidy, openStarters, setContentSize, startWith, still } from '../pieces.mjs'

const FILE = 'saved-pieces-dev.json'
const NARROW = [1266, 657]
const SCHEMA = 8
const WORDS = {
  NL: { title: 'Andere maatwerkstukken', back: 'Terug', rename: 'Hernoemen', remove: 'Verwijderen', undo: 'Ongedaan maken' },
  EN: { title: 'Other custom pieces', back: 'Back', rename: 'Rename', remove: 'Delete', undo: 'Undo' },
  RO: { title: 'Alte piese la comandă', back: 'Înapoi', rename: 'Redenumește', remove: 'Șterge', undo: 'Anulează ștergerea' }
}

const fileOf = (world) => world.file(FILE)
const readList = (world) => (existsSync(fileOf(world)) ? JSON.parse(readFileSync(fileOf(world), 'utf-8')).pieces : [])
const named = (world, wanted) =>
  poll(async () => readList(world).map(({ name }) => name), (names) => names.join() === wanted.join(), `the list ${wanted}`)
const rows = (session) => session.page.locator('.saved-piece')
const row = (session, name) =>
  rows(session).filter({ has: session.page.locator(`.saved-piece__name[title="${name}"]`) })
const shownNames = (session) => session.page.locator('.saved-piece__name').allInnerTexts()
const shows = (session, wanted) =>
  poll(() => shownNames(session), (names) => names.join() === wanted.join(), `the rows ${wanted}`)
const done = (session) => session.page.getByRole('button', { name: /^Klaar/ }).click()
const listButton = (session, { title } = WORDS.NL) => button(session, title, '.column')
const removed = (session) => session.page.locator('.v-msg--removed')
const notices = (session) => session.page.locator('.notice__text')

async function openList(session) {
  await openStarters(session)
  await listButton(session).click()
  await session.page.locator('#saved-pieces-title').waitFor()
}

async function setWide(session, id, mm) {
  await field(session, id).fill(String(mm))
  await field(session, id).press('Enter')
}

async function newProject(session) {
  await session.answer('message', 1)
  await session.menu('CmdOrCtrl+N')
  await expectTitle(session, 'Naamloos')
}

async function place(session, name) {
  await row(session, name).locator('.saved-piece__place').click()
  await poll(() => selectedName(session), (shown) => shown === name, `${name} selected`)
}

const board = 'melamine-white-18'

function bookcase(name, widthMm, heightMm, count, material = board) {
  const columns = Math.max(2, Math.ceil(widthMm / 600))
  return {
    kind: 'compartment-piece',
    spec: {
      name,
      widthMm,
      heightMm,
      depthMm: 400,
      mountingHeightMm: 0,
      onPlinth: false,
      carcassMaterialId: material,
      backMaterialId: 'hdf-back-3',
      edgeBandMaterialId: 'abs-edge',
      frontGrain: 'vertical',
      root: {
        id: 'c-1',
        direction: 'columns',
        doors: [{ from: 0, to: 0, leaves: 1, hinge: 'left' }],
        parts: Array.from({ length: columns }, (_, index) => ({
          size: 'equal',
          content: {
            id: `c-${index + 2}`,
            content: index === 1 && widthMm >= 600 ? { type: 'drawers', count } : { type: 'shelves', count },
            doors: []
          }
        }))
      }
    }
  }
}

function seed(world, entries) {
  const pieces = entries.map((entry, index) => ({
    id: `seed-${index + 1}`,
    savedAt: new Date(Date.UTC(2026, 11, 20) - index * 86_400_000).toISOString(),
    frontMaterialId: null,
    ...entry
  }))
  writeFileSync(fileOf(world), JSON.stringify({ savedPiecesVersion: 1, schemaVersion: SCHEMA, pieces }))
}

export async function savedPieceCopies(world) {
  const session = await world.open()
  const { page } = session
  await startWith(session, 'Kledingkast')
  await setWide(session, 'compartment-widthMm', 1700)
  await done(session)
  await named(world, ['Kledingkast'])
  await saveTo(session, world.file('Een.mebo'), 'Een')
  await addPanelPiece(session)
  for (const preset of ['Zijkant', 'Zijkant', 'Bodem', 'Bovenblad', 'Achterwand', 'Tussenschot', 'Legplank']) {
    await page.getByRole('button', { name: `+ ${preset}`, exact: true }).click()
  }
  await page.keyboard.press('Escape')
  await page.locator('.catalogue').waitFor()
  await named(world, ['Maatwerkstuk', 'Kledingkast'])
  const [, original] = readList(world)

  await newProject(session)
  await openList(session)
  await shows(session, ['Maatwerkstuk', 'Kledingkast'])
  await still(session)
  await session.shot('saved-two-kinds')
  await place(session, 'Kledingkast')
  assert.equal(await page.locator('.piece-bar').count(), 0)
  await expectTitle(session, '● Naamloos')
  await undoButton(session).click()
  await expectTitle(session, 'Naamloos')
  await place(session, 'Kledingkast')
  await session.shot('saved-copy-placed')
  const placed = (await saveTo(session, world.file('Twee.mebo'), 'Twee')).scene.cabinets[0]
  assert.deepEqual(placed.design, original.design)
  assert.notEqual(placed.pieceId, original.id)

  await button(session, 'Vakken bewerken').click()
  await done(session)
  await button(session, 'Vakken bewerken').click()
  await setWide(session, 'compartment-widthMm', 1600)
  await page.locator('.front-picture__part').first().waitFor()
  for (let press = 0; press < 3 && (await page.locator('.front-picture__part').count()) > 0; press += 1) {
    await page.keyboard.press('Escape')
  }
  await named(world, ['Kledingkast (2)', 'Maatwerkstuk', 'Kledingkast'])
  assert.deepEqual(readList(world)[2], original)

  await undoButton(session).click()
  await button(session, 'Verwijderen', '.bar').click()
  await session.answer('message', 1)
  await session.answer('open', world.file('Een.mebo'))
  await session.menu('CmdOrCtrl+O')
  await expectTitle(session, 'Een')
  assert.deepEqual((await readList(world)).map(({ design }) => design.spec.widthMm), [1600, 1200, 1700])
  await page.locator('.steps__step').nth(3).click()
  await page.locator('.cabinet-list__row').first().click()
  await page.locator('.steps__step').nth(1).click()
  await button(session, 'Vakken bewerken').click()
  await setWide(session, 'compartment-heightMm', 2300)
  await done(session)
  await named(world, ['Kledingkast', 'Kledingkast (2)', 'Maatwerkstuk'])
  const [updated] = readList(world)
  assert.equal(updated.id, original.id)
  assert.deepEqual([updated.design.spec.widthMm, updated.design.spec.heightMm], [1700, 2300])
}

export async function savedPieceList(world) {
  seed(world, [
    { name: 'Kast hal', design: bookcase('Kast hal', 1000, 2100, 4) },
    { name: 'Bibliotecă', design: bookcase('Bibliotecă', 1100, 2000, 5) }
  ])
  let session = await world.open()
  const { page } = session
  const written = new Date('2026-01-02')
  utimesSync(fileOf(world), written, written)
  await startWith(session, 'Boekenkast')
  await done(session)
  await addPanelPiece(session)
  await done(session)
  await openList(session)
  await shows(session, ['Kast hal', 'Bibliotecă'])
  assert.deepEqual(statSync(fileOf(world)).mtime, written)

  const search = page.locator('.saved-pieces__head input')
  await search.fill('biblioteca')
  await shows(session, ['Bibliotecă'])
  await search.fill('zolder')
  await page.locator('.saved-pieces__none').waitFor()
  await session.shot('saved-not-found')
  await search.press('Control+z')
  await expectTitle(session, '● Naamloos')
  await search.press('Escape')
  await shows(session, ['Kast hal', 'Bibliotecă'])

  await button(session, 'Hernoemen: Kast hal').click()
  await page.keyboard.type('Weg')
  await page.keyboard.press('Escape')
  await shows(session, ['Kast hal', 'Bibliotecă'])
  await button(session, 'Hernoemen: Kast hal').click()
  await session.shot('saved-renaming')
  await page.keyboard.type('Garderobe')
  await page.keyboard.press('Enter')
  await named(world, ['Garderobe', 'Bibliotecă'])
  await shows(session, ['Garderobe', 'Bibliotecă'])

  await button(session, 'Verwijderen: Garderobe').click()
  await named(world, ['Bibliotecă'])
  await still(session)
  await session.shot('saved-deleted')
  await removed(session).getByRole('button', { name: 'Ongedaan maken' }).click()
  await named(world, ['Garderobe', 'Bibliotecă'])
  assert.equal(await removed(session).count(), 0)
  await button(session, 'Verwijderen: Garderobe').click()
  await button(session, 'Verwijderen: Bibliotecă').click()
  await named(world, [])
  await page.getByText('Hier staat nog niets.').waitFor()
  await poll(() => removed(session).innerText(), (text) => text.includes('Bibliotecă'), 'the last deleted piece')
  await session.shot('saved-empty')
  await removed(session).getByRole('button', { name: 'Ongedaan maken' }).click()
  await shows(session, ['Bibliotecă'])
  await poll(() => removed(session).innerText(), (text) => text.includes('Garderobe'), 'the piece deleted before it')
  await removed(session).getByRole('button', { name: 'Sluiten' }).click()
  assert.equal(await removed(session).count(), 0)
  await page.keyboard.press('Escape')
  await page.locator('.starters').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.catalogue').waitFor()

  await session.answer('message', 1)
  await session.closeWindow()
  await expectExit(session)
  session = await world.open()
  await openList(session)
  await shows(session, ['Bibliotecă'])
}

export async function savedPieceSavedWhileClosing(world) {
  const session = await world.open()
  await startWith(session, 'Kledingkast')
  await setWide(session, 'compartment-widthMm', 1700)
  await session.answer('message', 1)
  await session.page.evaluate(() => {
    ;[...document.querySelectorAll('button')].find(({ textContent }) => textContent === 'Klaar').click()
  })
  await session.closeWindow()
  await expectExit(session)
  await named(world, ['Kledingkast'])
}

export async function savedPieceTroubles(world) {
  writeFileSync(fileOf(world), '{ "savedPiecesVersion": 1, "pie')
  let session = await world.open()
  await openStarters(session)
  await notices(session).waitFor()
  const damaged = world.file('saved-pieces-dev-damaged.json')
  assert.ok((await notices(session).innerText()).includes(damaged))
  assert.equal(readFileSync(damaged, 'utf-8'), '{ "savedPiecesVersion": 1, "pie')
  await setContentSize(session, NARROW)
  await session.shot('saved-damaged')
  await button(session, 'Sluiten', '.notices').click()
  mkdirSync(world.file(`${FILE}.tmp`))
  await button(session, /^Boekenkast/, '.starters').click()
  await setWide(session, 'compartment-widthMm', 1000)
  await done(session)
  await poll(() => notices(session).allInnerTexts(), (all) => /kon niet in de lijst/.test(all.join()), 'the failed save')
  await session.shot('saved-failed')
  rmdirSync(world.file(`${FILE}.tmp`))
  await button(session, 'Vakken bewerken').click()
  await done(session)
  await named(world, ['Boekenkast'])
  assert.equal(await notices(session).count(), 0)
  await session.kill()

  const newer = JSON.stringify({ savedPiecesVersion: 2, anything: [] })
  writeFileSync(fileOf(world), newer)
  session = await world.open({ answers: { message: [1] } })
  await openList(session)
  await session.page.locator('.column .error').waitFor()
  await session.shot('saved-newer')
  await button(session, 'Terug').click()
  await button(session, /^Boekenkast/, '.starters').click()
  await setWide(session, 'compartment-widthMm', 1000)
  await done(session)
  await notices(session).waitFor()
  assert.equal(readFileSync(fileOf(world), 'utf-8'), newer)
}

export async function savedPieceUnknownMaterial(world) {
  seed(world, [{ name: 'Oud', design: bookcase('Oud', 1000, 2000, 4, 'oak-that-left'), frontMaterialId: 'front-that-left' }])
  const session = await world.open()
  await openList(session)
  await place(session, 'Oud')
  await notices(session).waitFor()
  const text = await notices(session).innerText()
  assert.ok(text.includes('oak-that-left') && text.includes('front-that-left'), text)
  await session.shot('saved-unknown-material')
  const [cabinet] = (await saveTo(session, world.file('Oud.mebo'), 'Oud')).scene.cabinets
  assert.deepEqual([cabinet.design.spec.carcassMaterialId, cabinet.frontMaterialId], ['oak-that-left', 'front-that-left'])
}

export async function savedPiecesManyLanguages(world) {
  const long = 'Inbouwkast slaapkamer tweede verdieping met schuine wand'
  const names = (index) => (index === 1 ? long : index === 2 ? 'W'.repeat(60) : `Kast ${index + 1}`)
  seed(
    world,
    Array.from({ length: 200 }, (_, index) => {
      const [width, height] = [[1800, 2400], [4000, 400], [300, 2600], [1200, 720]][index % 4]
      return {
        name: names(index),
        design: bookcase(names(index), width, height, 2 + (index % 2) + (height > 2000 ? 2 : 0)),
        frontMaterialId: index % 3 === 0 ? 'front-oak-18' : null
      }
    })
  )
  const session = await world.open()
  const { page } = session
  await setContentSize(session, NARROW)
  for (const [language, words] of Object.entries(WORDS)) {
    await page.getByRole('button', { name: language, exact: true }).click()
    await page.locator('.steps__step').nth(1).click()
    await page.locator('.catalogue .tile').last().click()
    await expectTidy(session, `starters ${language}`)
    await session.shot(`saved-starters-${language.toLowerCase()}`)
    await listButton(session, words).click()
    await poll(() => rows(session).count(), (count) => count === 200, '200 rows')
    await expectTidy(session, `list ${language}`, { scrolls: true })
    await session.shot(`saved-list-${language.toLowerCase()}`)
    await button(session, `${words.remove}: Kast 1`).click()
    await removed(session).waitFor()
    await expectTidy(session, `deleted ${language}`, { scrolls: true })
    await session.shot(`saved-deleted-${language.toLowerCase()}`)
    await removed(session).getByRole('button', { name: words.undo }).click()
    await poll(() => rows(session).count(), (count) => count === 200, '200 rows again')
    await button(session, `${words.remove}: ${'W'.repeat(60)}`).click()
    await removed(session).waitFor()
    await expectTidy(session, `long name deleted ${language}`, { scrolls: true })
    const [notice, text] = [await removed(session).boundingBox(), await removed(session).locator('p').boundingBox()]
    assert.ok(text.x + text.width <= notice.x + notice.width, `the name leaves the notice in ${language}`)
    assert.equal(await removed(session).evaluate((box) => box.scrollWidth > box.clientWidth), false)
    await session.shot(`saved-deleted-long-${language.toLowerCase()}`)
    await removed(session).getByRole('button', { name: words.undo }).click()
    await poll(() => rows(session).count(), (count) => count === 200, '200 rows after the long name')
    await button(session, words.back).click()
    await button(session, words.back).click()
  }
  await page.locator('.catalogue .tile').last().click()
  await listButton(session, WORDS.RO).click()
  const slowest = await page.locator('.column').evaluate(async (column) => {
    let worst = 0
    let last = await new Promise(requestAnimationFrame)
    for (let step = 0; step < 90; step += 1) {
      column.scrollTop += 260
      const now = await new Promise(requestAnimationFrame)
      worst = Math.max(worst, now - last)
      last = now
    }
    return worst
  })
  console.log(`slowest frame while scrolling 200 pieces: ${Math.round(slowest)} ms`)
  assert.ok(slowest < 250, `a frame took ${slowest} ms`)
  assert.ok((await page.locator('.saved-piece__drawing > svg').count()) > 100)
  await still(session)
  await session.shot('saved-list-scrolled')
}
