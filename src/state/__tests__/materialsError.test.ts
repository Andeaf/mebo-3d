import { beforeEach, describe, expect, it } from 'vitest'
import { JsonMaterialRepository } from '@core/repository/MaterialRepository'
import { useAppStore } from '@state/store'

const list = (price: string): string =>
  `{ "materials": [\n{ "id": "a", "name": "A", "category": "board", "priceUnit": "m2",\n"pricePerUnitEur": ${price} }\n] }`

const load = (read: () => Promise<string>): Promise<void> =>
  useAppStore.getState().loadMaterials(new JsonMaterialRepository(read))

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true)
})

describe('loadMaterials', () => {
  it('keeps the typed problem, drops the prices, and recovers on a reload', async () => {
    await load(async () => list('14.50'))
    expect(useAppStore.getState().priceDb?.materials).toHaveLength(1)

    await load(async () => list('14,50'))
    expect(useAppStore.getState()).toMatchObject({
      priceDb: null,
      materialsState: 'error',
      materialsError: { kind: 'decimal-comma', line: 3, found: '14,50', suggestion: '14.50' }
    })

    await load(async () => list('14.50'))
    expect(useAppStore.getState()).toMatchObject({ materialsState: 'ready', materialsError: null })
    expect(useAppStore.getState().priceDb?.materials).toHaveLength(1)
  })

  it('invalid JSON is its own problem; any other failure keeps its text', async () => {
    await load(async () => '{')
    expect(useAppStore.getState().materialsError).toEqual({ kind: 'invalid-json' })

    await load(async () => '{}')
    expect(useAppStore.getState().materialsError).toEqual({
      kind: 'other',
      detail: 'price database must be an object with a "materials" array'
    })

    await load(() => Promise.reject(new Error('ENOENT')))
    expect(useAppStore.getState().materialsError).toEqual({ kind: 'other', detail: 'ENOENT' })
  })
})
