import { describe, expect, it } from 'vitest'
import type { Material } from '@core/materials'
import {
  clampWorktopSettings,
  createDefaultWorktopSettings,
  validateWorktopSettings,
  DEFAULT_WORKTOP_MATERIAL_ID,
  worktopThicknessMm,
  WORKTOP_LIMITS
} from '@core/worktop'

describe('worktop settings', () => {
  it('defaults to worktops on, HPL with a 30 mm overhang, inside the limits', () => {
    const settings = createDefaultWorktopSettings()
    expect(settings).toEqual({
      enabled: true,
      materialId: DEFAULT_WORKTOP_MATERIAL_ID,
      frontOverhangMm: 30
    })
    expect(validateWorktopSettings(settings)).toEqual([])
    expect(clampWorktopSettings(settings)).toEqual(settings)
  })

  it('clamps the overhang into range and rounds to whole millimetres', () => {
    const clamped = clampWorktopSettings({
      enabled: false,
      materialId: 'worktop-oak-40',
      frontOverhangMm: -5
    })
    expect(clamped).toEqual({
      enabled: false,
      materialId: 'worktop-oak-40',
      frontOverhangMm: WORKTOP_LIMITS.frontOverhangMm.min
    })
    expect(
      clampWorktopSettings({ ...createDefaultWorktopSettings(), frontOverhangMm: 12.4 })
    ).toMatchObject({ frontOverhangMm: 12 })
    expect(clampWorktopSettings(clamped)).toEqual(clamped)
  })

  it('names the field and the range when validating', () => {
    expect(
      validateWorktopSettings({ ...createDefaultWorktopSettings(), frontOverhangMm: -5 })
    ).toEqual([
      'frontOverhangMm must be between 0 and 60 (got -5)'
    ])
    expect(validateWorktopSettings({ ...createDefaultWorktopSettings(), frontOverhangMm: Number.NaN })).toEqual([
      'frontOverhangMm must be between 0 and 60 (got NaN)'
    ])
  })

  it('takes the thickness from the material, with 38 when it is unknown', () => {
    const oak: Material = {
      id: 'oak',
      name: 'Oak',
      category: 'worktop',
      priceUnit: 'm2',
      pricePerUnitEur: 1,
      thicknessMm: 40
    }
    const { thicknessMm: _thickness, ...plain } = oak
    expect(worktopThicknessMm({ materials: [oak] }, 'oak')).toBe(40)
    expect(worktopThicknessMm({ materials: [plain] }, 'oak')).toBe(38)
    expect(worktopThicknessMm({ materials: [oak] }, 'gone')).toBe(38)
    expect(worktopThicknessMm(null, 'oak')).toBe(38)
  })

  it('never touches the material id or the switch', () => {
    const settings = { enabled: false, materialId: 'anything-at-all', frontOverhangMm: 60 }
    expect(clampWorktopSettings(settings)).toEqual(settings)
    expect(validateWorktopSettings(settings)).toEqual([])
  })
})
