import { logoProblem, logoSize, logoTypeOf, type LogoProblem } from './logoRules'

export type LogoResult =
  | { readonly ok: true; readonly dataUrl: string }
  | { readonly ok: false; readonly problem: LogoProblem }

const JPEG_QUALITY = 0.9

export async function readLogo(file: File): Promise<LogoResult> {
  const type = logoTypeOf(file.type)
  if (type === null) {
    return { ok: false, problem: 'type' }
  }
  try {
    const picture = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    const { width, height } = logoSize(picture.width, picture.height)
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (context === null) {
      return { ok: false, problem: 'unreadable' }
    }
    context.imageSmoothingQuality = 'high'
    context.drawImage(picture, 0, 0, width, height)
    picture.close()
    const dataUrl = canvas.toDataURL(type, JPEG_QUALITY)
    const problem = logoProblem(dataUrl, type)
    return problem === null ? { ok: true, dataUrl } : { ok: false, problem }
  } catch {
    return { ok: false, problem: 'unreadable' }
  }
}
