import { useLayoutEffect, useMemo, type ReactElement, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import type { PlacedCabinet, SceneDesign } from '@core/scene'
import type { Vec3 } from '@core/units'
import { useAppStore, type ViewMode } from '@state/store'
import { formatQuantity } from '../format'
import { useT } from '../i18n'
import { rowTotals, spreadLabels, widthLabels, type LabelBox, type RowTotal, type WidthLabel } from './labels'

const SAFE = { side: 6, top: 64, bottom: 92 }
const TOTAL_GAP_PX = 6

export interface LabelSet {
  readonly widths: readonly WidthLabel[]
  readonly totals: readonly RowTotal[]
}

export function useLabelSet(
  scene: SceneDesign,
  visible: readonly PlacedCabinet[],
  view: ViewMode,
  selectedId: string | null
): LabelSet {
  return useMemo(
    () => ({
      widths: widthLabels(scene, visible, view, selectedId),
      totals: view === 'front' ? rowTotals(scene, visible) : []
    }),
    [scene, visible, view, selectedId]
  )
}

export function WidthLabels({
  labels,
  layerRef
}: {
  readonly labels: LabelSet
  readonly layerRef: RefObject<HTMLDivElement | null>
}): ReactElement {
  const t = useT()
  const editWidthOf = useAppStore((state) => state.editWidthOf)
  const selectedId = useAppStore((state) => state.selectedCabinetId)
  return (
    <div className="v-labels" ref={layerRef}>
      {labels.totals.map((total) => (
        <div key={total.key} className="v-total" data-total={total.key}>
          <span>
            {t('view.rowTotal')} {formatQuantity(total.totalMm)}
          </span>
        </div>
      ))}
      {labels.widths.map((label) => (
        <button
          key={label.key}
          type="button"
          className={`v-label${label.cabinetId === selectedId ? ' v-label--selected' : ''}`}
          data-width={label.key}
          aria-label={t('view.editWidth').replace('{mm}', String(label.widthMm))}
          title={t('view.editWidth').replace('{mm}', String(label.widthMm))}
          onClick={() => editWidthOf(label.cabinetId)}
        >
          {formatQuantity(label.widthMm)}
        </button>
      ))}
    </div>
  )
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(low, high), Math.max(low, value))
}

export function LabelProjector({
  labels,
  layerRef,
  view
}: {
  readonly labels: LabelSet
  readonly layerRef: RefObject<HTMLDivElement | null>
  readonly view: ViewMode
}): null {
  const invalidate = useThree((state) => state.invalidate)
  const point = useMemo(() => new Vector3(), [])

  useLayoutEffect(() => invalidate(), [labels, invalidate])

  useFrame(({ camera, size }) => {
    const layer = layerRef.current
    if (layer === null) {
      return
    }
    camera.updateMatrixWorld()
    const onScreen = ({ x, y, z }: Vec3): { x: number; y: number; behind: boolean } => {
      point.set(x / 1000, y / 1000, z / 1000).project(camera)
      return {
        x: ((point.x + 1) / 2) * size.width,
        y: ((1 - point.y) / 2) * size.height,
        behind: point.z > 1
      }
    }
    const found = labels.widths.flatMap((label) => {
      const element = layer.querySelector<HTMLElement>(`[data-width="${label.key}"]`)
      if (element === null) {
        return []
      }
      const at = onScreen(label.anchorMm)
      const box: LabelBox = {
        x: at.x + label.push.x * label.offsetPx,
        y: at.y + label.push.y * label.offsetPx,
        width: element.offsetWidth,
        height: element.offsetHeight
      }
      return [{ element, push: label.push, box, behind: at.behind }]
    })
    const boxes = spreadLabels(found)
    const totals = labels.totals.flatMap((total) => {
      const element = layer.querySelector<HTMLElement>(`[data-total="${total.key}"]`)
      return element === null
        ? []
        : [{ element, total, from: onScreen(total.fromMm), to: onScreen(total.toMm), height: element.offsetHeight }]
    })
    found.forEach(({ element, behind }, index) => {
      const box = boxes[index]
      const x = view === '3d' ? clamp(box.x, box.width / 2 + SAFE.side, size.width - box.width / 2 - SAFE.side) : box.x
      const y =
        view === '3d'
          ? clamp(box.y, SAFE.top + box.height / 2, size.height - SAFE.bottom - box.height / 2)
          : box.y
      element.style.transform = `translate(${Math.round(x - box.width / 2)}px, ${Math.round(y - box.height / 2)}px)`
      element.style.visibility = behind ? 'hidden' : 'inherit'
    })
    for (const { element, total, from, to, height } of totals) {
      const left = Math.min(from.x, to.x)
      const right = Math.max(from.x, to.x)
      const beside = boxes.filter(
        (box, index) => box.x > left && box.x < right && found[index].push.y < 0 === total.above
      )
      const y = total.above
        ? Math.min(from.y, ...beside.map((box) => box.y - box.height / 2)) - TOTAL_GAP_PX - height
        : Math.max(from.y, ...beside.map((box) => box.y + box.height / 2)) + TOTAL_GAP_PX
      element.style.width = `${Math.round(right - left)}px`
      element.style.transform = `translate(${Math.round(left)}px, ${Math.round(y)}px)`
      element.style.visibility = 'inherit'
    }
  })

  return null
}
