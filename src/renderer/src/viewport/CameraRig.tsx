import { useLayoutEffect, useMemo, useRef, type ReactElement, type RefObject } from 'react'
import { OrbitControls } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { MOUSE, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import { isCompartmentPieceDesign } from '@core/design'
import type { RoomDesign } from '@core/room'
import { findPlacedCabinet } from '@core/scene'
import { useAppStore, type ViewMode } from '@state/store'
import {
  lookDirection,
  obliqueDirection,
  orthographicFrame,
  perspectiveFrame,
  pieceBounds,
  sceneBounds,
  showsDepth,
  wallNormal,
  wallSegment,
  type BoundsMm,
  type Insets,
  type ViewSize
} from './framing'
import { PictureTaker } from './PictureTaker'

const FOV_DEG = 36
const FLAT_CAMERA_DISTANCE_M = 40
const POSE_TOLERANCE = 1e-3
const INSETS: Readonly<Record<ViewMode, Insets>> = {
  '3d': { top: 64, bottom: 100, side: 24 },
  front: { top: 72, bottom: 156, side: 32 },
  top: { top: 72, bottom: 96, side: 32 }
}
const PANEL_PIECE_INSETS: Insets = { top: 70, bottom: 110, side: 110 }
const DIVIDED_PIECE_INSETS: Insets = { top: 100, bottom: 40, side: 60 }
const PAN_WITH_LEFT = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }
const ORBIT_WITH_LEFT = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }

interface Rig {
  readonly camera: PerspectiveCamera | OrthographicCamera
  readonly target: Vector3
}

interface Pose {
  readonly position: Vector3
  readonly target: Vector3
  readonly zoom: number
}

function createRigs(): Readonly<Record<ViewMode, Rig>> {
  const perspective = new PerspectiveCamera(FOV_DEG, 1, 0.05, 200)
  perspective.position.set(3, 3, 6)
  const front = new OrthographicCamera(-1, 1, 1, -1, 0.1, 2 * FLAT_CAMERA_DISTANCE_M)
  const top = new OrthographicCamera(-1, 1, 1, -1, 0.1, 2 * FLAT_CAMERA_DISTANCE_M)
  top.up.set(0, 0, -1)
  for (const camera of [perspective, front, top]) {
    Object.assign(camera, { manual: true })
  }
  return {
    '3d': { camera: perspective, target: new Vector3() },
    front: { camera: front, target: new Vector3() },
    top: { camera: top, target: new Vector3() }
  }
}

function poseOf({ camera, target }: Rig): Pose {
  return { position: camera.position.clone(), target: target.clone(), zoom: camera.zoom }
}

function applyPose({ camera, target }: Rig, pose: Pose): void {
  camera.position.copy(pose.position)
  camera.zoom = pose.zoom
  target.copy(pose.target)
  camera.updateProjectionMatrix()
}

function atPose(rig: Rig, pose: Pose | null): boolean {
  return (
    pose !== null &&
    rig.camera.position.distanceTo(pose.position) < POSE_TOLERANCE &&
    rig.target.distanceTo(pose.target) < POSE_TOLERANCE &&
    Math.abs(rig.camera.zoom - pose.zoom) < POSE_TOLERANCE
  )
}

function fitShape(camera: PerspectiveCamera | OrthographicCamera, size: ViewSize): void {
  if (camera instanceof PerspectiveCamera) {
    camera.aspect = size.width / size.height
  } else {
    camera.left = -size.width / 2
    camera.right = size.width / 2
    camera.top = size.height / 2
    camera.bottom = -size.height / 2
  }
  camera.updateProjectionMatrix()
}

interface Shown {
  readonly room: RoomDesign
  readonly bounds: BoundsMm
  readonly direction: Vector3
}

function shownNow(): Shown {
  const { scene } = useAppStore.getState()
  return { room: scene.room, bounds: sceneBounds(scene), direction: lookDirection(scene) }
}

function frameView(view: ViewMode, rig: Rig, size: ViewSize, shown: Shown): void {
  const { scene, frontWall } = useAppStore.getState()
  const { camera, target } = rig
  if (view === '3d') {
    const frame = perspectiveFrame(shown.bounds, shown.direction, FOV_DEG, size, INSETS[view])
    camera.position.copy(frame.position)
    target.copy(frame.target)
    return
  }
  const { room } = scene
  const wall = wallSegment(room, frontWall)
  const normal = view === 'top' ? new Vector3(0, 1, 0) : wallNormal(room, frontWall)
  const frame =
    view === 'top'
      ? orthographicFrame(room.widthMm, room.lengthMm, new Vector3(), camera.up, size, INSETS[view])
      : orthographicFrame(
          wall.toMm - wall.fromMm,
          room.wallHeightMm,
          new Vector3(0, room.wallHeightMm / 2000, 0),
          camera.up,
          size,
          INSETS[view]
        )
  target.copy(frame.target)
  camera.position.copy(target).addScaledVector(normal, FLAT_CAMERA_DISTANCE_M)
  camera.zoom = frame.pixelsPerMeter
  camera.updateProjectionMatrix()
}

