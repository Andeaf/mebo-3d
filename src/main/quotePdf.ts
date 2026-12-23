import { ipcMain, protocol, shell, type WebContents } from 'electron'
import type { ExportResult, QuotePdfResult, QuoteSaveRequest } from '../preload/api'
import { savePdfFile } from './export'
import { messageOf, requireText, EXPORT_MAX_CONTENT_LENGTH } from './exportFiles'
import { renderPdf } from './exportPdf'

export const QUOTE_SCHEME = 'mebo-quote'
const PREVIEW_HOST = 'preview'
const MAX_LABEL_LENGTH = 1000

interface FinishedPdf {
  readonly key: string
  readonly bytes: Uint8Array<ArrayBuffer>
}

let finished: FinishedPdf | null = null
let count = 0
let savedPath: string | null = null

export function registerQuoteScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: QUOTE_SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }
  ])
}

export function keepPreviewInTheApp(contents: WebContents): void {
  contents.on('before-input-event', (event, input) => {
    if ((input.control || input.meta) && input.key.toLowerCase() === 'p') {
      event.preventDefault()
    }
  })
}

async function render(raw: unknown): Promise<QuotePdfResult> {
  try {
    const html = requireText({ html: raw }, 'html', EXPORT_MAX_CONTENT_LENGTH)
    const bytes = new Uint8Array(await renderPdf(html, { pictures: true }))
    count += 1
    finished = { key: `${Date.now()}-${count}`, bytes }
    return { status: 'ready', key: finished.key, url: `${QUOTE_SCHEME}://${PREVIEW_HOST}/${finished.key}.pdf` }
  } catch (error) {
    return { status: 'failed', message: messageOf(error) }
  }
}

function parseSaveRequest(raw: unknown): QuoteSaveRequest {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('quote: the request must be an object')
  }
  return {
    key: requireText(raw, 'key', MAX_LABEL_LENGTH),
    suggestedName: requireText(raw, 'suggestedName', MAX_LABEL_LENGTH),
    filterName: requireText(raw, 'filterName', MAX_LABEL_LENGTH)
  }
}

export function registerQuoteIpc(documentsDir: () => string): void {
  protocol.handle(QUOTE_SCHEME, ({ url }) =>
    finished !== null && new URL(url).pathname === `/${finished.key}.pdf`
      ? new Response(finished.bytes, {
          headers: { 'content-type': 'application/pdf', 'cache-control': 'no-store' }
        })
      : new Response(null, { status: 404 })
  )
  ipcMain.handle('quote:render', (_event, raw: unknown) => render(raw))
  ipcMain.handle('quote:save', async (event, raw: unknown): Promise<ExportResult> => {
    try {
      const { key, suggestedName, filterName } = parseSaveRequest(raw)
      if (finished === null || finished.key !== key) {
        throw new Error('the quote was made again in the meantime')
      }
      const { result, path } = await savePdfFile(event, { suggestedName, filterName }, documentsDir, finished.bytes)
      savedPath = result.status === 'done' ? path : savedPath
      return result
    } catch (error) {
      return { status: 'failed', reason: 'render', fileName: '', message: messageOf(error) }
    }
  })
  ipcMain.handle('quote:open-saved', async (): Promise<string> =>
    savedPath === null ? 'no saved quote' : shell.openPath(savedPath)
  )
}
