import assert from 'node:assert/strict'
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { copyApp, poll, screenshotDir } from '../harness.mjs'
import { addItem, goToStep, sleep } from '../world.mjs'

export async function quotePictureAndPreview(world) {
  const appDir = copyApp(join(world.dir, 'app'))
  const assets = join(appDir, 'out', 'renderer', 'assets')
  const bundle = readdirSync(assets).find((name) => name.startsWith('index-') && name.endsWith('.js'))
  appendFileSync(join(assets, bundle), '\n;window.takePicture = () => new Promise((done, failed) => usePictureRequest.setState({ request: { done, failed } }))\n')
  const target = join(world.dir, 'Offerte.pdf')
  const session = await world.open({ appDir, answers: { save: [target] } })
  await addItem(session, 'Ladekast')
  await addItem(session, 'Bovenkast')
  await goToStep(session, 'price')
  const picture = await session.page.evaluate(() => window.takePicture())
  assert.ok(picture.length > 20_000, `a picture of ${picture.length} characters`)
  mkdirSync(screenshotDir, { recursive: true })
  writeFileSync(join(screenshotDir, 'quote-proof-picture.jpg'), Buffer.from(picture.split(',')[1], 'base64'))

  await session.page.evaluate(async (source) => {
    const { key, url } = await window.api.renderQuote(`<title>Offerte</title><h1>Voorbeeld</h1><img src="${source}" width="600">`)
    const frame = document.createElement('iframe')
    frame.src = `${url}#toolbar=0&navpanes=0`
    frame.style.cssText = 'position:fixed;left:300px;top:80px;width:700px;height:500px;z-index:99'
    window.addEventListener('blur', () => setTimeout(() => document.activeElement === frame && frame.blur()))
    window.quoteKey = key
    document.body.append(frame)
  }, picture)
  const frames = () =>
    session.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].webContents.mainFrame.framesInSubtree.map((frame) => frame.url)
    )
  await poll(frames, (urls) => urls.length === 4, 'the PDF viewer')
  await sleep(1500)
  await session.shot('quote-proof-preview')
  await session.page.mouse.click(600, 300)
  await poll(() => session.page.evaluate(() => document.activeElement.tagName), (tag) => tag === 'BODY', 'the focus back in the app')
  const saved = await session.page.evaluate(() =>
    window.api.saveQuote({ key: window.quoteKey, suggestedName: 'Offerte', filterName: 'PDF' })
  )
  assert.deepEqual(saved, { status: 'done', fileName: 'Offerte.pdf' })
  assert.equal(readFileSync(target).subarray(0, 5).toString('latin1'), '%PDF-')
}
