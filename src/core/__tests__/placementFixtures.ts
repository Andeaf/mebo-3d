import { expect } from 'vitest'
import { createDefaultDesign, type CabinetKind } from '@core/catalog/registry'
import { designWithWidthMm } from '@core/design'
import { placedCabinetRect, sceneHasOverlap } from '@core/footprint'
import { placeNew, type NewCabinet, type Placed, type PlacementResult, type PlacementTarget, type Refusal } from '@core/placement'
import { createDefaultRoom, roomContainsRect, type RoomDesign } from '@core/room'
import type { PlacedCabinet, RotationDegrees, SceneDesign } from '@core/scene'
import { createDefaultWorktopSettings } from '@core/worktop'
import { WHITE } from './sceneFixtures'

export const ROOM = createDefaultRoom()

export function sceneOf(cabinets: readonly PlacedCabinet[], room: RoomDesign = ROOM, plinthMm = 0): SceneDesign {
  return {
    room,
    worktop: createDefaultWorktopSettings(),
    cabinets,
    frontMaterialId: WHITE,
    plinth: { heightMm: plinthMm, materialId: WHITE }
  }
}

export function unit(id: string, kind: CabinetKind = 'base-cabinet', widthMm?: number): NewCabinet {
  const design = createDefaultDesign(kind)
  return {
    id,
    design: widthMm === undefined ? design : designWithWidthMm(design, widthMm),
    frontMaterialId: null, pieceId: null
  }
}

function depthOf(added: NewCabinet): number {
  const rect = placedCabinetRect({ ...added, positionX: 0, positionZ: 0, rotationDeg: 0 })
  return rect.maxZ - rect.minZ
}

export function onBack(added: NewCabinet, minX: number, widthMm: number, room: RoomDesign = ROOM): PlacedCabinet {
  return {
    ...added,
    positionX: minX + widthMm / 2,
    positionZ: -room.lengthMm / 2 + depthOf(added) / 2,
    rotationDeg: 0
  }
}

export function onSide(
  added: NewCabinet,
  side: 'left' | 'right',
  minZ: number,
  widthMm: number,
  room: RoomDesign = ROOM
): PlacedCabinet {
  const fromCentre = room.widthMm / 2 - depthOf(added) / 2
  const rotationDeg: RotationDegrees = side === 'left' ? 90 : 270
  return {
    ...added,
    positionX: side === 'left' ? -fromCentre : fromCentre,
    positionZ: minZ + widthMm / 2,
    rotationDeg
  }
}

export function backRow(minX: number, ...widths: readonly number[]): PlacedCabinet[] {
  let x = minX
  return widths.map((widthMm, index) => {
    const placed = onBack(unit(`cab-${index + 1}`, 'base-cabinet', widthMm), x, widthMm)
    x += widthMm
    return placed
  })
}

export function find(scene: SceneDesign, id: string): PlacedCabinet {
  const cabinet = scene.cabinets.find((candidate) => candidate.id === id)
  if (cabinet === undefined) {
    throw new Error(`${id} is not in the scene`)
  }
  return cabinet
}

export function spanX(scene: SceneDesign, id: string): readonly [number, number] {
  const rect = placedCabinetRect(find(scene, id))
  return [rect.minX, rect.maxX]
}

export function spanZ(scene: SceneDesign, id: string): readonly [number, number] {
  const rect = placedCabinetRect(find(scene, id))
  return [rect.minZ, rect.maxZ]
}

export function spansX(scene: SceneDesign): readonly (readonly [number, number])[] {
  return scene.cabinets.map((cabinet) => spanX(scene, cabinet.id))
}

export function isLegalScene(scene: SceneDesign): boolean {
  return (
    !sceneHasOverlap(scene) &&
    scene.cabinets.every((cabinet) => roomContainsRect(scene.room, placedCabinetRect(cabinet)))
  )
}

export function placed(result: PlacementResult): Placed {
  if (!result.ok) {
    throw new Error(`refused: ${JSON.stringify(result)}`)
  }
  expect(isLegalScene(result.scene)).toBe(true)
  return result
}

export function refusal(result: PlacementResult): Refusal {
  if (result.ok) {
    throw new Error('expected a refusal')
  }
  return result
}

export function add(
  scene: SceneDesign,
  added: NewCabinet,
  target: Partial<PlacementTarget> = {}
): PlacementResult {
  return placeNew(scene, added, { besideId: null, wallId: null, matchBelow: true, ...target })
}
