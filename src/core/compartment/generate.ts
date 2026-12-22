import { buildDrawer } from '../catalog/drawer'
import {
  backPanel,
  bandOf,
  bottomPanel,
  boxBetween,
  cutPanelToTenth,
  cutToTenth,
  doorHardware,
  hingesPerDoor,
  interiorRearZMm,
  mergeHardware,
  sidePanels,
  topPanel,
  CARCASS_THICKNESS_MM,
  DOOR_THICKNESS_MM,
  FRONT_GAP_MM,
  SHELF_FRONT_SETBACK_MM,
  SHELF_REAR_CLEARANCE_MM,
  SHELF_SIDE_CLEARANCE_MM,
  type CabinetBuild
} from '../catalog/parts'
import { BRACKET_MATERIAL_ID } from '../catalog/wallCabinet'
import type { FootprintSize, VerticalExtentMm } from '../footprint'
import { turnGrain, type HardwareItem, type Panel } from '../panel'
import type { Box3 } from '../units'
import { doorLeafMm, validateCompartmentPieceSpec } from './check'
import {
  areaHeight,
  areaWidth,
  frontAreaOf,
  layoutPiece,
  type Area,
  type CompartmentBox,
  type DividerBox,
  type DoorArea
} from './layout'
import {
  compartmentNumberOf,
  isSplit,
  DRAWER_COUNT,
  INNER_DRAWER_CLEARANCE_MM,
  INNER_DRAWER_FRONT_HEIGHT_MM,
  INNER_DRAWER_SETBACK_MM,
  RAIL_BELOW_TOP_MM,
  RAIL_CLEARANCE_MM,
  RAIL_DIAMETER_MM,
  RAIL_MATERIAL_ID,
  RAIL_SUPPORT_MATERIAL_ID,
  type CompartmentPieceSpec,
  type Leaf
} from './spec'

interface Parts {
  readonly panels: readonly Panel[]
  readonly hardware: readonly HardwareItem[]
}

const NOTHING: Parts = { panels: [], hardware: [] }

function boxOf(area: Area, rearZ: number, frontZ: number): Box3 {
  return boxBetween({ x: area.left, y: area.bottom, z: rearZ }, { x: area.right, y: area.top, z: frontZ })
}

function dividerPanels(spec: CompartmentPieceSpec, dividers: readonly DividerBox[]): readonly Panel[] {
  const reached = new Map<string, number>()
  return dividers.map(({ splitId, direction, area }) => {
    const number = (reached.get(splitId) ?? 0) + 1
    reached.set(splitId, number)
    const role = direction === 'columns' ? 'divider' : 'fixed-shelf'
    const box = boxOf(area, interiorRearZMm(), spec.depthMm)
    return cutPanelToTenth({
      id: `${splitId}-${role}-${number}`,
      role,
      materialId: spec.carcassMaterialId,
      lengthMm: direction === 'columns' ? box.size.y : box.size.x,
      widthMm: box.size.z,
      thicknessMm: CARCASS_THICKNESS_MM,
      edgeBanding: bandOf(spec, ['length-1']),
      box
    })
  })
}

function shelves(spec: CompartmentPieceSpec, leaf: Leaf, area: Area, count: number): Parts {
  const t = CARCASS_THICKNESS_MM
  const openingMm = (areaHeight(area) - count * t) / (count + 1)
  return {
    hardware: [],
    panels: Array.from({ length: count }, (_, index) => {
      const bottom = area.bottom + openingMm + index * (openingMm + t)
      const box = boxOf(
        {
          left: area.left + SHELF_SIDE_CLEARANCE_MM,
          right: area.right - SHELF_SIDE_CLEARANCE_MM,
          bottom,
          top: bottom + t
        },
        interiorRearZMm() + SHELF_REAR_CLEARANCE_MM,
        spec.depthMm - SHELF_FRONT_SETBACK_MM
      )
      return cutPanelToTenth({
        id: `${leaf.id}-shelf-${index + 1}`,
        role: 'shelf',
        materialId: spec.carcassMaterialId,
        lengthMm: box.size.x,
        widthMm: box.size.z,
        thicknessMm: t,
        edgeBanding: bandOf(spec, ['length-1']),
        box: { ...box, size: { ...box.size, y: t } }
      })
    })
  }
}

function drawers(
  spec: CompartmentPieceSpec,
  frontMaterialId: string,
  { area, behindDoor }: CompartmentBox,
  leaf: Leaf,
  count: number
): Parts {
  const face = frontAreaOf(spec, area)
  const heightMm = behindDoor
    ? INNER_DRAWER_FRONT_HEIGHT_MM
    : (areaHeight(face) - (count - 1) * FRONT_GAP_MM) / count
  const widthMm = behindDoor ? areaWidth(area) - 2 * INNER_DRAWER_CLEARANCE_MM : areaWidth(face)
  const lowestMm = behindDoor ? area.bottom + INNER_DRAWER_CLEARANCE_MM : face.bottom
  const centerXMm = (area.left + area.right) / 2
  const first = (compartmentNumberOf(leaf.id) ?? 0) * (DRAWER_COUNT.max + 2)
  const built = Array.from({ length: count }, (_, index) =>
    buildDrawer(
      {
        number: first + index + 1,
        front: {
          centerXMm: behindDoor ? centerXMm : (face.left + face.right) / 2,
          bottomMm: lowestMm + index * (heightMm + FRONT_GAP_MM),
          widthMm,
          heightMm
        },
        bayWidthMm: areaWidth(area),
        bayCenterXMm: centerXMm,
        carcassDepthMm: behindDoor
          ? spec.depthMm - INNER_DRAWER_SETBACK_MM - DOOR_THICKNESS_MM
          : spec.depthMm
      },
      {
        frontMaterialId,
        boxMaterialId: spec.carcassMaterialId,
        bottomMaterialId: spec.backMaterialId,
        edgeBandMaterialId: spec.edgeBandMaterialId
      },
      { cut: cutToTenth, frontGrain: spec.frontGrain, handle: !behindDoor }
    )
  )
  return {
    panels: built.flatMap((drawer) => drawer.panels),
    hardware: built.flatMap((drawer) => drawer.hardware)
  }
}

