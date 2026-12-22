import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  parseExportRequest,
  removeOldPrintFiles,
  safeFileName,
  withExtension,
  writeExport,
  writePrintFile,
  EXPORT_MAX_CONTENT_LENGTH
} from '../exportFiles'

const DAY_MS = 24 * 60 * 60 * 1000
const request = { suggestedName: 'Keuken - Zaaglijst', filterName: 'PDF', content: '<p>x</p>' }

let dir = ''
beforeEach(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), 'mebo-export-'))
})
afterEach(() => fs.rm(dir, { recursive: true, force: true }))

describe('a request from the renderer', () => {
  it('is taken when every field is a text', () => {
    expect(parseExportRequest(request)).toEqual(request)
  })

  it('loses a field it should not have, such as a path', () => {
    expect(parseExportRequest({ ...request, path: 'C:/x.pdf' })).toEqual(request)
  })

  it.each([
    null,
    'text',
    [],
    { ...request, content: 5 },
    { ...request, suggestedName: undefined },
    { ...request, filterName: 'x'.repeat(1001) },
    { ...request, content: 'x'.repeat(EXPORT_MAX_CONTENT_LENGTH + 1) }
  ])('is refused otherwise (%#)', (raw) => {
    expect(() => parseExportRequest(raw)).toThrow(/^export: /)
  })
})

describe('the file name', () => {
  it.each([
    ['Keuken Jansen', 'Keuken Jansen'],
    ['..\\..\\Windows/system32', 'Windows system32'],
    ['a<b>:"c"|?*\u0000', 'a b c'],
    ['naam. . ', 'naam'],
    ['???', 'mebo'],
    ['x'.repeat(300), 'x'.repeat(120)]
  ])('%j becomes %j', (name, wanted) => {
    expect(safeFileName(name)).toBe(wanted)
  })

  it('always gets the extension', () => {
    expect(withExtension('C:/a/lijst', 'pdf')).toBe('C:/a/lijst.pdf')
    expect(withExtension('C:/a/lijst.PDF', 'pdf')).toBe('C:/a/lijst.PDF')
    expect(withExtension('C:/a/lijst.pdf', 'csv')).toBe('C:/a/lijst.pdf.csv')
  })
})

function holdOpen(path: string): Promise<() => Promise<void>> {
  const script = `$f=[IO.File]::Open('${path}','Open','Read','Read'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()`
  const holder = spawn('powershell', ['-NoProfile', '-Command', script])
  const closed = new Promise<void>((done) => holder.once('exit', () => done()))
  return new Promise((done) =>
    holder.stdout.once('data', () =>
      done(() => {
        holder.stdin.end('\n')
        return closed
      })
    )
  )
}

describe('writing', () => {
  it('replaces the file with exactly the bytes and leaves no temporary file', async () => {
    const path = join(dir, 'lijst.pdf')
    await fs.writeFile(path, 'old')
    expect(await writeExport(path, new Uint8Array([0, 255, 13, 10]))).toEqual({ status: 'done', fileName: 'lijst.pdf' })
    expect([...(await fs.readFile(path))]).toEqual([0, 255, 13, 10])
    expect(await fs.readdir(dir)).toEqual(['lijst.pdf'])
  })

  it('keeps the byte order mark of a CSV', async () => {
    const path = join(dir, 'lijst.csv')
    await writeExport(path, '\uFEFFKast\r\n')
    expect([...(await fs.readFile(path)).subarray(0, 4)]).toEqual([0xef, 0xbb, 0xbf, 0x4b])
  })

  it('reports a folder that is gone as a failed write', async () => {
    expect(await writeExport(join(dir, 'weg', 'lijst.pdf'), 'x')).toMatchObject({ status: 'failed', reason: 'write' })
  })

  it.runIf(process.platform === 'win32')('says that a file open elsewhere is locked and keeps it', async () => {
    const path = join(dir, 'lijst.csv')
    await fs.writeFile(path, 'old')
    const release = await holdOpen(path)
    try {
      expect(await writeExport(path, 'new')).toMatchObject({
        status: 'failed',
        reason: 'locked',
        fileName: 'lijst.csv'
      })
    } finally {
      await release()
    }
    expect(await fs.readFile(path, 'utf-8')).toBe('old')
    expect(await fs.readdir(dir)).toEqual(['lijst.csv'])
  }, 20_000)
})

describe('files made for printing', () => {
  it('are removed after a day, and nothing else is', async () => {
    const now = Date.UTC(2026, 11, 23)
    const old = await writePrintFile(dir, 'Oud', new Uint8Array([1]), now - DAY_MS - 1)
    const recent = await writePrintFile(dir, 'Nieuw', new Uint8Array([1]), now - DAY_MS + 1)
    await fs.writeFile(join(dir, 'brief.pdf'), 'x')
    await removeOldPrintFiles(dir, now)
    const names = await fs.readdir(dir)
    expect(names.sort()).toEqual([`${now - DAY_MS + 1} Nieuw.pdf`, 'brief.pdf'])
    expect(old).not.toBe(recent)
  })

  it('may have no folder yet', async () => {
    await expect(removeOldPrintFiles(join(dir, 'none'), 0)).resolves.toBeUndefined()
  })
})
