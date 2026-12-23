import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type RefObject
} from 'react'
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { BackSide, NoToneMapping, Plane, Raycaster, Vector2, Vector3 } from 'three'
import {
  designMountingHeightMm,
  designWithMountingHeightMm,
  isCompartmentPieceDesign,
  isCustomPieceDesign
} from '@core/design'
import {
  elementAnchor,
  nudgeElement,
  pieceElementKind,
  removeDrawer,
  removePanel,
  CUSTOM_PIECE_KIND
} from '@core/customPiece'
import { commitPieceEdit } from '@core/customPieceFit'
import { worktopLiftMm } from '@core/geometry/appliances'
import { carcassBottomMm, frontDirection, placedCabinetRect } from '@core/footprint'
import { wallOf } from '@core/placement'
import { effectiveFrontMaterialId, findPlacedCabinet, type PlacedCabinet } from '@core/scene'
import { usePlinths, useWorktops } from '@state/selectors'
import { useAppStore } from '@state/store'
import { PieceIn3D } from '../compartment/PieceIn3D'
import { useT } from '../i18n'
import { finishPiece } from '../savedPieces/savedPieces'
import { isFieldPending } from '../panels/pendingField'
import { CameraRig } from './CameraRig'
import { usePictureRequest } from './designPicture'
import { kitchenSide, rightAlongWall, wallNormal } from './framing'
import { controlOwnsCommand, focusedControl, keyCommand, nudgeDistanceMm } from './keymap'
import { visibleOnWall } from './labels'
import { DimensionChains } from './DimensionChain'
import { MountingGizmo } from './MountingGizmo'
import { ElementGizmo, type GizmoHandle } from './ElementGizmo'
import { CabinetMesh, OpenPiece, SelectionOutline } from './PlacedCabinetMesh'
import { RoomLight, RoomView } from './RoomView'
import { ViewBar } from './ViewBar'
import { LabelProjector, useLabelSet, WidthLabels, type LabelSet } from './WidthLabels'
import { RowPartsView } from './WorktopView'
import './viewport.css'

/** Horizontal drag plane at a given height (meters); y = 0 for floor kinds. */
function planeAtHeight(heightMeters: number): Plane {
  return new Plane(new Vector3(0, 1, 0), -heightMeters)
}

interface DragState {
  cabinetId: string
  offsetX: number
  offsetZ: number
  attemptedX: number
  attemptedZ: number
  readonly alongWall: 'x' | 'z' | null
  /** The cabinet's own bottom, or its front when a wall is seen straight on: dragging must not parallax. */
  readonly plane: Plane
}

const BACKGROUND = '#e9e7e1'
const RENDERER = { toneMapping: NoToneMapping } as const
const CLICK_TOLERANCE_PX = 5

function frontPlane(placed: PlacedCabinet): Plane {
  const rect = placedCabinetRect(placed)
  const { x, z } = frontDirection(placed.rotationDeg)
  return new Plane().setFromNormalAndCoplanarPoint(
    new Vector3(x, 0, z),
    new Vector3(
      (x > 0 ? rect.maxX : rect.minX) / 1000,
      0,
      (z > 0 ? rect.maxZ : rect.minZ) / 1000
    )
  )
}

interface SceneContentsProps {
  readonly visible: readonly PlacedCabinet[]
  readonly labels: LabelSet
  readonly labelLayerRef: RefObject<HTMLDivElement | null>
}

