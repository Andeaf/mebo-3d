import { afterEach, describe, expect, it, vi } from 'vitest'
import { PerspectiveCamera } from 'three'
import {
  EmptyPictureError,
  pictureCamera,
  seesInside,
  takeDesignPicture,
  usePictureRequest,
  PICTURE_HEIGHT,
  PICTURE_WIDTH
} from '../designPicture'

describe('the camera of the picture', () => {
  it.each([0.6, 1, 16 / 9, 2.4])('shows at least what a view of shape %s shows', (aspect) => {
    const camera = new PerspectiveCamera(36, aspect, 0.05, 200)
    camera.position.set(3, 2, 6)
    const own = pictureCamera(camera)
    const reach = ({ fov, aspect: shape }: PerspectiveCamera): readonly [number, number] => {
      const up = Math.tan((fov * Math.PI) / 360)
      return [up * shape, up]
    }
    expect(own.aspect).toBeCloseTo(PICTURE_WIDTH / PICTURE_HEIGHT)
    expect(own.position).toEqual(camera.position)
    reach(own).forEach((value, index) => expect(value).toBeGreaterThanOrEqual(reach(camera)[index] - 1e-9))
    expect(camera.aspect).toBe(aspect)
  })

  it('looks past a wall only from the outside', () => {
    const camera = new PerspectiveCamera()
    camera.position.set(0, 1, 5)
    expect(seesInside({ x: 0, z: -2, normalX: 0, normalZ: 1 }, camera)).toBe(true)
    expect(seesInside({ x: 0, z: 2, normalX: 0, normalZ: -1 }, camera)).toBe(false)
  })
})

describe('asking for a picture', () => {
  afterEach(() => {
    vi.useRealTimers()
    usePictureRequest.setState({ request: null })
  })

  it('gives the picture and leaves picture mode', async () => {
    const picture = takeDesignPicture()
    usePictureRequest.getState().request?.done('data:image/jpeg;base64,AAAA')
    expect(await picture).toBe('data:image/jpeg;base64,AAAA')
    expect(usePictureRequest.getState().request).toBeNull()
  })

  it('leaves picture mode after a failure too', async () => {
    const picture = takeDesignPicture()
    usePictureRequest.getState().request?.failed(new EmptyPictureError())
    await expect(picture).rejects.toThrow(EmptyPictureError)
    expect(usePictureRequest.getState().request).toBeNull()
  })

  it('refuses a second picture without disturbing the first', async () => {
    const picture = takeDesignPicture()
    await expect(takeDesignPicture()).rejects.toThrow('already')
    usePictureRequest.getState().request?.done('first')
    expect(await picture).toBe('first')
  })

  it('stops waiting when the 3D view does not answer', async () => {
    vi.useFakeTimers()
    const picture = takeDesignPicture()
    const failure = expect(picture).rejects.toThrow(EmptyPictureError)
    await vi.advanceTimersByTimeAsync(10_000)
    await failure
    expect(usePictureRequest.getState().request).toBeNull()
  })
})
