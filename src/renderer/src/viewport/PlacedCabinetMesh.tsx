import { memo, useEffect, useMemo, type ReactElement } from 'react'
import { Line } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { BoxGeometry, type BufferGeometry } from 'three'
import { designFootprintSize, designVerticalExtent } from '@core/design'
import { elementIdOfPart } from '@core/customPiece'
import { carcassBottomMm, placedVerticalInterval } from '@core/footprint'
import type { PriceDatabase } from '@core/materials'
import { GeneratedGeometry, type GeometryDescription, type PanelBoxInstance } from '@core/geometry/GeometrySource'
import type { PlacedCabinet } from '@core/scene'
import type { Vec3 } from '@core/units'
import { buildForDesign } from '@state/selectors'
import { cabinetParts, handleParts, panelPart, type Part } from './cabinetParts'
import { lineGeometry, solidGeometry } from './partGeometry'
import { surfaces } from './surfaces'

export const SELECTION_COLOR = '#2f6df6'
const PICKED_LINE_COLOR = '#d97a00'
const OUTLINE_MARGIN_MM = 6
const OUTLINE_FRONT_MM = 24

export const ignorePointer = (): null => null

function useDisposed(geometry: BufferGeometry): BufferGeometry {
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

export function useSolid(parts: readonly Part[], origin: Vec3): BufferGeometry {
  return useDisposed(useMemo(() => solidGeometry(parts, origin), [parts, origin]))
}

export function useLines(parts: readonly Part[], origin: Vec3): BufferGeometry {
  return useDisposed(useMemo(() => lineGeometry(parts, origin), [parts, origin]))
}

export function useGeometry(placed: PlacedCabinet, frontMaterialId: string): GeometryDescription {
  const build = buildForDesign(placed.design, frontMaterialId)
  return useMemo(() => new GeneratedGeometry(build).describe(), [build])
}

export function useFootprintOrigin(placed: PlacedCabinet): Vec3 {
  const { widthMm, depthMm } = designFootprintSize(placed.design)
  return useMemo(() => ({ x: widthMm / 2, y: 0, z: depthMm / 2 }), [widthMm, depthMm])
}

export function groupPose(
  placed: PlacedCabinet,
  plinthMm: number
): { readonly position: [number, number, number]; readonly rotation: [number, number, number] } {
  return {
    position: [placed.positionX / 1000, carcassBottomMm(placed, plinthMm) / 1000, placed.positionZ / 1000],
    rotation: [0, (placed.rotationDeg * Math.PI) / 180, 0]
  }
}

interface CabinetMeshProps {
  readonly placed: PlacedCabinet
  readonly frontMaterialId: string
  readonly plinthMm: number
  readonly worktopLiftMm: number
  readonly doorsOpen: boolean
  readonly priceDb: PriceDatabase | null
  readonly dimmed: boolean
  readonly onPress: (placed: PlacedCabinet, event: ThreeEvent<PointerEvent>) => void
  readonly onOpen: () => void
}

export const CabinetMesh = memo(function CabinetMesh({
  placed,
  frontMaterialId,
  plinthMm,
  worktopLiftMm,
  doorsOpen,
  priceDb,
  dimmed,
  onPress,
  onOpen
}: CabinetMeshProps): ReactElement {
  const origin = useFootprintOrigin(placed)
  const geometry = useGeometry(placed, frontMaterialId)
  const { body, fronts } = useMemo(
    () => cabinetParts(geometry, priceDb, doorsOpen, worktopLiftMm),
    [geometry, priceDb, doorsOpen, worktopLiftMm]
  )
  const all = useMemo(() => [...body, ...fronts], [body, fronts])
  const bodyGeometry = useSolid(body, origin)
  const frontGeometry = useSolid(fronts, origin)
  const lines = useLines(all, origin)
  const { solid, dimmed: faded, lines: lineMaterial } = surfaces()
  const pointer = dimmed
    ? {}
    : {
        onPointerDown: (event: ThreeEvent<PointerEvent>) => onPress(placed, event),
        onDoubleClick: (event: ThreeEvent<MouseEvent>) => {
          event.stopPropagation()
          onOpen()
        }
      }
  return (
    <group {...groupPose(placed, plinthMm)} {...pointer}>
      {[bodyGeometry, frontGeometry].map((geometry, index) => (
        <mesh
          key={index}
          geometry={geometry}
          material={dimmed ? faded : solid}
          castShadow={!dimmed}
          receiveShadow={!dimmed}
          visible={geometry.index !== null && geometry.index.count > 0}
        />
      ))}
      {!dimmed && <lineSegments geometry={lines} material={lineMaterial} raycast={ignorePointer} />}
    </group>
  )
})

interface SelectionOutlineProps {
  readonly placed: PlacedCabinet
  readonly plinthMm: number
}

export function SelectionOutline({ placed, plinthMm }: SelectionOutlineProps): ReactElement {
  const { widthMm, depthMm } = designFootprintSize(placed.design)
  const { bottomMm, topMm } = placedVerticalInterval(placed, plinthMm)
  const points = useMemo(() => {
    const x = (widthMm / 2 + OUTLINE_MARGIN_MM) / 1000
    const back = -(depthMm / 2 + OUTLINE_MARGIN_MM) / 1000
    const front = (depthMm / 2 + OUTLINE_FRONT_MM) / 1000
    const low = bottomMm === 0 ? 0.002 : (bottomMm - OUTLINE_MARGIN_MM) / 1000
    const high = (topMm + OUTLINE_MARGIN_MM) / 1000
    const corners = [
      [-x, back],
      [x, back],
      [x, front],
      [-x, front]
    ]
    return corners.flatMap(([cornerX, cornerZ], index): [number, number, number][] => {
      const [nextX, nextZ] = corners[(index + 1) % corners.length]
      return [
        [cornerX, low, cornerZ],
        [nextX, low, nextZ],
        [cornerX, high, cornerZ],
        [nextX, high, nextZ],
        [cornerX, low, cornerZ],
        [cornerX, high, cornerZ]
      ]
    })
  }, [widthMm, depthMm, bottomMm, topMm])
  return (
    <group
      position={[placed.positionX / 1000, 0, placed.positionZ / 1000]}
      rotation={[0, (placed.rotationDeg * Math.PI) / 180, 0]}
    >
      <Line
        segments
        points={points}
        color={SELECTION_COLOR}
        lineWidth={2.5}
        depthTest={false}
        transparent
        toneMapped={false}
        renderOrder={9}
        raycast={ignorePointer}
      />
    </group>
  )
}

interface OpenPanelProps {
  readonly panel: PanelBoxInstance
  readonly origin: Vec3
  readonly priceDb: PriceDatabase | null
  readonly picked: boolean
  readonly onPick: (event: ThreeEvent<PointerEvent>) => void
}

function OpenPanel({ panel, origin, priceDb, picked, onPick }: OpenPanelProps): ReactElement {
  const parts = useMemo(() => [panelPart(panel, priceDb)], [panel, priceDb])
  const solid = useSolid(parts, origin)
  const lines = useLines(parts, origin)
  const shared = surfaces()
  return (
    <mesh
      geometry={solid}
      material={picked ? shared.picked : shared.solid}
      castShadow
      receiveShadow
      onPointerDown={onPick}
    >
      <lineSegments geometry={lines} raycast={ignorePointer}>
        {picked ? (
          <lineBasicMaterial key="picked" color={PICKED_LINE_COLOR} />
        ) : (
          <lineBasicMaterial key="plain" vertexColors />
        )}
      </lineSegments>
    </mesh>
  )
}

interface OpenPieceProps {
  readonly placed: PlacedCabinet
  readonly frontMaterialId: string
  readonly plinthMm: number
  readonly priceDb: PriceDatabase | null
  readonly selectedElementId: string | null
  readonly onSelectElement: (elementId: string) => void
  readonly pointerBlocked: () => boolean
}

export function OpenPiece({
  placed,
  frontMaterialId,
  plinthMm,
  priceDb,
  selectedElementId,
  onSelectElement,
  pointerBlocked
}: OpenPieceProps): ReactElement {
  const origin = useFootprintOrigin(placed)
  const geometry = useGeometry(placed, frontMaterialId)
  const { widthMm, depthMm } = designFootprintSize(placed.design)
  const { bottomMm, topMm } = designVerticalExtent(placed.design)
  const heightMm = topMm - bottomMm
  const envelope = useDisposed(
    useMemo(
      () => new BoxGeometry(widthMm / 1000, heightMm / 1000, depthMm / 1000),
      [widthMm, heightMm, depthMm]
    )
  )
  const handles = useSolid(
    useMemo(() => handleParts(geometry), [geometry]),
    origin
  )
  return (
    <group {...groupPose(placed, plinthMm)}>
      {geometry.boxes.map((panel) => {
        const elementId = elementIdOfPart(panel.panelId)
        return (
          <OpenPanel
            key={panel.panelId}
            panel={panel}
            origin={origin}
            priceDb={priceDb}
            picked={elementId === selectedElementId}
            onPick={(event) => {
              if (pointerBlocked()) {
                return
              }
              event.stopPropagation()
              if (event.button === 0) {
                onSelectElement(elementId)
              }
            }}
          />
        )
      })}
      {handles.index !== null && handles.index.count > 0 && (
        <mesh geometry={handles} material={surfaces().solid} raycast={ignorePointer} castShadow />
      )}
      <lineSegments position={[0, heightMm / 2000, 0]} raycast={ignorePointer}>
        <edgesGeometry args={[envelope]} />
        <lineBasicMaterial color={SELECTION_COLOR} toneMapped={false} />
      </lineSegments>
    </group>
  )
}
