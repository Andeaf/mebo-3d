import type { QuoteVersion } from '@core/customerQuote/types'
import type { ExportFailure, ExportResult } from '../../../preload/api'

export interface FinishedPdf {
  readonly key: string
  readonly version: QuoteVersion
}

export type MadeFailure =
  | { readonly status: 'blocked' }
  | { readonly status: 'changed' }
  | { readonly status: 'render-failed'; readonly message: string }

export type Made<P extends FinishedPdf> = { readonly status: 'made'; readonly pdf: P } | MadeFailure

export type SaveOutcome =
  | { readonly status: 'saved'; readonly fileName: string; readonly numberKept: boolean }
  | { readonly status: 'no-file' }
  | { readonly status: 'settings-not-saved' }
  | { readonly status: 'cancelled' }
  | {
      readonly status: 'write-failed'
      readonly reason: ExportFailure
      readonly fileName: string
      readonly message: string
    }
  | { readonly status: 'project-not-saved'; readonly fileName: string }
  | MadeFailure

export interface SaveSteps<P extends FinishedPdf> {
  readonly settingsStored: () => Promise<boolean>
  readonly projectHasFile: () => boolean
  readonly saveProject: () => Promise<boolean>
  readonly make: () => Promise<Made<P>>
  readonly writePdf: (pdf: P) => Promise<ExportResult>
  readonly record: (pdf: P) => void
  readonly keepNumber: (pdf: P) => Promise<boolean>
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const succeeded = async (step: () => Promise<boolean>): Promise<boolean> => {
  try {
    return await step()
  } catch {
    return false
  }
}

async function written<P extends FinishedPdf>(steps: SaveSteps<P>, pdf: P): Promise<ExportResult> {
  try {
    return await steps.writePdf(pdf)
  } catch (error) {
    return { status: 'failed', reason: 'write', fileName: '', message: messageOf(error) }
  }
}

export async function saveInOrder<P extends FinishedPdf>(steps: SaveSteps<P>): Promise<SaveOutcome> {
  if (!(await succeeded(steps.settingsStored))) {
    return { status: 'settings-not-saved' }
  }
  if (!steps.projectHasFile() && !(await succeeded(steps.saveProject))) {
    return { status: 'no-file' }
  }
  const made = await steps.make()
  if (made.status !== 'made') {
    return made
  }
  const { pdf } = made
  const result = await written(steps, pdf)
  if (result.status === 'cancelled') {
    return result
  }
  if (result.status === 'failed') {
    const { reason, fileName, message } = result
    return { status: 'write-failed', reason, fileName, message }
  }
  steps.record(pdf)
  const numberKept = await succeeded(() => steps.keepNumber(pdf))
  const { fileName } = result
  return (await succeeded(steps.saveProject))
    ? { status: 'saved', fileName, numberKept }
    : { status: 'project-not-saved', fileName }
}
