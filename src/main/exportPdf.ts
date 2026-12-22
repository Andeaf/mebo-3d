import { BrowserWindow, session, type Session } from 'electron'

const PAGE_SCHEME = 'mebo-print'
const RENDER_LIMIT_MS = 60_000
const PAGE_POLICY = "default-src 'none'; style-src 'unsafe-inline'"

const pages = new Map<string, string>()
let count = 0
let closed: Session | null = null

function closedSession(): Session {
  if (closed !== null) {
    return closed
  }
  const created = session.fromPartition(PAGE_SCHEME, { cache: false })
  created.protocol.handle(PAGE_SCHEME, ({ url }) => {
    const html = pages.get(url)
    return html === undefined
      ? new Response(null, { status: 404 })
      : new Response(html, {
          headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': PAGE_POLICY }
        })
  })
  created.webRequest.onBeforeRequest((details, answer) => answer({ cancel: !pages.has(details.url) }))
  created.setPermissionRequestHandler((_contents, _permission, answer) => answer(false))
  created.setPermissionCheckHandler(() => false)
  closed = created
  return created
}

export async function renderPdf(html: string): Promise<Uint8Array> {
  count += 1
  const url = `${PAGE_SCHEME}://page/${count}`
  pages.set(url, html)
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      session: closedSession(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
      devTools: false,
      webgl: false,
      spellcheck: false
    }
  })
  let timer: NodeJS.Timeout | undefined
  const limit = new Promise<never>((_done, fail) => {
    timer = setTimeout(() => fail(new Error(`no PDF within ${RENDER_LIMIT_MS / 1000} s`)), RENDER_LIMIT_MS)
    window.webContents.once('render-process-gone', (_event, details) => fail(new Error(details.reason)))
  })
  limit.catch(() => undefined)
  try {
    const { webContents } = window
    webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    webContents.on('will-frame-navigate', (event) => event.preventDefault())
    await Promise.race([webContents.loadURL(url), limit])
    return await Promise.race([webContents.printToPDF({ pageSize: 'A4', preferCSSPageSize: true }), limit])
  } finally {
    clearTimeout(timer)
    pages.delete(url)
    window.destroy()
  }
}
