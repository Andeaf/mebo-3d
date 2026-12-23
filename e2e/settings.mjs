import { field } from './world.mjs'

export const pricesMenu = (session) =>
  session.app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu().items[2].submenu.items.map(({ label, enabled, type }) => ({ label, enabled, type }))
  )

export async function openSettings(session) {
  await session.app.evaluate(({ Menu }) => {
    const { items } = Menu.getApplicationMenu().items[2].submenu
    items[items.length - 1].click()
  })
  await session.page.locator('#settings-title').waitFor()
}

export async function fillSettings(session, values) {
  for (const [name, value] of Object.entries(values)) {
    await field(session, `settings-${name}`).fill(value)
  }
}

export const SETTINGS_TYPED = {
  name: 'Voorbeeldbedrijf',
  address: 'Voorbeeldstraat 1\n0000 AA Voorbeeldstad',
  email: 'info@voorbeeld.example',
  phone: '000 000 0000',
  kvk: '00000000',
  btwNumber: 'NL000000000B00',
  boardMarkup: '40',
  worktopMarkup: '30',
  hardwareMarkup: '25',
  hourlyRateCents: '50',
  preparationFeeCents: '300'
}
