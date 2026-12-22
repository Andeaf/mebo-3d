import type { ApplianceVisual, CabinetBuild } from '../catalog/parts'
import { placedVerticalInterval } from '../footprint'
import type { PlacedCabinet } from '../scene'
import type { WorktopSlab } from '../worktopLayout'

export function worktopLiftMm(
  slabs: readonly WorktopSlab[],
  placed: PlacedCabinet,
  plinthMm: number
): number {
  const slab = slabs.find((candidate) => candidate.memberIds.includes(placed.id))
  return slab === undefined ? 0 : slab.topMm - placedVerticalInterval(placed, plinthMm).topMm
}

export function liftedAppliances(build: CabinetBuild, liftMm: number): readonly ApplianceVisual[] {
  return (build.appliances ?? []).map((appliance) =>
    appliance.on === 'carcass'
      ? appliance
      : {
          ...appliance,
          box: {
            ...appliance.box,
            center: { ...appliance.box.center, y: appliance.box.center.y + liftMm }
          }
        }
  )
}
