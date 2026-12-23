import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { poll, screenshotDir } from '../harness.mjs'
import { pdfPages } from '../pdfText.mjs'
import { addItem, addPanelPiece, expectTitle, field, goToStep, setPlinth, setRoom, sleep, total } from '../world.mjs'

const EIGHT = fileURLToPath(new URL('../fixtures/eight-cabinets.mebo', import.meta.url))
const PROJECT = 'Keuken Jansen & Zn'
const PIECE = '<b>Nis</b>'
const UNCONFIRMED = 'Maten nog niet bevestigd voor het zagen.'
const HEADER = [
  'Kast',
  'Onderdeel',
  'Aantal',
  'Lengte (mm)',
  'Breedte (mm)',
  'Dikte (mm)',
  'Materiaal',
  'Kantenband'
]

const button = (session, name) => session.page.locator('.price-stage').getByRole('button', { name, exact: true })
const status = (session) => session.page.locator('.price-stage__status')
const notice = (session) => session.page.locator('.notice__text')
const flat = (text) => text.replace(/[\s\u00A0]+/g, ' ')
const today = () => new Intl.DateTimeFormat('nl-NL', { dateStyle: 'long' }).format(new Date())

async function openCutList(session) {
  await goToStep(session, 'price')
  await button(session, 'Zaaglijst').click()
  await session.page.locator('.cutlist__table--parts').waitFor()
}

const tableOnScreen = (session, id) =>
  session.page
    .locator(`.cutlist__table--${id} tbody tr`)
    .evaluateAll((rows) => rows.map((row) => [...row.cells].map((cell) => cell.textContent)))

async function save(session, name, path) {
  await session.answer('save', path)
  await button(session, name).click()
  await poll(() => status(session).textContent(), (text) => text.startsWith('Opgeslagen:'), `${name} to finish`)
}

function csvRows(path) {
  const text = readFileSync(path, 'utf-8')
  assert.equal(text[0], '\uFEFF')
  assert.ok(text.endsWith('\r\n'))
  assert.equal(text.replaceAll('\r\n', '').includes('\n'), false)
  return text
    .slice(1)
    .split('\r\n')
    .map((line) =>
      [...line.matchAll(/(?:^|;)(?:"((?:[^"]|"")*)"|([^;]*))/g)].map(([, quoted, plain]) =>
        quoted === undefined ? plain : quoted.replaceAll('""', '"')
      )
    )
}

function holdOpen(path) {
  const script = `$f=[IO.File]::Open('${path}','Open','Read','Read'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()`
  const holder = spawn('powershell', ['-NoProfile', '-Command', script])
  const closed = new Promise((done) => holder.once('exit', done))
  return new Promise((done) =>
    holder.stdout.once('data', () =>
      done(() => {
        holder.stdin.end('\n')
        return closed
      })
    )
  )
}

const showsPrice = (text) => text.includes('€') || /prijs/i.test(text)
const readsWithoutPrice = (text, drawn) => !text.includes('\uFFFD') && !showsPrice(text) && !showsPrice(drawn)

function pdfWith(content) {
  const cmap = 'beginbfchar <0001> <0032> <0002> <004C> <0003> <20AC> endbfchar'
  const stream = (text) => `<</Length ${text.length}>> stream\n${text}\nendstream`
  const objects = [
    '<</Type /Catalog /Pages 2 0 R>>',
    '<</Type /Pages /Kids [3 0 R]>>',
    '<</Type /Page /Contents 4 0 R /Resources <</Font <</F1 5 0 R>>>>>>',
    stream(content),
    '<</Type /Font /Subtype /Type0 /ToUnicode 6 0 R>>',
    stream(cmap)
  ]
  return Buffer.from(objects.map((object, index) => `\n${index + 1} 0 obj\n${object}\nendobj`).join(''), 'latin1')
}

