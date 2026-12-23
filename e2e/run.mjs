import { rmSync } from 'node:fs'
import { root, removeDir, screenshotDir } from './harness.mjs'
import { createWorld } from './world.mjs'
import * as fields from './scenarios/fields.mjs'
import * as recovery from './scenarios/recovery.mjs'
import * as designs from './scenarios/designs.mjs'
import * as drawing from './scenarios/drawing.mjs'
import * as texts from './scenarios/texts.mjs'
import * as layout from './scenarios/layout.mjs'
import * as kitchen from './scenarios/kitchen.mjs'
import * as views from './scenarios/views.mjs'
import * as compartments from './scenarios/compartments.mjs'
import * as cutlist from './scenarios/cutlist.mjs'
import * as placement from './scenarios/placement.mjs'
import * as widths from './scenarios/widths.mjs'
import * as arrows from './scenarios/arrows.mjs'
import * as doors from './scenarios/doors.mjs'
import * as savedPieces from './scenarios/savedPieces.mjs'

const scenarios = { ...fields, ...recovery, ...designs, ...drawing, ...texts, ...layout, ...kitchen, ...views, ...compartments, ...cutlist, ...placement, ...widths, ...arrows, ...doors, ...savedPieces }
const wanted = process.argv.slice(2)
const unknown = wanted.filter((name) => !(name in scenarios))
if (unknown.length > 0) {
  console.error(`unknown scenario: ${unknown.join(', ')}; choose from ${Object.keys(scenarios).join(', ')}`)
  process.exit(2)
}

const names = wanted.length > 0 ? wanted : Object.keys(scenarios)
const queue = [...names]
const failed = []
const removals = []
const begun = Date.now()
if (wanted.length === 0) {
  rmSync(screenshotDir, { recursive: true, force: true })
}

const SCENARIO_LIMIT_MS = 90_000

function withinLimit(running) {
  let timer
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no result within ${SCENARIO_LIMIT_MS / 1000} s`)), SCENARIO_LIMIT_MS)
  })
  return Promise.race([running, limit]).finally(() => clearTimeout(timer))
}

async function work() {
  for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
    const world = createWorld(name)
    const started = Date.now()
    try {
      await withinLimit(scenarios[name](world))
      const errors = world.errors()
      if (errors.length > 0) {
        throw new Error(`console or page errors:\n${errors.join('\n')}`)
      }
      console.log(`PASS ${name} (${Date.now() - started} ms)`)
    } catch (error) {
      failed.push(name)
      console.log(`FAIL ${name}: ${error.stack}`)
      for (const line of world.errors()) {
        console.log(`     ${line}`)
      }
      await Promise.race([world.shotOfFailure(), new Promise((done) => setTimeout(done, 5000))])
    } finally {
      await world.stop()
      removals.push(removeDir(world.dir))
    }
  }
}

const workers = Number(process.env.E2E_WORKERS ?? 4)
await Promise.all(Array.from({ length: workers }, work))
await Promise.all(removals)
console.log(`${names.length - failed.length} of ${names.length} scenarios passed in ${Math.round((Date.now() - begun) / 1000)} s`)
console.log(`screenshots: ${screenshotDir} (app: ${root})`)
process.exit(failed.length === 0 ? 0 : 1)
