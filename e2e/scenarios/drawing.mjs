import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { addItem, expectTitle, sleep } from '../world.mjs'

const EIGHT = fileURLToPath(new URL('../fixtures/eight-cabinets.mebo', import.meta.url))
const FRAMES = 30
const MAX_PER_FRAME = 100
const MAX_PER_EXTRA_CABINET = 6

const countDraws = (page) =>
  page.evaluate(() => {
    window.__draws = 0
    const gl = WebGL2RenderingContext.prototype
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const original = gl[name]
      gl[name] = function (...args) {
        window.__draws += 1
        return original.apply(this, args)
      }
    }
  })

const drawsPerFrame = (page, button) =>
  page.evaluate(
    ([count, label]) =>
      new Promise((done) => {
        const draws = []
        let last = window.__draws
        const step = () => {
          draws.push(window.__draws - last)
          last = window.__draws
          if (draws.length < count) {
            requestAnimationFrame(step)
          } else {
            done(draws)
          }
        }
        if (label !== null) {
          ;[...document.querySelectorAll('button')].find((candidate) => candidate.textContent === label).click()
        }
        requestAnimationFrame(step)
      }),
    [FRAMES, button]
  )

async function heaviestFrame(page) {
  const opened = Math.max(...(await drawsPerFrame(page, 'Deuren openen')))
  const closed = Math.max(...(await drawsPerFrame(page, 'Deuren sluiten')))
  return Math.max(opened, closed)
}

async function assertIdle(page, what) {
  await sleep(1500)
  const draws = (await drawsPerFrame(page, null)).reduce((sum, count) => sum + count, 0)
  assert.equal(draws, 0, `${draws} draw calls in ${FRAMES} idle frames ${what}`)
}

export async function drawCalls(world) {
  const session = await world.open({ file: EIGHT })
  const { page } = session
  await expectTitle(session, 'eight-cabinets')
  await countDraws(page)
  await assertIdle(page, 'after loading')
  const eight = await heaviestFrame(page)
  await assertIdle(page, 'after the doors')
  await addItem(session, 'Onderkast')
  await assertIdle(page, 'with a cabinet selected')
  const nine = await heaviestFrame(page)
  await assertIdle(page, 'at the end')
  console.log(`     draw calls per drawn frame: ${eight} with eight cabinets, ${nine} with nine; idle 0`)
  assert.ok(eight > 0, 'no frame was drawn')
  assert.ok(eight <= MAX_PER_FRAME, `${eight} draw calls per frame`)
  assert.ok(nine > eight, 'the ninth cabinet was not drawn')
  assert.ok(nine - eight <= MAX_PER_EXTRA_CABINET, `${nine - eight} draw calls for one more cabinet`)
  await session.shot('eight-cabinets')
}
