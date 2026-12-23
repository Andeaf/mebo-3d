import assert from 'node:assert/strict'
import { poll } from './harness.mjs'
import { field, goToStep, sleep, total } from './world.mjs'

export const button = (session, name, area = '.app') =>
  session.page.locator(area).getByRole('button', { name, exact: true })
export const group = (session, name) => session.page.getByRole('group', { name, exact: true })
export const choice = (session, label, name) => group(session, label).getByRole('button', { name, exact: true })
export const part = (session, number) => session.page.locator('.front-picture__part').nth(number - 1)
export const sizeTag = (session, id) => session.page.locator(`[data-size="${id}"]`)

export async function amount(session, wanted) {
  await poll(
    async () => Number((await total(session)).replace(/[^\d,]/g, '').replace(',', '.')),
    (value) => value === wanted,
    `a total of ${wanted}`
  )
}

export function counted(session) {
  const actions = []
  return {
    actions,
    click: async (locator, options) => {
      actions.push(`click ${locator}`)
      await locator.click(options)
    },
    type: async (locator, value) => {
      actions.push(`type ${value} in ${locator}`)
      await locator.click()
      await session.page.keyboard.type(String(value))
      await session.page.keyboard.press('Enter')
      assert.equal(await locator.inputValue(), String(value))
    }
  }
}

export async function openStarters(session, click = (locator) => locator.click()) {
  await goToStep(session, 'cabinets')
  await click(button(session, 'Maatwerkstuk', '.catalogue'))
}

export const pieceView = (session, name) => session.page.locator('.piece-bar__views').getByRole('button', { name, exact: true })

export async function expectView(session, name) {
  await session.page.locator('.piece-bar').waitFor()
  assert.equal(await pieceView(session, name).getAttribute('aria-pressed'), 'true', `the piece is shown in ${name}`)
}

export async function startWith(session, starter, remembered = '2D') {
  await openStarters(session)
  await button(session, new RegExp(`^${starter}`), '.starters').click()
  await expectView(session, remembered)
  if (remembered !== '2D') {
    await pieceView(session, '2D').click()
  }
  await session.page.locator('.front-picture__part').first().waitFor()
}

export async function selectedNumbers(session) {
  const pressed = await session.page
    .locator('.front-picture__part')
    .evaluateAll((parts) => parts.map((element) => element.getAttribute('aria-pressed') === 'true'))
  return pressed.flatMap((on, index) => (on ? [index + 1] : []))
}

export async function still(session) {
  await session.page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 150))))
  )
}

export async function labelIn3D(session, id) {
  const { page } = session
  await still(session)
  const box = await page.locator(`.part-number--3d[data-compartment="${id}"]`).boundingBox()
  return [box.x + box.width / 2, box.y + box.height / 2]
}

export async function setContentSize(session, [width, height]) {
  const asked = [width, height]
  await poll(
    async () => {
      await session.app.evaluate(({ BrowserWindow }, size) => {
        const [window] = BrowserWindow.getAllWindows()
        window.setMinimumSize(400, 400)
        window.setContentSize(...size)
      }, asked)
      await sleep(300)
      const shown = await session.page.evaluate(() => [window.innerWidth, window.innerHeight])
      asked[0] += width - shown[0]
      asked[1] += height - shown[1]
      return shown
    },
    ([w, h]) => Math.abs(w - width) <= 2 && Math.abs(h - height) <= 2,
    `the window to be ${width} x ${height}`
  )
}

export async function expectTidy(session, what, { scrolls = false } = {}) {
  await still(session)
  const found = await session.page.evaluate((mayScroll) => {
    const faults = []
    const all = (selector) => [...document.querySelectorAll(selector)].filter((one) => one.getClientRects().length > 0)
    const text = (element) => (element.textContent || element.getAttribute('aria-label') || element.id).slice(0, 40)
    const inside = (selector, area) => {
      const outer = document.querySelector(area)?.getBoundingClientRect()
      if (outer === undefined) {
        return
      }
      for (const element of all(selector).filter((one) => one.closest('dialog') === null)) {
        const box = element.getBoundingClientRect()
        const wide = box.left >= outer.left - 0.5 && box.right <= outer.right + 0.5
        const high = box.top >= outer.top - 0.5 && box.bottom <= outer.bottom + 0.5
        if (!wide || !(high || (mayScroll && area === '.column'))) {
          faults.push(`"${text(element)}" sticks out of ${area}`)
        }
      }
    }
    const holds = (selector) => {
      for (const element of all(selector)) {
        if (element.scrollWidth > element.clientWidth + 1) {
          faults.push(`${selector} "${text(element)}" is too narrow for its text`)
        }
        if (!(mayScroll && element.matches('.column')) && element.scrollHeight > element.clientHeight + 1) {
          faults.push(`${selector} "${text(element)}" is too low for its content`)
        }
      }
    }
    const apart = (selector) => {
      const boxes = all(selector).map((element) => [element, element.getBoundingClientRect()])
      boxes.forEach(([element, a], index) => {
        for (const [other, b] of boxes.slice(index + 1)) {
          if (
            a.left < b.right - 0.5 &&
            b.left < a.right - 0.5 &&
            a.top < b.bottom - 0.5 &&
            b.top < a.bottom - 0.5
          ) {
            faults.push(`"${text(element)}" covers "${text(other)}"`)
          }
        }
      })
    }
    holds('.column, .column button, .piece-bar button, .piece-bar__name, .step__title, .tile, .dialog, .dialog button')
    inside('.column button, .column input, .column select', '.column')
    inside('.piece-bar > *', '.piece-bar')
    inside('.size-tag', '.front-picture')
    inside('.notices > *', '.stage')
    apart('.size-tag')
    apart('.piece-bar > *')
    apart('.part-panel__row > *, .part-panel__head > *')
    return faults
  }, scrolls)
  assert.deepEqual(found, [], what)
}
