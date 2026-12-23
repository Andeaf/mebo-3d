import { create } from 'zustand'
import type { Camera, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { Vector2 } from 'three'

export const PICTURE_WIDTH = 1600
export const PICTURE_HEIGHT = 900
const JPEG_QUALITY = 0.9
const SAMPLE_WIDTH = 32
const SAMPLE_HEIGHT = 18
const LEAST_CONTRAST = 24
const PICTURE_LIMIT_MS = 10_000

export class EmptyPictureError extends Error {
  constructor() {
    super('the 3D view gave an empty picture')
    this.name = 'EmptyPictureError'
  }
}

interface PictureRequest {
  readonly done: (dataUrl: string) => void
  readonly failed: (error: unknown) => void
}

export const usePictureRequest = create<{ readonly request: PictureRequest | null }>(() => ({ request: null }))

export interface WallFace {
  readonly x: number
  readonly z: number
  readonly normalX: number
  readonly normalZ: number
}

export function seesInside({ x, z, normalX, normalZ }: WallFace, camera: Camera): boolean {
  return (camera.position.x - x) * normalX + (camera.position.z - z) * normalZ >= 0
}

function hasContent(canvas: HTMLCanvasElement): boolean {
  const small = document.createElement('canvas')
  small.width = SAMPLE_WIDTH
  small.height = SAMPLE_HEIGHT
  const context = small.getContext('2d')
  if (context === null) {
    return false
  }
  context.drawImage(canvas, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT)
  const { data } = context.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT)
  let darkest = 255
  let lightest = 0
  for (let index = 0; index < data.length; index += 4) {
    const shade = (data[index] + data[index + 1] + data[index + 2]) / 3
    darkest = Math.min(darkest, shade)
    lightest = Math.max(lightest, shade)
  }
  return lightest - darkest >= LEAST_CONTRAST
}

export function pictureCamera(camera: PerspectiveCamera): PerspectiveCamera {
  const own = camera.clone()
  const aspect = PICTURE_WIDTH / PICTURE_HEIGHT
  if (aspect < camera.aspect) {
    const across = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect
    own.fov = (Math.atan(across / aspect) * 360) / Math.PI
  }
  own.aspect = aspect
  own.updateProjectionMatrix()
  own.updateMatrixWorld()
  return own
}

export function drawPicture(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): string {
  const own = pictureCamera(camera)
  const size = gl.getSize(new Vector2())
  const ratio = gl.getPixelRatio()
  try {
    scene.traverse((object) => {
      const face: WallFace | undefined = object.userData.wallFace
      if (face !== undefined) {
        object.visible = seesInside(face, own)
      }
    })
    gl.setPixelRatio(1)
    gl.setSize(PICTURE_WIDTH, PICTURE_HEIGHT, false)
    gl.render(scene, own)
    const dataUrl = gl.domElement.toDataURL('image/jpeg', JPEG_QUALITY)
    if (!hasContent(gl.domElement)) {
      throw new EmptyPictureError()
    }
    return dataUrl
  } finally {
    gl.setPixelRatio(ratio)
    gl.setSize(size.x, size.y, false)
  }
}

export async function takeDesignPicture(): Promise<string> {
  if (usePictureRequest.getState().request !== null) {
    throw new Error('a picture is already being taken')
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise<string>((done, failed) => {
      timer = setTimeout(() => failed(new EmptyPictureError()), PICTURE_LIMIT_MS)
      usePictureRequest.setState({ request: { done, failed } })
    })
  } finally {
    clearTimeout(timer)
    usePictureRequest.setState({ request: null })
  }
}