export async function pdfReader() {
  const read = (shown, options) => pdfPages(pdfWith(`BT /F1 9 Tf ${shown} ET`), options)[0].trim()
  const accepted = (shown) => readsWithoutPrice(read(shown), read(shown, { drawn: true }))
  const span = (text, codes) => `/Span<</ActualText ${text} >> BDC ${codes} Tj EMC`
  assert.equal(read(`<0001> Tj ${span('<FEFF00D7>', '<0009>')} <0002> Tj`), '2×L')
  assert.equal(read(`/P <</MCID 0 >>BDC <0001> Tj ${span('(\\(x\\)\\053)', '<00090009>')} <0002> Tj EMC`), '2(x)+L')
  assert.ok(accepted(`<0001> Tj ${span('<FEFF00D7>', '<0009>')}`))
  for (const shown of [
    '<0003> Tj',
    span('<FEFF20AC>', '<0009>'),
    span('(Prijs)', '<0009>'),
    span('(E)', '<0003>'),
    '<0009> Tj',
    span('()', '<0009>'),
    `/P <</MCID 0 >>BDC <0009> Tj EMC`
  ]) {
    assert.ok(!accepted(shown), shown)
  }
}

export async function cutListExport(world) {
  const project = world.file(`${PROJECT}.mebo`)
  copyFileSync(EIGHT, project)
  const session = await world.open({ file: project })
  const { page } = session
  await expectTitle(session, PROJECT)
  await setPlinth(session, 100)
  await addPanelPiece(session)
  await field(session, 'piece-name').fill(PIECE)
  await field(session, 'piece-name').press('Enter')
  await page.locator('.column--piece').getByRole('button', { name: '+ Zijkant', exact: true }).click()
  await page.keyboard.press('Escape')
  await openCutList(session)
  const amount = await total(session)

  const parts = await tableOnScreen(session, 'parts')
  const heads = await page.locator('.cutlist__table--parts th').allTextContents()
  assert.deepEqual(heads, HEADER)
  assert.ok(parts.some((row) => row[1] === 'Plint'))
  assert.equal(await page.locator('.cutlist__notices p').first().textContent(), UNCONFIRMED)
  await session.shot('cutlist-per-cabinet')

  await save(session, 'PDF opslaan', world.file('lijst'))
  assert.equal(await status(session).textContent(), 'Opgeslagen: lijst.pdf')
  copyFileSync(world.file('lijst.pdf'), join(screenshotDir, 'cutlist-per-cabinet.pdf'))
  const [asked] = (await session.calls()).filter((call) => call.kind === 'save')
  assert.ok(asked.options.defaultPath.endsWith(`${PROJECT} - Zaaglijst.pdf`), asked.options.defaultPath)
  const pages = pdfPages(readFileSync(world.file('lijst.pdf'))).map(flat)
  const drawn = pdfPages(readFileSync(world.file('lijst.pdf')), { drawn: true }).map(flat)
  assert.ok(pages.length > 1, `${pages.length} pages`)
  pages.forEach((text, index) => {
    assert.match(text, new RegExp(`pagina ${index + 1} van ${pages.length}`))
    assert.ok(text.includes(PROJECT) && text.includes(today()), `name and date on page ${index + 1}`)
    assert.ok(readsWithoutPrice(text, drawn[index]), `no price on page ${index + 1}`)
  })
  assert.ok(pages.every((text) => text.includes(UNCONFIRMED)), 'the warning is on every page')
  const whole = pages.join(' ')
  assert.ok(parts.some((row) => row[0] === `#9 ${PIECE}`) && whole.includes(`#9 ${PIECE}`))
  assert.ok(whole.includes('Afgewerkte maten, kantenband inbegrepen. Lengte = nerfrichting.'))
  const lastPart = flat(parts.at(-1).slice(0, 6).join(' '))
  const partPages = pages.slice(0, pages.findLastIndex((text) => text.includes(lastPart)) + 1)
  assert.ok(partPages.length > 1, 'the parts run over more than one page')
  for (const text of partPages) {
    assert.ok(text.includes('Onderdeel') && text.includes('Kantenband'), 'the header row is repeated')
  }
  for (const row of parts) {
    assert.ok(whole.includes(flat(row.slice(1, 6).join(' '))), row.join(' | '))
  }

  await save(session, 'CSV opslaan', world.file('lijst.csv'))
  const csv = csvRows(world.file('lijst.csv'))
  assert.deepEqual(csv[0], HEADER)
  assert.deepEqual(csv.at(-4), [UNCONFIRMED])
  assert.deepEqual(csv.at(-5), [''])
  assert.equal(csv.filter((row) => row.includes(UNCONFIRMED)).length, 1)
  assert.deepEqual(
    csv.slice(1, parts.length + 1),
    parts.map((row) => row.map((cell) => (cell === '–' ? '' : cell)))
  )
  const worktops = await tableOnScreen(session, 'worktops')
  const second = parts.length + 2
  assert.deepEqual(csv[second], ['Kast', 'Lengte (mm)', 'Diepte (mm)', 'Dikte (mm)', 'Materiaal'])
  assert.deepEqual(csv.slice(second + 1, second + 1 + worktops.length), worktops)
  assert.ok(csv.at(-3)[0].startsWith('Afgewerkte maten'))

  await button(session, 'Samengevoegd').click()
  const combined = await tableOnScreen(session, 'parts')
  assert.ok(combined.length < parts.length)
  const pieces = (rows) => rows.reduce((sum, row) => sum + Number(row[2]), 0)
  assert.equal(pieces(combined), pieces(parts))
  await session.shot('cutlist-combined')
  await button(session, 'Afdrukken').click()
  await poll(() => status(session).textContent(), (text) => text.includes('PDF-programma'), 'the print file to open')
  const printed = (await session.calls()).find((call) => call.kind === 'openPath').options
  assert.equal(dirname(printed), join(world.dir, 'temp', 'mebo-3d-print'))
  copyFileSync(printed, join(screenshotDir, 'cutlist-combined.pdf'))
  assert.ok(pdfPages(readFileSync(printed)).join(' ').includes('Onderdelen samengevoegd'))

  assert.equal(await session.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1)
  assert.equal(await total(session), amount)
}