function SceneContents({ visible: inView, labels, labelLayerRef }: SceneContentsProps): ReactElement {
  const scene = useAppStore((state) => state.scene)
  const picturing = usePictureRequest((state) => state.request !== null)
  const visible = picturing ? scene.cabinets : inView
  const selectedCabinetId = useAppStore((state) => (picturing ? null : state.selectedCabinetId))
  const editingPieceId = useAppStore((state) => (picturing ? null : state.editor.editingPieceId))
  const selectedElementId = useAppStore((state) => (picturing ? null : state.editor.selectedElementId))
  const selectCabinet = useAppStore((state) => state.selectCabinet)
  const selectElement = useAppStore((state) => state.selectElement)
  const enterPieceEditor = useAppStore((state) => state.enterPieceEditor)
  const moveSelected = useAppStore((state) => state.moveSelected)
  const dropSelected = useAppStore((state) => state.dropSelected)
  const rotateSelected = useAppStore((state) => state.rotateSelected)
  const updateSelectedDesign = useAppStore((state) => state.updateSelectedDesign)
  const nudgeSelected = useAppStore((state) => state.nudgeSelected)
  /** Keeps the vertical arrow mounted for the whole drag, even past the point where the item lands on the floor. */
  const [mountingDrag, setMountingDrag] = useState(false)
  const beginGesture = useAppStore((state) => state.beginGesture)
  const endGesture = useAppStore((state) => state.endGesture)
  const cancelGesture = useAppStore((state) => state.cancelGesture)
  const undo = useAppStore((state) => state.undo)
  const redo = useAppStore((state) => state.redo)
  const deleteSelected = useAppStore((state) => state.deleteSelected)
  const duplicateSelected = useAppStore((state) => state.duplicateSelected)
  const selectedCompartmentIds = useAppStore((state) => state.editor.selectedCompartmentIds)
  const pieceDoorsHidden = useAppStore((state) => state.pieceDoorsHidden)
  const selectCompartment = useAppStore((state) => state.selectCompartment)
  const chosenView = useAppStore((state) => state.view)
  const view = picturing ? '3d' : chosenView
  const frontWall = useAppStore((state) => state.frontWall)
  const doorsOpen = useAppStore((state) => state.doorsOpen)
  const priceDb = useAppStore((state) => state.priceDb)
  const showDimensions = useAppStore((state) => state.showDimensions)
  const toggleDimensions = useAppStore((state) => state.toggleDimensions)
  const snapHint = useAppStore((state) => state.snapHint)
  const slabs = useWorktops()
  const plinths = usePlinths()
  const editing = editingPieceId !== null

  const { camera, gl, invalidate } = useThree()
  const controlsRef = useRef<OrbitControlsImpl | null>(null)
  const raycaster = useMemo(() => new Raycaster(), [])
  const dragRef = useRef<DragState | null>(null)
  const [dragging, setDragging] = useState(false)
  /**
   * The mounted gizmo, if any. Its control and r3f's picking listen to the
   * same canvas, so a press on a handle must not also reach the meshes or
   * the floor catcher (a panel would be reselected, or the selection
   * cleared and the gizmo unmounted mid-drag).
   */
  const gizmoRef = useRef<GizmoHandle | null>(null)
  const setGizmoHandle = useCallback((handle: GizmoHandle | null): void => {
    gizmoRef.current = handle
  }, [])
  const pointerOnGizmo = useCallback((): boolean => gizmoRef.current?.isActive() ?? false, [])

  useLayoutEffect(() => {
    gl.shadowMap.autoUpdate = false
    const redraw = (): void => {
      gl.shadowMap.needsUpdate = true
      invalidate()
    }
    gl.domElement.addEventListener('webglcontextrestored', redraw)
    return () => gl.domElement.removeEventListener('webglcontextrestored', redraw)
  }, [gl, invalidate])

  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true
  }, [gl, scene, visible, slabs, plinths, priceDb, doorsOpen, view, frontWall, editingPieceId, pieceDoorsHidden, picturing])

  useLayoutEffect(() => invalidate())

  const pointOnPlaneMm = (event: PointerEvent, plane: Plane): { x: number; z: number } | null => {
    const rect = gl.domElement.getBoundingClientRect()
    const ndc = new Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    )
    raycaster.setFromCamera(ndc, camera)
    const point = new Vector3()
    if (raycaster.ray.intersectPlane(plane, point) === null) {
      return null
    }
    return { x: point.x * 1000, z: point.z * 1000 }
  }

  // A drag is one undo gesture: frames move the cabinet without recording,
  // the drop records the pre-drag scene as one entry, Escape restores it.
  const startDrag = (placed: PlacedCabinet, event: ThreeEvent<PointerEvent>): void => {
    if (pointerOnGizmo()) {
      return
    }
    event.stopPropagation()
    selectCabinet(placed.id)
    if (event.button !== 0) {
      return
    }
    const alongX = placed.rotationDeg === 0 || placed.rotationDeg === 180
    const plane =
      view === 'front' ? frontPlane(placed) : planeAtHeight(carcassBottomMm(placed, scene.plinth.heightMm) / 1000)
    const grabPoint = pointOnPlaneMm(event.nativeEvent, plane)
    if (grabPoint === null) {
      return
    }
    dragRef.current = {
      cabinetId: placed.id,
      offsetX: placed.positionX - grabPoint.x,
      offsetZ: placed.positionZ - grabPoint.z,
      attemptedX: placed.positionX,
      attemptedZ: placed.positionZ,
      alongWall: view !== 'front' ? null : alongX ? 'x' : 'z',
      plane
    }
    if (controlsRef.current !== null) {
      controlsRef.current.enabled = false
    }
    beginGesture()
    setDragging(true)
  }

  const startDragRef = useRef(startDrag)
  startDragRef.current = startDrag
  const onPress = useCallback((placed: PlacedCabinet, event: ThreeEvent<PointerEvent>): void => {
    startDragRef.current(placed, event)
  }, [])

  const finishDrag = useCallback((): void => {
    dragRef.current = null
    if (controlsRef.current !== null) {
      controlsRef.current.enabled = true
    }
    setDragging(false)
  }, [])

  /** Escape mid-drag: the cabinet returns to where it was picked up (Blender/Fusion convention). */
  const cancelDrag = useCallback((): void => {
    if (dragRef.current === null) {
      return
    }
    cancelGesture()
    finishDrag()
  }, [cancelGesture, finishDrag])

  useEffect(() => {
    if (!dragging) {
      return
    }
    const onPointerMove = (event: PointerEvent): void => {
      const drag = dragRef.current
      if (drag === null) {
        return
      }
      const point = pointOnPlaneMm(event, drag.plane)
      if (point === null) {
        return
      }
      if (drag.alongWall !== 'z') {
        drag.attemptedX = point.x + drag.offsetX
      }
      if (drag.alongWall !== 'x') {
        drag.attemptedZ = point.z + drag.offsetZ
      }
      moveSelected(drag.attemptedX, drag.attemptedZ)
    }
    const onPointerUp = (): void => {
      const drag = dragRef.current
      if (drag !== null) {
        dropSelected(drag.attemptedX, drag.attemptedZ)
      }
      endGesture()
      finishDrag()
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
    }
  }, [dragging, moveSelected, dropSelected, endGesture, finishDrag])

  // Keyboard: the map lives in keymap.ts. Undo/redo are store no-ops during
  // a gesture; Escape cancels a running drag before it means "leave the editor".
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const command = keyCommand(event)
      if (command === null || controlOwnsCommand(focusedControl(event.target), command, isFieldPending())) {
        return
      }
      if (typeof command === 'object') {
        if (gizmoRef.current?.isDragging() ?? false) {
          return
        }
        const {
          scene: current,
          editor,
          selectedCabinetId: selectedId,
          view: currentView,
          frontWall: currentWall
        } = useAppStore.getState()
        const distance = nudgeDistanceMm(command)
        const piece = editor.editingPieceId === null ? undefined : findPlacedCabinet(current, editor.editingPieceId)
        if (piece !== undefined) {
          // Edit mode: the selected element of the open piece, in the piece's
          // own axes (the gizmo's), through the same clamp; a key burst is
          // one undo entry. A drawer front stands on the face: depth keys do
          // nothing for it (and record nothing).
          const elementId = editor.selectedElementId
          if (isCustomPieceDesign(piece.design) && elementId !== null) {
            const anchor = elementAnchor(piece.design.spec, elementId)
            if (anchor === null) {
              return
            }
            event.preventDefault()
            if (anchor.axes.includes(command.axis)) {
              const spec = piece.design.spec
              updateSelectedDesign(
                {
                  kind: CUSTOM_PIECE_KIND,
                  // A nudged shell panel claims its space like a dragged one (Phase 12).
                  spec: commitPieceEdit(spec, nudgeElement(spec, elementId, { [command.axis]: distance }))
                },
                `nudge:${elementId}`
              )
            }
          }
          return
        }
        // Scene mode: the selected cabinet on the floor in world axes, through
        // the gate (near a wall or a neighbour it re-snaps flush); PgUp/PgDn
        // move a hanging item's mounting height through clamp and gate.
        const cabinet = selectedId === null ? undefined : findPlacedCabinet(current, selectedId)
        if (cabinet === undefined) {
          return
        }
        if (command.axis === 'y') {
          const height = designMountingHeightMm(cabinet.design)
          const hung = height === null ? null : designWithMountingHeightMm(cabinet.design, height + distance)
          if (hung !== null) {
            event.preventDefault()
            updateSelectedDesign(hung, 'nudge:mounting')
          }
          return
        }
        event.preventDefault()
        if (currentView === 'front') {
          if (command.axis === 'x') {
            const right = rightAlongWall(wallNormal(current.room, currentWall))
            nudgeSelected(right.x * distance, right.z * distance)
          }
          return
        }
        nudgeSelected(command.axis === 'x' ? distance : 0, command.axis === 'z' ? distance : 0)
        return
      }
      switch (command) {
        case 'undo':
          event.preventDefault()
          undo()
          break
        case 'redo':
          event.preventDefault()
          redo()
          break
        case 'delete':
        case 'duplicate': {
          event.preventDefault()
          const { scene: current, editor, gestureBase } = useAppStore.getState()
          if (event.repeat || gestureBase !== null) {
            break
          }
          if (editor.editingPieceId === null) {
            if (command === 'delete') {
              deleteSelected()
            } else {
              duplicateSelected()
            }
            break
          }
          const design = findPlacedCabinet(current, editor.editingPieceId)?.design
          const elementId = editor.selectedElementId
          if (command === 'delete' && elementId !== null && design !== undefined && isCustomPieceDesign(design)) {
            const { spec } = design
            const rest = pieceElementKind(elementId) === 'drawer' ? removeDrawer(spec, elementId) : removePanel(spec, elementId)
            updateSelectedDesign({ kind: CUSTOM_PIECE_KIND, spec: commitPieceEdit(spec, rest) })
          }
          break
        }
        case 'rotate':
          rotateSelected() // a no-op while a piece is open
          break
        case 'toggle-dimensions': {
          const { scene: current, editor } = useAppStore.getState()
          const piece = editor.editingPieceId === null ? undefined : findPlacedCabinet(current, editor.editingPieceId)
          if (piece === undefined || isCustomPieceDesign(piece.design)) {
            toggleDimensions()
          }
          break
        }
        case 'escape':
          // Whatever is being dragged goes back first; only then does
          // Escape mean "leave the editor".
          if (gizmoRef.current?.isDragging() ?? false) {
            gizmoRef.current?.cancel()
          } else if (dragRef.current !== null) {
            cancelDrag()
          } else if (useAppStore.getState().editor.selectedCompartmentIds.length > 0) {
            selectCompartment(null)
          } else {
            finishPiece()
          }
          break
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    undo,
    redo,
    rotateSelected,
    toggleDimensions,
    selectCompartment,
    cancelDrag,
    updateSelectedDesign,
    nudgeSelected,
    deleteSelected,
    duplicateSelected
  ])

  const editedPiece = editingPieceId === null ? undefined : findPlacedCabinet(scene, editingPieceId)
  // Scene mode: the vertical arrow on the selected item while it hangs (and
  // for the rest of a drag that just put it on the floor).
  const selectedCabinet = selectedCabinetId === null ? undefined : findPlacedCabinet(scene, selectedCabinetId)
  const selectedMountingMm = selectedCabinet === undefined ? null : designMountingHeightMm(selectedCabinet.design)
  const showMountingGizmo =
    !editing && view !== 'top' && selectedCabinet !== undefined && (selectedMountingMm !== null || mountingDrag)
  const lifts = useMemo(
    () =>
      new Map(
        scene.cabinets.map((placed) => [placed.id, worktopLiftMm(slabs, placed, scene.plinth.heightMm)])
      ),
    [scene, slabs]
  )
  const kitchen = useMemo(() => kitchenSide(scene), [scene])
  const visibleIds = useMemo(() => new Set(visible.map((placed) => placed.id)), [visible])
  const shownSlabs = useMemo(
    () => slabs.filter((slab) => slab.memberIds.some((id) => visibleIds.has(id))),
    [slabs, visibleIds]
  )
  const shownPlinths = useMemo(
    () => plinths.filter((strip) => strip.memberIds.some((id) => visibleIds.has(id))),
    [plinths, visibleIds]
  )
  const [ownPlinths, otherPlinths] = useMemo(() => {
    const isOwn = ({ memberIds }: (typeof shownPlinths)[number]): boolean =>
      editingPieceId !== null && memberIds.includes(editingPieceId)
    return [shownPlinths.filter(isOwn), shownPlinths.filter((strip) => !isOwn(strip))]
  }, [shownPlinths, editingPieceId])

  const missPressRef = useRef<{ readonly x: number; readonly y: number } | null>(null)
  useEffect(() => {
    const onPointerUp = (event: PointerEvent): void => {
      const press = missPressRef.current
      missPressRef.current = null
      if (press === null || Math.hypot(event.clientX - press.x, event.clientY - press.y) > CLICK_TOLERANCE_PX) {
        return
      }
      if (useAppStore.getState().editor.editingPieceId !== null) {
        selectElement(null)
        selectCompartment(null)
      } else {
        selectCabinet(null)
      }
    }
    window.addEventListener('pointerup', onPointerUp)
    return () => window.removeEventListener('pointerup', onPointerUp)
  }, [selectCabinet, selectElement, selectCompartment])

  return (
    <>
      <color attach="background" args={[BACKGROUND]} />
      <RoomLight room={scene.room} wall={view === 'front' ? frontWall : kitchen.wall} side={kitchen.side} />
      <CameraRig controlsRef={controlsRef} />
      <LabelProjector labels={labels} layerRef={labelLayerRef} view={view} />

      {visible.map((placed) =>
        placed.id === editingPieceId && isCompartmentPieceDesign(placed.design) ? (
          <PieceIn3D
            key={placed.id}
            placed={placed}
            spec={placed.design.spec}
            frontMaterialId={effectiveFrontMaterialId(scene, placed)}
            plinthMm={scene.plinth.heightMm}
            priceDb={priceDb}
            doorsHidden={pieceDoorsHidden}
            selectedIds={selectedCompartmentIds}
            onSelect={selectCompartment}
          />
        ) : placed.id === editingPieceId ? (
          <OpenPiece
            key={placed.id}
            placed={placed}
            frontMaterialId={effectiveFrontMaterialId(scene, placed)}
            plinthMm={scene.plinth.heightMm}
            priceDb={priceDb}
            selectedElementId={selectedElementId}
            onSelectElement={selectElement}
            pointerBlocked={pointerOnGizmo}
          />
        ) : (
          <CabinetMesh
            key={placed.id}
            placed={placed}
            frontMaterialId={effectiveFrontMaterialId(scene, placed)}
            plinthMm={scene.plinth.heightMm}
            worktopLiftMm={lifts.get(placed.id) ?? 0}
            doorsOpen={doorsOpen}
            priceDb={priceDb}
            dimmed={editing}
            onPress={onPress}
            onOpen={enterPieceEditor}
          />
        )
      )}
      {!editing && selectedCabinet !== undefined && visibleIds.has(selectedCabinet.id) && (
        <SelectionOutline placed={selectedCabinet} plinthMm={scene.plinth.heightMm} />
      )}

      {/* The translate gizmo on the selected element (a panel or a drawer) of the open piece, and its dimension chains. */}
      {editedPiece !== undefined &&
        isCustomPieceDesign(editedPiece.design) &&
        selectedElementId !== null &&
        elementAnchor(editedPiece.design.spec, selectedElementId) !== null && (
          <>
            <ElementGizmo
              key={selectedElementId}
              placed={editedPiece}
              spec={editedPiece.design.spec}
              elementId={selectedElementId}
              plinthMm={scene.plinth.heightMm}
              onHandle={setGizmoHandle}
            />
            {showDimensions && (
              <DimensionChains
                placed={editedPiece}
                spec={editedPiece.design.spec}
                elementId={selectedElementId}
                plinthMm={scene.plinth.heightMm}
                snappedAxis={snapHint?.axis ?? null}
              />
            )}
          </>
        )}

      {/* The vertical arrow on a hanging item: drags its mounting height. */}
      {showMountingGizmo && selectedCabinet !== undefined && visibleIds.has(selectedCabinet.id) && (
        <MountingGizmo
          key={view}
          placed={selectedCabinet}
          mountingHeightMm={selectedMountingMm ?? 0}
          onHandle={setGizmoHandle}
          onDragChange={setMountingDrag}
        />
      )}

      {/* Derived from the scene, never picked: a click on a slab reaches the cabinet under it. */}
      <RowPartsView slabs={shownSlabs} plinths={otherPlinths} priceDb={priceDb} dimmed={editing} />
      {ownPlinths.length > 0 && <RowPartsView slabs={[]} plinths={ownPlinths} priceDb={priceDb} dimmed={false} />}

      <RoomView room={scene.room} view={view} frontWall={frontWall} />

      <mesh
        visible={false}
        onPointerDown={(event) => {
          if (!pointerOnGizmo() && event.button === 0) {
            missPressRef.current = { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY }
          }
        }}
      >
        <boxGeometry args={[400, 400, 400]} />
        <meshBasicMaterial side={BackSide} />
      </mesh>
    </>
  )
}

