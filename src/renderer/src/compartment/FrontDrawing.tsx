import { useMemo, type ReactElement } from 'react'
import { hingesPerDoor } from '@core/catalog/parts'
import type { GeometryDescription, PanelBoxInstance } from '@core/geometry/GeometrySource'
import type { PriceDatabase } from '@core/materials'
import type { PanelRole } from '@core/panel'
import type { Box3 } from '@core/units'
import { finishOf } from '../viewport/cabinetParts'
import { FALLBACK_PANEL_COLOR } from '../viewport/materialColor'

const INSIDE_A_DRAWER: readonly PanelRole[] = [
  'drawer-box-side',
  'drawer-box-front',
  'drawer-box-back',
  'drawer-box-bottom'
]
const FRONTS: readonly PanelRole[] = ['door', 'drawer-front']
const DARK_LUMINANCE = 0.4
const HINGE = { widthPx: 5, heightPx: 11, insetMm: 100 }

interface Rect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface PictureScale {
  readonly pxPerMm: number
  readonly heightMm: number
}

export function rectOf({ center, size }: Box3, { pxPerMm, heightMm }: PictureScale): Rect {
  return {
    x: (center.x - size.x / 2) * pxPerMm,
    y: (heightMm - center.y - size.y / 2) * pxPerMm,
    width: size.x * pxPerMm,
    height: size.y * pxPerMm
  }
}

function frontZ({ center, size }: Box3): number {
  return center.z + size.z / 2
}

function overlap(a: Box3, b: Box3): boolean {
  return (['x', 'y'] as const).every(
    (axis) => Math.abs(a.center[axis] - b.center[axis]) < (a.size[axis] + b.size[axis]) / 2 - 1
  )
}

function isDark(color: string): boolean {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255)
  return 0.3 * red + 0.59 * green + 0.11 * blue < DARK_LUMINANCE
}

function hingeHeights(door: Rect, scale: PictureScale): readonly number[] {
  const count = hingesPerDoor(door.height / scale.pxPerMm)
  const inset = Math.min(HINGE.insetMm * scale.pxPerMm, door.height / 4)
  return Array.from(
    { length: count },
    (_, index) => door.y + inset + (index * (door.height - 2 * inset)) / (count - 1)
  )
}

interface FrontDrawingProps {
  readonly geometry: GeometryDescription
  readonly priceDb: PriceDatabase | null
  readonly doorsHidden: boolean
  readonly scale: PictureScale
  readonly plinthMm: number
  readonly plinthMaterialId: string
  readonly hanging: boolean
}

export function FrontDrawing({
  geometry,
  priceDb,
  doorsHidden,
  scale,
  plinthMm,
  plinthMaterialId,
  hanging
}: FrontDrawingProps): ReactElement {
  const { pxPerMm } = scale
  const { shown, doors, hidden } = useMemo(() => {
    const drawn = geometry.boxes
      .filter((panel) => !INSIDE_A_DRAWER.includes(panel.role) && !(doorsHidden && panel.role === 'door'))
      .sort((a, b) => frontZ(a.box) - frontZ(b.box))
    const closed = drawn.filter((panel) => panel.role === 'door')
    const behind = (box: Box3): boolean => closed.some((door) => overlap(door.box, box))
    return {
      shown: drawn.filter((panel) => panel.role !== 'door'),
      doors: closed,
      hidden: [
        ...drawn.filter((panel) => ['shelf', 'fixed-shelf', 'divider', 'drawer-front'].includes(panel.role)),
        ...geometry.rails.map((box) => ({ box }))
      ]
        .filter((part) => behind(part.box))
        .map((part) => part.box)
    }
  }, [geometry, doorsHidden])
  const visuals = new Map(geometry.fronts.map((front) => [front.panelId, front]))
  const width = geometry.boundingSizeMm.x * pxPerMm
  const height = scale.heightMm * pxPerMm
  const plinthPx = plinthMm * pxPerMm

  const panelShape = (panel: PanelBoxInstance): ReactElement => {
    const finish = finishOf(priceDb, panel.materialId, FALLBACK_PANEL_COLOR)
    const rect = rectOf(panel.box, scale)
    const visual = visuals.get(panel.panelId)
    const ink = isDark(finish.color) ? '#f0efe9' : '#3a3936'
    const isFront = FRONTS.includes(panel.role)
    return (
      <g key={panel.panelId} data-role={panel.role}>
        <rect
          {...rect}
          fill={finish.color}
          className={panel.role === 'back' ? 'drawing__back' : isFront ? 'drawing__front' : 'drawing__board'}
        />
        {finish.wood && <rect {...rect} fill={`url(#grain-${panel.grain})`} data-grain={panel.grain} />}
        {visual !== undefined && visual.handle !== null && (
          <rect {...rectOf(visual.handle, scale)} rx={1} fill={ink} />
        )}
        {panel.role === 'door' &&
          visual !== undefined &&
          hingeHeights(rect, scale).map((y) => (
            <rect
              key={y}
              x={visual.motion === 'hinge-left' ? rect.x + 1 : rect.x + rect.width - HINGE.widthPx - 1}
              y={y - HINGE.heightPx / 2}
              width={HINGE.widthPx}
              height={HINGE.heightPx}
              rx={1}
              fill={ink}
              data-hinge={visual.motion}
            />
          ))}
      </g>
    )
  }

  return (
    <svg className="drawing" width={width} height={height + plinthPx} aria-hidden="true">
      <defs>
        {(['x', 'y', 'z'] as const).map((axis) => (
          <pattern
            key={axis}
            id={`grain-${axis}`}
            width="180"
            height="34"
            patternUnits="userSpaceOnUse"
            patternTransform={axis === 'y' ? 'rotate(90)' : undefined}
          >
            <path
              className="drawing__grain"
              d="M0 4C60 1 120 8 180 4M0 11C50 14 130 9 180 11M0 17C70 20 110 14 180 17M0 24C40 21 130 28 180 24M0 30C60 32 120 28 180 30"
            />
          </pattern>
        ))}
      </defs>
      {plinthPx > 0 && (
        <rect
          className="drawing__plinth"
          x={0}
          y={height}
          width={width}
          height={plinthPx}
          fill={finishOf(priceDb, plinthMaterialId, FALLBACK_PANEL_COLOR).color}
        />
      )}
      {shown.map(panelShape)}
      {geometry.rails.map((box) => (
        <rect key={box.center.x + box.center.y} {...rectOf(box, scale)} className="drawing__rail" rx={2} />
      ))}
      {doors.map(panelShape)}
      {hidden.map((box, index) => (
        <rect key={index} {...rectOf(box, scale)} className="drawing__hidden" />
      ))}
      {!hanging && (
        <line className="drawing__floor" x1={-40} x2={width + 40} y1={height + plinthPx} y2={height + plinthPx} />
      )}
    </svg>
  )
}
