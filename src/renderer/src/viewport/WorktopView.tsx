import { useMemo, type ReactElement } from 'react'
import type { FloorRect } from '@core/footprint'
import type { PriceDatabase } from '@core/materials'
import type { PlinthStrip } from '@core/plinthLayout'
import type { WorktopSlab } from '@core/worktopLayout'
import { finishOf, type Part } from './cabinetParts'
import { FALLBACK_PANEL_COLOR, FALLBACK_WORKTOP_COLOR } from './materialColor'
import { useLines, useSolid } from './PlacedCabinetMesh'
import { surfaces } from './surfaces'

const WORLD_ORIGIN = { x: 0, y: 0, z: 0 }
const OUTLINE_CLEARANCE_MM = 1
const ignorePointer = (): null => null

function slabPart(
  rect: FloorRect,
  bottomMm: number,
  topMm: number,
  axis: 'x' | 'z',
  finish: Part['finish']
): Part {
  return {
    box: {
      center: { x: (rect.minX + rect.maxX) / 2, y: (bottomMm + topMm) / 2, z: (rect.minZ + rect.maxZ) / 2 },
      size: { x: rect.maxX - rect.minX, y: topMm - bottomMm, z: rect.maxZ - rect.minZ }
    },
    finish,
    grain: axis,
    outlined: true,
    motion: null
  }
}

function grown(part: Part): Part {
  const { center, size } = part.box
  return {
    ...part,
    box: {
      center,
      size: {
        x: size.x + OUTLINE_CLEARANCE_MM,
        y: size.y + OUTLINE_CLEARANCE_MM,
        z: size.z + OUTLINE_CLEARANCE_MM
      }
    }
  }
}

interface RowPartsViewProps {
  readonly slabs: readonly WorktopSlab[]
  readonly plinths: readonly PlinthStrip[]
  readonly priceDb: PriceDatabase | null
  readonly dimmed: boolean
}

export function RowPartsView({ slabs, plinths, priceDb, dimmed }: RowPartsViewProps): ReactElement | null {
  const parts = useMemo(
    () => [
      ...slabs.map((slab) =>
        slabPart(
          slab.rect,
          slab.bottomMm,
          slab.topMm,
          slab.axis,
          finishOf(priceDb, slab.materialId, FALLBACK_WORKTOP_COLOR)
        )
      ),
      ...plinths.map((strip) => ({
        ...slabPart(
          strip.rect,
          0,
          strip.heightMm,
          strip.axis,
          finishOf(priceDb, strip.materialId, FALLBACK_PANEL_COLOR)
        ),
        outlined: false
      }))
    ],
    [slabs, plinths, priceDb]
  )
  const solid = useSolid(parts, WORLD_ORIGIN)
  const outlines = useMemo(() => parts.map(grown), [parts])
  const lines = useLines(outlines, WORLD_ORIGIN)
  const shared = surfaces()
  if (parts.length === 0) {
    return null
  }
  return (
    <group>
      <mesh
        geometry={solid}
        material={dimmed ? shared.dimmed : shared.solid}
        castShadow={!dimmed}
        receiveShadow={!dimmed}
        raycast={ignorePointer}
      />
      {!dimmed && <lineSegments geometry={lines} material={shared.lines} raycast={ignorePointer} />}
    </group>
  )
}
