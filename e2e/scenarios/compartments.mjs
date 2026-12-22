import assert from 'node:assert/strict'
import { addItem, field } from '../world.mjs'

export async function starters(world) {
  const session = await world.open()
  const { page } = session
  await addItem(session, 'Maatwerkstuk')
  const tiles = page.locator('.column .tile')
  assert.deepEqual(await tiles.locator('.tile__label').allTextContents(), [
    'Kledingkast',
    'Tv-meubel',
    'Boekenkast',
    'Leeg'
  ])
  await session.shot('starters')
  await tiles.first().click()
  await field(session, 'compartment-widthMm').waitFor()
  assert.equal(await field(session, 'compartment-widthMm').inputValue(), '1800')
  await session.shot('starters-editor')
  await page.getByRole('button', { name: 'Klaar', exact: true }).click()
}
