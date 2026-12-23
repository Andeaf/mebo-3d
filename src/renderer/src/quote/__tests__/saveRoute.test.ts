import { describe, expect, it } from 'vitest'
import { kitchenQuote, kitchenScene, QUOTE_PRICES, FILLED_SETTINGS } from '../../../../core/__tests__/quoteFixtures'
import { quoteOutcome } from '@core/customerQuote/outcome'
import { newVersion } from '@core/customerQuote/versions'
import { quoteNames } from '../quoteNames'
import { saveInOrder, type FinishedPdf, type SaveSteps } from '../saveRoute'

const customer = quoteOutcome(kitchenScene(), QUOTE_PRICES, kitchenQuote(), FILLED_SETTINGS, quoteNames).customer

function pdf(): FinishedPdf {
  if (customer === null) {
    throw new Error('the example gives no quote')
  }
  const stamp = { number: '2026-014', date: '2026-12-23', validDays: 30, savedAt: '2026-12-23T10:00:00.000Z', concept: false }
  return { key: 'k', version: newVersion(kitchenQuote(), customer, kitchenScene(), stamp) }
}

function route(changes: Partial<SaveSteps<FinishedPdf>> = {}): { readonly steps: SaveSteps<FinishedPdf>; readonly log: string[] } {
  const log: string[] = []
  const steps: SaveSteps<FinishedPdf> = {
    settingsStored: async () => true,
    projectHasFile: () => true,
    saveProject: async () => true,
    make: async () => ({ status: 'made', pdf: pdf() }),
    writePdf: async () => ({ status: 'done', fileName: 'Offerte.pdf' }),
    record: () => undefined,
    keepNumber: async () => true,
    ...changes
  }
  const noted = <A extends readonly unknown[], R>(name: string, step: (...args: A) => R) => (...args: A): R => {
    log.push(name)
    return step(...args)
  }
  return {
    log,
    steps: {
      settingsStored: steps.settingsStored,
      projectHasFile: steps.projectHasFile,
      saveProject: noted('project', steps.saveProject),
      make: noted('make', steps.make),
      writePdf: noted('pdf', steps.writePdf),
      record: noted('record', steps.record),
      keepNumber: noted('number', steps.keepNumber)
    }
  }
}

const fails = async (): Promise<never> => {
  throw new Error('stuk')
}

describe('settings that were not stored', () => {
  it.each([async () => false, fails])('stop the quote before anything is written', async (settingsStored) => {
    const { steps, log } = route({ settingsStored })
    expect(await saveInOrder(steps)).toEqual({ status: 'settings-not-saved' })
    expect(log).toEqual([])
  })
})

describe('saving a quote', () => {
  it('writes the PDF first, then the version, the number and the project', async () => {
    const { steps, log } = route()
    expect(await saveInOrder(steps)).toEqual({ status: 'saved', fileName: 'Offerte.pdf', numberKept: true })
    expect(log).toEqual(['make', 'pdf', 'record', 'number', 'project'])
  })

  it('asks for the place of a new project before anything else', async () => {
    const { steps, log } = route({ projectHasFile: () => false })
    expect(await saveInOrder(steps)).toMatchObject({ status: 'saved' })
    expect(log).toEqual(['project', 'make', 'pdf', 'record', 'number', 'project'])
  })

  it.each([['cancelled', async () => false], ['broken', fails]])('stops when saving the new project is %s', async (_what, saveProject) => {
    const { steps, log } = route({ projectHasFile: () => false, saveProject })
    expect(await saveInOrder(steps)).toEqual({ status: 'no-file' })
    expect(log).toEqual(['project'])
  })

  it.each([
    { status: 'blocked' } as const,
    { status: 'changed' } as const,
    { status: 'render-failed', message: 'geen beeld' } as const
  ])('writes nothing when making the PDF ends in $status', async (failure) => {
    const { steps, log } = route({ make: async () => failure })
    expect(await saveInOrder(steps)).toEqual(failure)
    expect(log).toEqual(['make'])
  })

  it('leaves the project as it was when the PDF is cancelled', async () => {
    const { steps, log } = route({ writePdf: async () => ({ status: 'cancelled' }) })
    expect(await saveInOrder(steps)).toEqual({ status: 'cancelled' })
    expect(log).toEqual(['make', 'pdf'])
  })

  it('leaves the project as it was when the PDF cannot be written', async () => {
    const failed = { status: 'failed', reason: 'locked', fileName: 'Offerte.pdf', message: 'EBUSY' } as const
    const { steps, log } = route({ writePdf: async () => failed })
    expect(await saveInOrder(steps)).toEqual({ ...failed, status: 'write-failed' })
    expect(log).toEqual(['make', 'pdf'])
    const thrown = route({ writePdf: fails })
    expect(await saveInOrder(thrown.steps)).toMatchObject({ status: 'write-failed', message: 'stuk' })
    expect(thrown.log).toEqual(['make', 'pdf'])
  })

  it.each([['fails', async () => false], ['breaks', fails]])('says so when only the project %s', async (_what, saveProject) => {
    const { steps, log } = route({ saveProject })
    expect(await saveInOrder(steps)).toEqual({ status: 'project-not-saved', fileName: 'Offerte.pdf' })
    expect(log).toEqual(['make', 'pdf', 'record', 'number', 'project'])
  })

  it.each([['is refused', async () => false], ['breaks', fails]])('still saves the project when the number %s', async (_what, keepNumber) => {
    const { steps, log } = route({ keepNumber })
    expect(await saveInOrder(steps)).toEqual({ status: 'saved', fileName: 'Offerte.pdf', numberKept: false })
    expect(log.at(-1)).toBe('project')
  })
})