function contentParts(spec: CompartmentPieceSpec, frontMaterialId: string, box: CompartmentBox): Parts {
  if (isSplit(box.node)) {
    return NOTHING
  }
  const { content } = box.node
  switch (content.type) {
    case 'empty':
      return NOTHING
    case 'shelves':
      return shelves(spec, box.node, box.area, content.count)
    case 'drawers':
      return drawers(spec, frontMaterialId, box, box.node, content.count)
    case 'rail':
      return {
        panels: [],
        hardware: [
          {
            materialId: RAIL_MATERIAL_ID,
            quantity: 1,
            lengthMm: cutToTenth(areaWidth(box.area) - RAIL_CLEARANCE_MM)
          },
          { materialId: RAIL_SUPPORT_MATERIAL_ID, quantity: 1 }
        ]
      }
  }
}

function doorParts(spec: CompartmentPieceSpec, frontMaterialId: string, door: DoorArea): Parts {
  const { group, front } = door
  const leafMm = doorLeafMm(areaWidth(front), group.leaves)
  const panels = Array.from({ length: group.leaves }, (_, index) => {
    const left = front.left + index * (leafMm + FRONT_GAP_MM)
    const box = boxOf(
      { ...front, left, right: left + leafMm },
      spec.depthMm,
      spec.depthMm + DOOR_THICKNESS_MM
    )
    const upright = cutPanelToTenth({
      id: `${door.ownerId}-door-${group.from + 1}-${index + 1}`,
      role: 'door',
      materialId: frontMaterialId,
      lengthMm: box.size.y,
      widthMm: box.size.x,
      thicknessMm: DOOR_THICKNESS_MM,
      edgeBanding: bandOf(spec, ['length-1', 'length-2', 'width-1', 'width-2']),
      box,
      hinge: group.leaves === 1 ? group.hinge : index === 0 ? 'left' : 'right'
    })
    return spec.frontGrain === 'horizontal' ? turnGrain(upright, 'x') : upright
  })
  return { panels, hardware: doorHardware(group.leaves, hingesPerDoor(panels[0].box.size.y)) }
}

function railBox(spec: CompartmentPieceSpec, area: Area): Box3 {
  return {
    center: {
      x: (area.left + area.right) / 2,
      y: area.top - RAIL_BELOW_TOP_MM,
      z: spec.depthMm / 2
    },
    size: {
      x: cutToTenth(areaWidth(area) - RAIL_CLEARANCE_MM),
      y: RAIL_DIAMETER_MM,
      z: RAIL_DIAMETER_MM
    }
  }
}

export function generateCompartmentPiece(
  spec: CompartmentPieceSpec,
  frontMaterialId: string
): CabinetBuild {
  const errors = validateCompartmentPieceSpec(spec)
  if (errors.length > 0) {
    throw new Error(`invalid compartment piece: ${errors.join('; ')}`)
  }
  const layout = layoutPiece(spec)
  const dividers = dividerPanels(spec, layout.dividers)
  const contents = layout.compartments.map((box) => contentParts(spec, frontMaterialId, box))
  const doors = layout.doors.map((door) => doorParts(spec, frontMaterialId, door))
  const uprights = 2 + dividers.filter((panel) => panel.role === 'divider').length
  const panels = [
    ...[...sidePanels(spec), bottomPanel(spec), topPanel(spec), backPanel(spec)].map(cutPanelToTenth),
    ...dividers,
    ...[...contents, ...doors].flatMap((parts) => parts.panels)
  ]
  const rails = layout.compartments.flatMap(({ node, area }) =>
    !isSplit(node) && node.content.type === 'rail' ? [railBox(spec, area)] : []
  )
  return {
    panels,
    hardware: mergeHardware([
      ...[...doors, ...contents].flatMap((parts) => parts.hardware),
      ...(spec.mountingHeightMm > 0 ? [{ materialId: BRACKET_MATERIAL_ID, quantity: uprights }] : [])
    ]),
    boundingSizeMm: {
      x: spec.widthMm,
      y: spec.heightMm,
      z: panels.reduce((front, { box }) => Math.max(front, box.center.z + box.size.z / 2), spec.depthMm)
    },
    ...(rails.length > 0 ? { rails } : {})
  }
}

export function compartmentPieceFootprintSize(spec: CompartmentPieceSpec): FootprintSize {
  return { widthMm: spec.widthMm, depthMm: spec.depthMm }
}

export function compartmentPieceVerticalExtent(spec: CompartmentPieceSpec): VerticalExtentMm {
  return { bottomMm: spec.mountingHeightMm, topMm: spec.mountingHeightMm + spec.heightMm }
}
