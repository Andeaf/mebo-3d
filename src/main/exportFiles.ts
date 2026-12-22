import { existsSync, promises as fs } from 'node:fs'
import { basename, join } from 'node:path'
import type { ExportRequest, ExportResult } from '../preload/api'
import { atomicWrite } from './atomicWrite'

export type ExportExtension = 'pdf' | 'csv'

export const EXPORT_MAX_CONTENT_LENGTH = 20_000_000
const MAX_LABEL_LENGTH = 1000
const MAX_FILE_NAME_LENGTH = 120
const FALLBACK_FILE_NAME = 'mebo'
const PRINT_FILE_PATTERN = /^\d+ .*\.pdf$/
const PRINT_FILE_MAX_AGE_MS = 24 * 60 * 60 * 1000

function requireText(record: object, key: keyof ExportRequest, maxLength: number): string {
  const value: unknown = Reflect.get(record, key)
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new Error(`export: ${key} must be a text of at most ${maxLength} characters`)
  }
  return value
}

export function parseExportRequest(raw: unknown): ExportRequest {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('export: the request must be an object')
  }
  return {
    suggestedName: requireText(raw, 'suggestedName', MAX_LABEL_LENGTH),
    filterName: requireText(raw, 'filterName', MAX_LABEL_LENGTH),
    content: requireText(raw, 'content', EXPORT_MAX_CONTENT_LENGTH)
  }
}

export function safeFileName(name: string): string {
  const cleaned = [...name.replace(/[\\/:*?"<>|\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ')]
    .slice(0, MAX_FILE_NAME_LENGTH)
    .join('')
    .replace(/^[. ]+|[. ]+$/g, '')
  return cleaned === '' ? FALLBACK_FILE_NAME : cleaned
}

export function withExtension(path: string, extension: ExportExtension): string {
  return path.toLowerCase().endsWith(`.${extension}`) ? path : `${path}.${extension}`
}

function codeOf(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export async function writeExport(path: string, content: string | Uint8Array): Promise<ExportResult> {
  try {
    await atomicWrite(path, content)
    return { status: 'done', fileName: basename(path) }
  } catch (error) {
    const locked = ['EBUSY', 'EPERM', 'EACCES'].includes(codeOf(error)) && existsSync(path)
    return {
      status: 'failed',
      reason: locked ? 'locked' : 'write',
      fileName: basename(path),
      message: messageOf(error)
    }
  }
}

export async function writePrintFile(
  folder: string,
  name: string,
  content: Uint8Array,
  now: number
): Promise<string> {
  await fs.mkdir(folder, { recursive: true })
  const path = join(folder, `${now} ${safeFileName(name)}.pdf`)
  await fs.writeFile(path, content)
  return path
}

export async function removeOldPrintFiles(folder: string, now: number): Promise<void> {
  const names = await fs.readdir(folder).catch((): string[] => [])
  const old = names.filter(
    (name) => PRINT_FILE_PATTERN.test(name) && now - Number.parseInt(name, 10) > PRINT_FILE_MAX_AGE_MS
  )
  await Promise.all(old.map((name) => fs.rm(join(folder, name), { force: true }).catch(() => undefined)))
}