export async function cutListFailures(world) {
  const session = await world.openWithCabinet()
  await openCutList(session)
  const before = readdirSync(world.dir)

  await button(session, 'PDF opslaan').click()
  await poll(() => session.calls(), (calls) => calls.length === 1, 'the save dialog')
  await poll(() => button(session, 'PDF opslaan').isEnabled(), Boolean, 'the buttons to come back')
  assert.equal(await status(session).textContent(), '')
  assert.equal(await notice(session).count(), 0)
  assert.deepEqual(readdirSync(world.dir), before)

  await session.answer('save', world.file(join('weg', 'lijst.csv')))
  await button(session, 'CSV opslaan').click()
  await poll(() => notice(session).allTextContents(), ([text]) => text?.startsWith('De zaaglijst kon niet'), 'the notice')

  await session.answer('openPath', 'Geen programma gevonden')
  await button(session, 'Afdrukken').click()
  await poll(() => notice(session).allTextContents(), ([text]) => text?.endsWith('Geen programma gevonden'), 'the notice')
  await session.shot('cutlist-print-failed')

  writeFileSync(world.file('oud.txt.csv'), 'bewaren')
  await session.answer('save', world.file('oud.txt'))
  const asked = (await session.calls()).filter(({ kind }) => kind === 'save').length
  await button(session, 'CSV opslaan').click()
  await poll(
    async () => (await session.calls()).filter(({ kind }) => kind === 'save').length,
    (count) => count === asked + 2,
    'the save dialog to ask again before replacing a file'
  )
  assert.equal(readFileSync(world.file('oud.txt.csv'), 'utf8'), 'bewaren')

  if (process.platform === 'win32') {
    const path = world.file('lijst.csv')
    await save(session, 'CSV opslaan', path)
    assert.equal(await notice(session).count(), 0)
    const release = await holdOpen(path)
    await session.answer('save', path)
    await button(session, 'CSV opslaan').click()
    await poll(() => notice(session).allTextContents(), ([text]) => text?.startsWith('Niet opgeslagen: lijst.csv'), 'the notice')
    await session.shot('cutlist-file-open')
    await release()
    assert.ok(!existsSync(`${path}.tmp`))
    await save(session, 'CSV opslaan', path)
    assert.equal(await notice(session).count(), 0)
  }
}

