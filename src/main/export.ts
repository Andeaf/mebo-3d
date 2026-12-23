import { existsSync } from 'node:fs'
import {
  app,
  dialog,
  ipcMain,
  shell,
  BrowserWindow,
  type IpcMainInvokeEvent,
  type SaveDialogReturnValue
} from 'electron'
import { basename, dirname, join } from 'node:path'
import type { ExportRequest, ExportResult } from '../preload/api'
import {
  messageOf,
  parseExportRequest,
  removeOldPrintFiles,
  safeFileName,
  withExtension,
  writeExport,
  writePrintFile,
  type ExportExtension
} from './exportFiles'
import { renderPdf } from './exportPdf'

let lastFolder: string | null = null

function printFolder(): string {
  return join(app.getPath('temp'), 'mebo-3d-print')
}

async function askPath(
  event: IpcMainInvokeEvent,
  { suggestedName, filterName }: Pick<ExportRequest, 'suggestedName' | 'filterName'>,
  extension: ExportExtension,
  documentsDir: () => string
): Promise<string | null> {
  const options = {
    defaultPath: join(lastFolder ?? documentsDir(), `${safeFileName(suggestedName)}.${extension}`),
    filters: [{ name: filterName, extensions: [extension] }]
  }
  const window = BrowserWindow.fromWebContents(event.sender)
  const ask = (defaultPath: string): Promise<SaveDialogReturnValue> =>
    window === null
      ? dialog.showSaveDialog({ ...options, defaultPath })
      : dialog.showSaveDialog(window, { ...options, defaultPath })
  let answer = await ask(options.defaultPath)
  while (!answer.canceled && answer.filePath !== '') {
    const path = withExtension(answer.filePath, extension)
    if (path === answer.filePath || !existsSync(path)) {
      lastFolder = dirname(path)
      return path
    }
    answer = await ask(path)
  }
  return null
}

export async function savePdfFile(
  event: IpcMainInvokeEvent,
  labels: Pick<ExportRequest, 'suggestedName' | 'filterName'>,
  documentsDir: () => string,
  bytes: Uint8Array
): Promise<{ readonly result: ExportResult; readonly path: string | null }> {
  const path = await askPath(event, labels, 'pdf', documentsDir)
  return { path, result: path === null ? { status: 'cancelled' } : await writeExport(path, bytes) }
}

async function save(
  event: IpcMainInvokeEvent,
  request: ExportRequest,
  extension: ExportExtension,
  documentsDir: () => string,
  contentOf: (request: ExportRequest) => Promise<string | Uint8Array>
): Promise<ExportResult> {
  const path = await askPath(event, request, extension, documentsDir)
  return path === null ? { status: 'cancelled' } : writeExport(path, await contentOf(request))
}

async function print({ suggestedName, content }: ExportRequest): Promise<ExportResult> {
  const pdf = await renderPdf(content)
  const now = Date.now()
  await removeOldPrintFiles(printFolder(), now)
  const path = await writePrintFile(printFolder(), suggestedName, pdf, now)
  const message = await shell.openPath(path)
  return message === ''
    ? { status: 'done', fileName: basename(path) }
    : { status: 'failed', reason: 'open', fileName: basename(path), message }
}

function handle(
  channel: string,
  run: (event: IpcMainInvokeEvent, request: ExportRequest) => Promise<ExportResult>
): void {
  ipcMain.handle(channel, async (event, raw: unknown): Promise<ExportResult> => {
    try {
      return await run(event, parseExportRequest(raw))
    } catch (error) {
      return { status: 'failed', reason: 'render', fileName: '', message: messageOf(error) }
    }
  })
}

export function registerExportIpc(documentsDir: () => string): void {
  handle('export:save-pdf', (event, request) =>
    save(event, request, 'pdf', documentsDir, ({ content }) => renderPdf(content))
  )
  handle('export:save-csv', (event, request) =>
    save(event, request, 'csv', documentsDir, async ({ content }) => content)
  )
  handle('export:print', (_event, request) => print(request))
  void removeOldPrintFiles(printFolder(), Date.now())
}