function framePiece(id: string, { camera, target }: Rig, size: ViewSize, turnToFront: boolean): void {
  const { scene } = useAppStore.getState()
  const placed = findPlacedCabinet(scene, id)
  if (placed === undefined) {
    return
  }
  const current = camera.position.clone().sub(target)
  const frame = perspectiveFrame(
    pieceBounds(placed, scene.plinth.heightMm),
    !turnToFront && showsDepth(placed, current) ? current : obliqueDirection(scene, placed, current),
    FOV_DEG,
    size,
    isCompartmentPieceDesign(placed.design) ? DIVIDED_PIECE_INSETS : PANEL_PIECE_INSETS
  )
  camera.position.copy(frame.position)
  target.copy(frame.target)
}

interface Seen {
  readonly view: ViewMode
  readonly frontWall: string
  readonly nonce: number
  readonly editingId: string | null
  readonly pieceKey: string
  readonly rotationDeg: number | null
}

export function CameraRig({
  controlsRef
}: {
  readonly controlsRef: RefObject<OrbitControlsImpl | null>
}): ReactElement {
  const view = useAppStore((state) => state.view)
  const frontWall = useAppStore((state) => state.frontWall)
  const nonce = useAppStore((state) => state.fitViewNonce)
  const room = useAppStore((state) => state.scene.room)
  const editingId = useAppStore((state) => state.editor.editingPieceId)
  const pieceKey = useAppStore((state) => {
    const piece = editingId === null ? undefined : findPlacedCabinet(state.scene, editingId)
    return piece === undefined ? '' : Object.values(pieceBounds(piece, state.scene.plinth.heightMm)).join('|')
  })
  const rotationDeg = useAppStore((state) =>
    editingId === null ? null : (findPlacedCabinet(state.scene, editingId)?.rotationDeg ?? null)
  )
  const set = useThree((state) => state.set)
  const invalidate = useThree((state) => state.invalidate)
  const width = useThree((state) => state.size.width)
  const height = useThree((state) => state.size.height)
  const rigs = useMemo(createRigs, [])
  const rig = rigs[view]
  const seen = useRef<Seen | null>(null)
  const framed = useRef<Pose | null>(null)
  const shown = useRef<Shown | null>(null)
  const pieceFramed = useRef<Pose | null>(null)
  const beforeEdit = useRef<{ readonly pose: Pose; readonly untouched: boolean } | null>(null)

  useLayoutEffect(() => {
    set({ camera: rig.camera as PerspectiveCamera & { manual?: boolean } })
  }, [set, rig])

  useLayoutEffect(() => {
    const controls = controlsRef.current
    if (controls === null || width === 0 || height === 0) {
      return
    }
    const size = { width, height }
    const before = seen.current
    const now: Seen = { view, frontWall, nonce, editingId, pieceKey, rotationDeg }
    seen.current = now
    controls.target = rig.target
    fitShape(rig.camera, size)

    const frame = (content = shownNow()): void => {
      shown.current = content
      frameView(view, rig, size, content)
      framed.current = poseOf(rig)
    }
    const fresh = before === null || before.nonce !== nonce
    if (editingId !== null) {
      if (before === null || before.editingId === null) {
        if (before === null) {
          frame()
        }
        beforeEdit.current = { pose: poseOf(rig), untouched: atPose(rig, framed.current) }
      }
      const turned = before?.editingId !== editingId || before.rotationDeg !== rotationDeg
      if (turned || before.pieceKey !== pieceKey || atPose(rig, pieceFramed.current)) {
        framePiece(editingId, rig, size, turned)
        pieceFramed.current = poseOf(rig)
      }
    } else if (!fresh && before.editingId !== null && beforeEdit.current !== null) {
      applyPose(rigs['3d'], beforeEdit.current.pose)
      framed.current = beforeEdit.current.untouched ? beforeEdit.current.pose : null
      beforeEdit.current = null
      if (view !== '3d') {
        frame()
      }
    } else if (fresh || (view !== '3d' && (before.view !== view || before.frontWall !== frontWall))) {
      beforeEdit.current = null
      frame()
    } else if (before.view === view && atPose(rig, framed.current)) {
      frame(shown.current?.room === useAppStore.getState().scene.room ? shown.current : undefined)
    } else if (before.view !== view) {
      framed.current = null
    }
    controls.update()
    invalidate()
  }, [
    controlsRef,
    invalidate,
    rigs,
    rig,
    view,
    frontWall,
    nonce,
    editingId,
    pieceKey,
    rotationDeg,
    width,
    height,
    room.widthMm,
    room.lengthMm,
    room.wallHeightMm
  ])

  const flat = view !== '3d'
  const roomSpanM = Math.hypot(room.widthMm, room.lengthMm) / 1000
  return (
    <>
      <PictureTaker camera={rigs['3d'].camera} />
      <OrbitControls
        key={view}
        ref={controlsRef}
        camera={rig.camera}
        makeDefault
        enableDamping={!flat}
        enableRotate={!flat}
        screenSpacePanning
        mouseButtons={flat ? PAN_WITH_LEFT : ORBIT_WITH_LEFT}
        minDistance={flat ? 0 : 0.4}
        maxDistance={flat ? Infinity : Math.max(12, roomSpanM * 3)}
        minZoom={20}
        maxZoom={2000}
        maxPolarAngle={flat ? Math.PI : Math.PI / 2 - 0.01}
      />
    </>
  )
}