export function Viewport(): ReactElement {
  const t = useT()
  const scene = useAppStore((state) => state.scene)
  const view = useAppStore((state) => state.view)
  const step = useAppStore((state) => state.step)
  const frontWall = useAppStore((state) => state.frontWall)
  const selectedId = useAppStore((state) => state.selectedCabinetId)
  const editing = useAppStore((state) => state.editor.editingPieceId !== null)
  const startersOpen = useAppStore((state) => state.startersOpen)
  const labelLayerRef = useRef<HTMLDivElement | null>(null)
  const visible = useMemo(
    () => (view === 'front' ? visibleOnWall(scene, frontWall, wallOf) : scene.cabinets),
    [scene, view, frontWall]
  )
  const labels = useLabelSet(scene, visible, view, editing ? null : selectedId)
  return (
    <div className="v-view">
      <Canvas frameloop="demand" shadows="percentage" gl={RENDERER}>
        <SceneContents visible={visible} labels={labels} labelLayerRef={labelLayerRef} />
      </Canvas>
      <WidthLabels labels={labels} layerRef={labelLayerRef} />
      {!editing && <ViewBar />}
      {step === 'cabinets' && !startersOpen && scene.cabinets.length === 0 && <p className="v-empty">{t('view.empty')}</p>}
    </div>
  )
}
