import { useMemo, type ReactElement } from 'react'
import { Html, Line } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { Vector3 } from 'three'
import { compartmentAt, layoutPiece } from '@core/compartment/layout'
import { isSplit, type CompartmentPieceSpec } from '@core/compartment/spec'
import { DOOR_THICKNESS_MM } from '@core/catalog/parts'
import type { GeometryDescription } from '@core/geometry/GeometrySource'
import type { PriceDatabase } from '@core/materials'
import type { PlacedCabinet } from '@core/scene'
import { cabinetParts } from '../viewport/cabinetParts'
import {
  groupPose,
  ignorePointer,
  SELECTION_COLOR,
  useFootprintOrigin,
  useGeometry,
  useLines,
  useSolid
} from '../viewport/PlacedCabinetMesh'
import { surfaces } from '../viewport/surfaces'
import { compartmentNumbers, leafIdsIn } from './offers'

const TOWARDS_CAMERA_M = 0.002
const LABEL_FROM_TOP_MM = 70

function withoutDoors(geometry: GeometryDescription): GeometryDescription {
  const doors = new Set(geometry.boxes.filter((panel) => panel.role === 'door').map((panel) => panel.panelId))
  return {
    ...geometry,
    boxes: geometry.boxes.filter((panel) => !doors.has(panel.panelId)),
    fronts: geometry.fronts.filter((front) => !doors.has(front.panelId))
  }
}

interface PieceIn3DProps {
  readonly placed: PlacedCabinet
  readonly spec: CompartmentPieceSpec
  readonly frontMaterialId: string
  readonly plinthMm: number
  readonly priceDb: PriceDatabase | null
  readonly doorsHidden: boolean
  readonly selectedIds: readonly string[]
  readonly onSelect: (id: string, add: boolean) => void
}

export function PieceIn3D({
  placed,
  spec,
  frontMaterialId,
  plinthMm,
  priceDb,
  doorsHidden,
  selectedIds,
  onSelect
}: PieceIn3DProps): ReactElement {
  const origin = useFootprintOrigin(placed)
  const whole = useGeometry(placed, frontMaterialId)
  const { body, fronts } = useMemo(
    () => cabinetParts(doorsHidden ? withoutDoors(whole) : whole, priceDb, false, 0),
    [whole, doorsHidden, priceDb]
  )
  const all = useMemo(() => [...body, ...fronts], [body, fronts])
  const solids = [useSolid(body, origin), useSolid(fronts, origin)]
  const lines = useLines(all, origin)
  const shared = surfaces()
  const leaves = useMemo(
    () => layoutPiece(spec).compartments.filter((box) => !isSplit(box.node)),
    [spec]
  )
  const numbers = compartmentNumbers(spec.root)
  const selected = leafIdsIn(spec.root, selectedIds)
  const frontZ = (origin.z + DOOR_THICKNESS_MM + 2) / 1000
  const across = (mm: number): number => (mm - origin.x) / 1000

  const pick = (event: ThreeEvent<PointerEvent>): void => {
    event.stopPropagation()
    if (event.button !== 0) {
      return
    }
    const point = event.eventObject.worldToLocal(
      event.point.clone().addScaledVector(event.ray.direction, -TOWARDS_CAMERA_M)
    )
    onSelect(
      compartmentAt(spec, { x: point.x * 1000 + origin.x, y: point.y * 1000 + origin.y }),
      event.nativeEvent.shiftKey
    )
  }

  return (
    <group {...groupPose(placed, plinthMm)} onPointerDown={pick}>
      {solids.map((geometry, index) => (
        <mesh
          key={index}
          geometry={geometry}
          material={shared.solid}
          castShadow
          receiveShadow
          visible={geometry.index !== null && geometry.index.count > 0}
        />
      ))}
      <lineSegments geometry={lines} material={shared.lines} raycast={ignorePointer} />
      {leaves.map(({ node, area }) => {
        const [left, right] = [across(area.left), across(area.right)]
        const [low, high] = [area.bottom / 1000, area.top / 1000]
        const picked = selected.includes(node.id)
        return (
          <group key={node.id}>
            {picked && (
              <>
                <mesh position={[(left + right) / 2, (low + high) / 2, frontZ]} raycast={ignorePointer} renderOrder={8}>
                  <planeGeometry args={[right - left, high - low]} />
                  <meshBasicMaterial
                    color={SELECTION_COLOR}
                    transparent
                    opacity={0.14}
                    depthTest={false}
                    depthWrite={false}
                    toneMapped={false}
                  />
                </mesh>
                <Line
                  points={[
                    new Vector3(left, low, frontZ),
                    new Vector3(right, low, frontZ),
                    new Vector3(right, high, frontZ),
                    new Vector3(left, high, frontZ),
                    new Vector3(left, low, frontZ)
                  ]}
                  color={SELECTION_COLOR}
                  lineWidth={3}
                  depthTest={false}
                  transparent
                  toneMapped={false}
                  renderOrder={9}
                  raycast={ignorePointer}
                />
              </>
            )}
            {numbers.size > 1 && (
              <Html
                center
                position={[(left + right) / 2, high - Math.min(LABEL_FROM_TOP_MM / 1000, (high - low) / 2), frontZ]}
                style={{ pointerEvents: 'none' }}
                zIndexRange={[20, 0]}
              >
                <span
                  className={picked ? 'part-number part-number--3d part-number--picked' : 'part-number part-number--3d'}
                  data-compartment={node.id}
                >
                  {numbers.get(node.id)}
                </span>
              </Html>
            )}
          </group>
        )
      })}
    </group>
  )
}
