import { useEffect, useLayoutEffect, useMemo, useRef, type ReactElement } from 'react'
import { useFrame } from '@react-three/fiber'
import { BoxGeometry, type BufferAttribute, type DirectionalLight, type Mesh } from 'three'
import {
  roomInteriorRect,
  roomWallSegments,
  wallInteriorNormal,
  type RoomDesign,
  type WallId
} from '@core/room'
import type { ViewMode } from '@state/store'
import { rightAlongWall, wallNormal } from './framing'
import { surfaces, FLOOR_TILE_M } from './surfaces'

const WALL_COLOR = '#ebe8e2'
const WALL_RENDER_THICKNESS_MM = 60
const FLOOR_THICKNESS_M = 0.02
const SHADOW_MAP_SIZE = 2048

const ignorePointer = (): null => null

interface WallMesh {
  readonly id: WallId
  readonly size: readonly [number, number, number]
  readonly position: readonly [number, number, number]
  readonly faceX: number
  readonly faceZ: number
  readonly normalX: number
  readonly normalZ: number
}

function wallMeshes(room: RoomDesign): readonly WallMesh[] {
  const height = room.wallHeightMm / 1000
  const thickness = WALL_RENDER_THICKNESS_MM / 1000
  return roomWallSegments(room).map((wall) => {
    const normal = wallInteriorNormal(wall)
    const face = wall.faceMm / 1000
    const centre = (wall.fromMm + wall.toMm) / 2000
    const span = (wall.toMm - wall.fromMm) / 1000 + 2 * thickness
    const offset = face - (normal.x + normal.z) * (thickness / 2)
    const alongZ = wall.axis === 'x'
    return {
      id: wall.id,
      size: alongZ ? ([thickness, height, span] as const) : ([span, height, thickness] as const),
      position: alongZ ? ([offset, height / 2, centre] as const) : ([centre, height / 2, offset] as const),
      faceX: alongZ ? face : centre,
      faceZ: alongZ ? centre : face,
      normalX: normal.x,
      normalZ: normal.z
    }
  })
}

function floorGeometry(widthM: number, lengthM: number): BoxGeometry {
  const geometry = new BoxGeometry(widthM, FLOOR_THICKNESS_M, lengthM)
  const position = geometry.getAttribute('position') as BufferAttribute
  const uv = geometry.getAttribute('uv') as BufferAttribute
  for (let index = 0; index < position.count; index += 1) {
    uv.setXY(index, position.getX(index) / FLOOR_TILE_M, position.getZ(index) / FLOOR_TILE_M)
  }
  return geometry
}

interface RoomViewProps {
  readonly room: RoomDesign
  readonly view: ViewMode
  readonly frontWall: WallId
}

export function RoomView({ room, view, frontWall }: RoomViewProps): ReactElement {
  const walls = useMemo(() => wallMeshes(room), [room])
  const refs = useRef<(Mesh | null)[]>([])
  const interior = roomInteriorRect(room)
  const widthM = (interior.maxX - interior.minX) / 1000
  const lengthM = (interior.maxZ - interior.minZ) / 1000
  const floor = useMemo(() => floorGeometry(widthM, lengthM), [widthM, lengthM])
  useEffect(() => () => floor.dispose(), [floor])

  useFrame(({ camera }) => {
    walls.forEach((wall, index) => {
      const mesh = refs.current[index]
      if (mesh === null || mesh === undefined) {
        return
      }
      const side =
        (camera.position.x - wall.faceX) * wall.normalX + (camera.position.z - wall.faceZ) * wall.normalZ
      mesh.visible = view === 'top' || (view === 'front' ? wall.id === frontWall : side >= 0)
    })
  })

  return (
    <group>
      <mesh
        geometry={floor}
        material={surfaces().floor}
        position={[0, -FLOOR_THICKNESS_M / 2 - 0.001, 0]}
        receiveShadow
        raycast={ignorePointer}
      />
      {walls.map((wall, index) => (
        <mesh
          key={wall.id}
          ref={(mesh) => {
            refs.current[index] = mesh
          }}
          position={[wall.position[0], wall.position[1], wall.position[2]]}
          receiveShadow
          raycast={ignorePointer}
        >
          <boxGeometry args={[wall.size[0], wall.size[1], wall.size[2]]} />
          <meshStandardMaterial
            color={WALL_COLOR}
            roughness={0.95}
            polygonOffset
            polygonOffsetFactor={3}
            polygonOffsetUnits={3}
          />
        </mesh>
      ))}
    </group>
  )
}

interface RoomLightProps {
  readonly room: RoomDesign
  readonly wall: WallId
  readonly side: 1 | -1
}

export function RoomLight({ room, wall, side }: RoomLightProps): ReactElement {
  const sunRef = useRef<DirectionalLight | null>(null)
  useLayoutEffect(() => {
    const sun = sunRef.current
    if (sun === null) {
      return
    }
    const height = room.wallHeightMm / 1000
    const reach = Math.hypot(room.widthMm / 1000, room.lengthMm / 1000, height) / 2 + 0.2
    const normal = wallNormal(room, wall)
    const right = rightAlongWall(normal)
    sun.target.position.set(0, height / 2, 0)
    sun.position
      .copy(sun.target.position)
      .addScaledVector(normal, reach * 1.25)
      .addScaledVector(right, side * reach * 0.75)
    sun.position.y += reach * 1.35
    sun.target.updateMatrixWorld()
    const { camera } = sun.shadow
    camera.left = -reach
    camera.right = reach
    camera.top = reach
    camera.bottom = -reach
    camera.near = 0.1
    camera.far = reach * 4
    camera.updateProjectionMatrix()
  }, [room, wall, side])
  return (
    <>
      <hemisphereLight args={['#ffffff', '#ebe6dd', 2.2]} />
      <directionalLight
        ref={sunRef}
        color="#fff9f0"
        intensity={1.45}
        castShadow
        shadow-mapSize={[SHADOW_MAP_SIZE, SHADOW_MAP_SIZE]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.012}
        shadow-radius={4}
      />
      <directionalLight position={[-4, 3, 3]} color="#ffffff" intensity={0.3} />
    </>
  )
}
