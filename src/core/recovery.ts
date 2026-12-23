import { parseProject, serializeProject, type ProjectDocument, type ProjectMetadata } from './project'
import type { ProjectQuote } from './customerQuote/types'
import type { SceneDesign } from './scene'

export const RECOVERY_VERSION = 1

export interface RecoveryFile {
  readonly path: string | null
  readonly savedAt: string
  readonly document: ProjectDocument
}

export class RecoveryParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RecoveryParseError'
  }
}

const RECOVERY_KEYS: readonly string[] = ['recoveryVersion', 'savedAt', 'path', 'project']

export function serializeRecovery(
  scene: SceneDesign,
  quote: ProjectQuote,
  metadata: ProjectMetadata,
  path: string | null,
  savedAt: string
): string {
  const project: unknown = JSON.parse(serializeProject(scene, quote, metadata))
  return JSON.stringify({ recoveryVersion: RECOVERY_VERSION, savedAt, path, project }, null, 2)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseRecovery(text: string): RecoveryFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    throw new RecoveryParseError(`not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!isRecord(raw)) {
    throw new RecoveryParseError('recovery file must be an object')
  }
  const { recoveryVersion, savedAt, path, project } = raw
  if (recoveryVersion !== RECOVERY_VERSION) {
    throw new RecoveryParseError(
      `recoveryVersion must be ${RECOVERY_VERSION} (got ${JSON.stringify(recoveryVersion) ?? 'nothing'})`
    )
  }
  const unknownKey = Object.keys(raw).find((key) => !RECOVERY_KEYS.includes(key))
  if (unknownKey !== undefined) {
    throw new RecoveryParseError(`${unknownKey} is not a known field`)
  }
  if (typeof savedAt !== 'string' || Number.isNaN(Date.parse(savedAt))) {
    throw new RecoveryParseError('savedAt must be a date')
  }
  if (path !== null && (typeof path !== 'string' || path === '')) {
    throw new RecoveryParseError('path must be a file path or null')
  }
  if (!isRecord(project)) {
    throw new RecoveryParseError('project must be an object')
  }
  return { path, savedAt, document: parseProject(JSON.stringify(project)) }
}
