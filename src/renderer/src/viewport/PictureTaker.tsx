import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { PerspectiveCamera, type OrthographicCamera } from 'three'
import { drawPicture, usePictureRequest } from './designPicture'

export function PictureTaker({ camera }: { readonly camera: PerspectiveCamera | OrthographicCamera }): null {
  const request = usePictureRequest((state) => state.request)
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    if (request === null || !(camera instanceof PerspectiveCamera)) {
      return
    }
    const timer = setTimeout(() => {
      try {
        request.done(drawPicture(gl, scene, camera))
      } catch (error) {
        request.failed(error)
      }
      invalidate()
    })
    return () => clearTimeout(timer)
  }, [request, camera, gl, scene, invalidate])
  return null
}