const SIZES = { '1280x720': [1266, 657], minimum: [1086, 637] }
const TABS = { NL: 'Zaaglijst', EN: 'Cutting list', RO: 'Listă de debitare' }

async function setContentSize(session, [width, height]) {
  await session.app.evaluate(({ BrowserWindow }, size) => {
    const [window] = BrowserWindow.getAllWindows()
    window.setMinimumSize(400, 400)
    window.setContentSize(...size)
  }, [width, height])
  await poll(
    () => session.page.evaluate(() => [window.innerWidth, window.innerHeight]),
    ([w, h]) => Math.abs(w - width) <= 2 && Math.abs(h - height) <= 2,
    `the window to be ${width} x ${height}`
  )
}

const problems = (page) =>
  page.evaluate(() => {
    const found = []
    const bar = document.querySelector('.price-stage__bar').getBoundingClientRect()
    for (const element of document.querySelectorAll('.price-stage button')) {
      const box = element.getBoundingClientRect()
      if (box.right > bar.right + 0.5 || box.left < bar.left - 0.5 || box.height > 46) {
        found.push(`button "${element.textContent}" does not fit`)
      }
      if (element.scrollWidth > element.clientWidth + 1) {
        found.push(`button "${element.textContent}" is cut off`)
      }
    }
    const list = document.querySelector('.cutlist')
    if (list.scrollWidth > list.clientWidth) {
      found.push('the list is wider than its area')
    }
    for (const cell of document.querySelectorAll('.cutlist th, .cutlist td')) {
      if (cell.scrollWidth > cell.clientWidth + 1) {
        found.push(`cell "${cell.textContent}" is cut off`)
      }
    }
    return found
  })

export async function cutListFits(world) {
  const session = await world.open()
  const { page } = session
  await setRoom(session, 8000, 5000)
  await addItem(session, 'Maatwerkstuk')
  await page.locator('.column .tile').first().click()
  await page.getByRole('button', { name: 'Klaar', exact: true }).click()
  for (const item of ['Onderkast', 'Ladekast', 'Onderkast met lade', 'Spoelkast', 'Vaatwasser', 'Bovenkast']) {
    await addItem(session, item)
  }
  await openCutList(session)
  for (const [name, size] of Object.entries(SIZES)) {
    await setContentSize(session, size)
    for (const [language, tab] of Object.entries(TABS)) {
      await page.getByRole('button', { name: language, exact: true }).click()
      await button(session, tab).waitFor()
      const views = page.locator('.cutlist__head .segmented__option')
      for (const index of [0, 1]) {
        await views.nth(index).click()
        await sleep(50)
        const tag = `cutlist-${name}-${language.toLowerCase()}-${index === 0 ? 'cabinets' : 'combined'}`
        await session.shot(tag)
        assert.deepEqual(await problems(page), [], tag)
      }
      await page.locator('.cutlist').evaluate((list) => list.scrollTo(0, list.scrollHeight))
      await session.shot(`cutlist-${name}-${language.toLowerCase()}-end`)
      await page.locator('.cutlist').evaluate((list) => list.scrollTo(0, 0))
      await views.nth(0).click()
    }
  }
}
