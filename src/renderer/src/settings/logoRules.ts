import { LOGO_MAX_LENGTH } from '@core/companySettings'

export const LOGO_MAX_WIDTH = 1200

export type LogoType = 'image/png' | 'image/jpeg'
export type LogoProblem = 'type' | 'unreadable' | 'too-large'

export function logoTypeOf(type: string): LogoType | null {
  return type === 'image/png' || type === 'image/jpeg' ? type : null
}

export function logoSize(width: number, height: number): { readonly width: number; readonly height: number } {
  const scale = Math.min(1, LOGO_MAX_WIDTH / width)
  return { width: Math.round(width * scale), height: Math.max(1, Math.round(height * scale)) }
}

export function logoProblem(dataUrl: string, type: LogoType): LogoProblem | null {
  if (!dataUrl.startsWith(`data:${type};base64,`)) {
    return 'unreadable'
  }
  return dataUrl.length > LOGO_MAX_LENGTH ? 'too-large' : null
}
