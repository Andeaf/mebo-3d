import { describe, expect, it } from 'vitest'
import { createEmptyQuote } from '@core/customerQuote/types'
import { createDefaultDesign } from '@core/catalog/registry'
import { createDefaultCustomPieceSpec, addPresetPanel, addDrawer, CUSTOM_PIECE_KIND } from '@core/customPiece'
import { PROJECT_SCHEMA_VERSION, type ProjectMetadata } from '@core/project'
import { parseRecovery, serializeRecovery } from '@core/recovery'
import { createDefaultRoom } from '@core/room'
import type { SceneDesign } from '@core/scene'
import { createDefaultWorktopSettings } from '@core/worktop'
import schema4 from './fixtures/schema4.json'
import { WHITE_WITHOUT_PLINTH } from './sceneFixtures'

const METADATA: ProjectMetadata = {
  projectName: 'Keuken Jansen',
  createdAt: '2026-01-02T03:04:05.000Z',
  modifiedAt: '2026-05-06T07:08:09.000Z',
  appVersion: '0.12.0'
}
const SAVED_AT = '2026-05-06T07:08:09.000Z'
const PATH = 'C:\\Klanten\\Jansen\\Keuken Jansen.mebo'

function sceneWithPiece(): SceneDesign {
  const withShelf = addPresetPanel(createDefaultCustomPieceSpec('Kast'), 'shelf')
  const withDrawer = withShelf === null ? null : addDrawer(withShelf.spec)
  if (withDrawer === null) {
    throw new Error('no room for a drawer')
  }
  return {
    room: createDefaultRoom(),
    worktop: createDefaultWorktopSettings(),
    cabinets: [
      { id: 'cab-1', design: createDefaultDesign('base-cabinet'), positionX: 0, positionZ: 0, rotationDeg: 0, frontMaterialId: null, pieceId: null },
      {
        id: 'cab-4',
        design: { kind: CUSTOM_PIECE_KIND, spec: withDrawer.spec },
        positionX: 1500,
        positionZ: 0,
        rotationDeg: 90,
        frontMaterialId: null,
        pieceId: 'piece-4'
      }
    ],
    ...WHITE_WITHOUT_PLINTH
  }
}

function altered(change: (record: Record<string, unknown>) => void): string {
  const record = JSON.parse(serializeRecovery(sceneWithPiece(), createEmptyQuote(), METADATA, PATH, SAVED_AT)) as Record<string, unknown>
  change(record)
  return JSON.stringify(record)
}

describe('recovery file', () => {
  it('opens work that an older version left behind', () => {
    const recovered = parseRecovery(
      JSON.stringify({ recoveryVersion: 1, savedAt: SAVED_AT, path: PATH, project: schema4.file })
    )
    expect(recovered.document.schemaVersion).toBe(PROJECT_SCHEMA_VERSION)
    expect(recovered.document.scene.frontMaterialId).toBe('mdf-18')
    expect(recovered.document.scene.cabinets).toHaveLength(7)
  })

  it('returns the scene, the path, the time and the creation stamp it was written with', () => {
    const scene = sceneWithPiece()
    const file = parseRecovery(serializeRecovery(scene, createEmptyQuote(), METADATA, PATH, SAVED_AT))
    expect(file.path).toBe(PATH)
    expect(file.savedAt).toBe(SAVED_AT)
    expect(file.document.scene).toEqual(scene)
    expect(file.document.metadata).toEqual(METADATA)
  })

  it('keeps a project that was never saved without a path', () => {
    const file = parseRecovery(
      serializeRecovery(sceneWithPiece(), createEmptyQuote(), { ...METADATA, projectName: '' }, null, SAVED_AT)
    )
    expect(file.path).toBeNull()
  })

  it.each([
    ['an empty file', ''],
    ['a truncated file', altered(() => undefined).slice(0, 200)],
    ['zero bytes', '\0\0\0\0'],
    ['another JSON value', '[]'],
    ['a newer recovery version', altered((r) => (r.recoveryVersion = 2))],
    ['no recovery version', altered((r) => delete r.recoveryVersion)],
    ['an unknown key', altered((r) => (r.extra = 1))],
    ['a bad time', altered((r) => (r.savedAt = 'yesterday'))],
    ['a bad path', altered((r) => (r.path = 7))],
    ['an empty path', altered((r) => (r.path = ''))],
    ['no project', altered((r) => delete r.project)],
    ['a newer project schema', altered((r) => ((r.project as Record<string, unknown>).schemaVersion = 99))],
    ['a project the decoder refuses', altered((r) => ((r.project as Record<string, unknown>).scene = {}))]
  ])('refuses %s', (_name, text) => {
    expect(() => parseRecovery(text)).toThrow()
  })
})
