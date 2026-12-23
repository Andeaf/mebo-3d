import { describe, expect, it } from 'vitest'
import { LOGO_MAX_LENGTH } from '@core/companySettings'
import { logoProblem, logoSize, logoTypeOf } from '../logoRules'

describe('the logo', () => {
  it('takes PNG and JPEG only', () => {
    expect(['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp', ''].map(logoTypeOf)).toEqual([
      'image/png',
      'image/jpeg',
      null,
      null,
      null
    ])
  })

  it.each([
    [2400, 600, 1200, 300],
    [1200, 900, 1200, 900],
    [200, 80, 200, 80],
    [5000, 1, 1200, 1]
  ])('draws %i x %i as %i x %i', (width, height, newWidth, newHeight) => {
    expect(logoSize(width, height)).toEqual({ width: newWidth, height: newHeight })
  })

  it('refuses an empty drawing and a picture that is too large', () => {
    const start = 'data:image/png;base64,'
    expect(logoProblem('data:,', 'image/png')).toBe('unreadable')
    expect(logoProblem(start.padEnd(LOGO_MAX_LENGTH, 'A'), 'image/png')).toBeNull()
    expect(logoProblem(start.padEnd(LOGO_MAX_LENGTH + 1, 'A'), 'image/png')).toBe('too-large')
  })
})
