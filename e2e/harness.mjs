import { cpSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron } from 'playwright-core'

const here = dirname(fileURLToPath(import.meta.url))
export const root = resolve(here, '..')
export const screenshotDir = join(here, 'screenshots')
const electronPath = createRequire(import.meta.url)('electron')

export function tempDir() {
  return mkdtempSync(join(tmpdir(), 'mebo-e2e-'))
}

export async function removeDir(dir) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rm(dir, { recursive: true, force: true })
      return
    } catch (error) {
      if (attempt === 20) {
        console.warn(`could not remove ${dir}: ${error.message}`)
        return
      }
      await new Promise((done) => setTimeout(done, 250))
    }
  }
}

export async function poll(read, accept, what, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await read()
    if (accept(value)) {
      return value
    }
    if (Date.now() > deadline) {
      throw new Error(`timed out waiting for ${what}; last value: ${JSON.stringify(value)}`)
    }
    await new Promise((done) => setTimeout(done, 50))
  }
}

function released(userData) {
  return poll(async () => existsSync(join(userData, 'lockfile')), (held) => !held, 'the user-data-dir to be released')
}

export function copyApp(target) {
  for (const part of ['out', 'data', 'package.json']) {
    cpSync(join(root, part), join(target, part), { recursive: true })
  }
  return target
}

export async function launch({ userData, file, answers = {}, extraArgs = [], appDir = root }) {
  if (!existsSync(join(root, 'out', 'main', 'index.js'))) {
    throw new Error('out/main/index.js is missing; run npx electron-vite build first')
  }
  const env = { ...process.env, MEBO_E2E_USER_DATA: userData, MEBO_E2E_ANSWERS: JSON.stringify(answers) }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_RENDERER_URL
  const app = await _electron.launch({
    executablePath: electronPath,
    args: [
      ...extraArgs,
      ...(process.platform === 'linux' ? ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
      '--disable-features=CalculateNativeWinOcclusion',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      '-r',
      join(here, 'stub.cjs'),
      `--user-data-dir=${userData}`,
      appDir,
      ...(file === undefined ? [] : [file])
    ],
    env,
    cwd: root
  })
  const errors = []
  const watch = (page) => {
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(`console: ${message.text()}`)
      }
    })
    page.on('pageerror', (error) => errors.push(`page: ${error.stack ?? error.message}`))
  }
  app.on('window', watch)
  app.windows().forEach(watch)
  const page = await app.firstWindow()
  await page.waitForSelector('canvas')
  await poll(
    async () => (await page.locator('canvas').boundingBox())?.width ?? 0,
    (width) => width > 500,
    'the 3D view to take its size'
  )
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 100))))
  )
  const exited = new Promise((done) => app.process().once('exit', done)).then(() => released(userData))
  const session = {
    app,
    page,
    errors,
    exited,
    answer: (kind, ...values) =>
      app.evaluate((_electron, [k, v]) => {
        const { answers: queues } = globalThis.__mebo
        queues[k] = [...(queues[k] ?? []), ...v]
      }, [kind, values]),
    calls: () => app.evaluate(() => globalThis.__mebo.calls),
    release: (response) => app.evaluate((_electron, r) => globalThis.__mebo.release(r), response),
    menu: (accelerator) =>
      app.evaluate(({ Menu }, wanted) => {
        const items = Menu.getApplicationMenu().items.flatMap((item) => item.submenu?.items ?? [])
        items.find((item) => item.accelerator === wanted).click()
      }, accelerator),
    closeWindow: () =>
      app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.close()
      }),
    shot: async (name) => {
      mkdirSync(screenshotDir, { recursive: true })
      await page.screenshot({ path: join(screenshotDir, `${name}.png`) })
    },
    kill: async () => {
      const helpers = await app
        .evaluate((electron) => electron.app.getAppMetrics().map((metric) => metric.pid))
        .catch(() => [])
      app.process().kill('SIGKILL')
      for (const pid of helpers) {
        try {
          process.kill(pid, 'SIGKILL')
        } catch {
          continue
        }
      }
      await exited
    }
  }
  return session
}

export async function selectedCabinet(page) {
  const readout = page.locator('.readout__row').last()
  return (await readout.count()) === 0 ? null : readout.innerText()
}

