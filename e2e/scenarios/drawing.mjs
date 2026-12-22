import { fileURLToPath } from 'node:url'
import { expectTitle, sleep } from '../world.mjs'

const EIGHT = fileURLToPath(new URL('../fixtures/eight-cabinets.mebo', import.meta.url))
const FRAMES = 30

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

const drawsIn = (page, frames) =>
  page.evaluate(
    (count) =>
      new Promise((done) => {
        let frame = 0
        const from = window.__draws
        const step = () => (frame++ < count ? requestAnimationFrame(step) : done(window.__draws - from))
        requestAnimationFrame(step)
      }),
    frames
  )

export async function drawCalls(world) {
  const session = await world.open({ file: EIGHT })
  await expectTitle(session, 'eight-cabinets')
  await countDraws(session.page)
  await sleep(1500)
  const idle = await drawsIn(session.page, FRAMES)
  console.log(`     draw calls: ${idle} in ${FRAMES} idle frames (${(idle / FRAMES).toFixed(0)} per frame)`)
  await session.shot('eight-cabinets')
}
