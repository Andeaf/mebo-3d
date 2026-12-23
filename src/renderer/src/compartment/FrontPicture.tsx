import { useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { checkCompartmentPiece } from '@core/compartment/check'
import { setPartSize } from '@core/compartment/edit'
import { areaHeight, areaWidth, layoutPiece, type Area, type CompartmentBox } from '@core/compartment/layout'
import {
  contentCount,
  isSplit,
  COMPARTMENT_PIECE_LIMITS,
  MIN_COMPARTMENT_MM,
  type CompartmentPieceSpec
} from '@core/compartment/spec'
import { compartmentPieceOf } from '@core/design'
import { GeneratedGeometry } from '@core/geometry/GeometrySource'
import type { PlacedCabinet } from '@core/scene'
import { buildForPlaced, usePlinths } from '@state/selectors'
import { useAppStore } from '@state/store'
import { useT, type Translate } from '../i18n'
import { compartmentNumbers, leafIdsIn, partSizeRange, sizeChains, type SizeChain } from './offers'
import { FrontDrawing } from './FrontDrawing'
import { filled, shownMm } from './problemText'
import { SizeTag } from './SizeTag'

const CHAIN_PX = 38
const EDGE_PX = 16
const SIDE_PX = 74
const TAG_CHAR_PX = 8
const TAG_PADDING_PX = 18
const LOCK_PX = 24
const TAG_LINE_PX = 30
const NUMBER_FITS_PX = 30

interface Size {
  readonly width: number
  readonly height: number
}

function useSize(): [(element: HTMLDivElement | null) => void, Size | null] {
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const [size, setSize] = useState<Size | null>(null)
  useLayoutEffect(() => {
    if (element === null) {
      return undefined
    }
    const measure = (): void => setSize({ width: element.clientWidth, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return [setElement, size]
}

function describe(t: Translate, { node, area }: CompartmentBox, number: number): string {
  if (isSplit(node)) {
    return ''
  }
  const { type } = node.content
  const count = contentCount(node.content)
  const content = t(`compartment.content.${type}`).toLowerCase()
  return `${filled(t('compartment.one'), { n: String(number) })}: ${count === null ? '' : `${count} `}${content}, ${shownMm(t, areaWidth(area))} × ${shownMm(t, areaHeight(area))} ${t('unit.mm')}`
}

function tagWidth(part: SizeChain['parts'][number]): number {
  return (
    String(Math.round((part.toMm - part.fromMm) * 10) / 10).length * TAG_CHAR_PX + TAG_PADDING_PX + (part.size === 'equal' ? 0 : LOCK_PX)
  )
}

function linesOf(chain: SizeChain, pxPerMm: number): 1 | 2 {
  const room = chain.direction === 'columns' ? tagWidth : () => TAG_LINE_PX
  const crowded = chain.parts.some((part, index) => {
    const next = chain.parts[index + 1]
    const between =
      next === undefined ? Infinity : (Math.abs(next.fromMm + next.toMm - part.fromMm - part.toMm) / 2) * pxPerMm
    return next !== undefined && (room(part) + room(next)) / 2 > between
  })
  return crowded ? 2 : 1
}

interface PlacedChain {
  readonly chain: SizeChain
  readonly offsetPx: number
  readonly lines: 1 | 2
}

function stacked(chains: readonly SizeChain[], pxPerMm: number, stepPx: number): readonly PlacedChain[] {
  let offsetPx = 0
  return chains.map((chain) => {
    const lines = linesOf(chain, pxPerMm)
    const placed = { chain, offsetPx, lines }
    offsetPx += lines * stepPx
    return placed
  })
}

function depthOf(placed: readonly PlacedChain[], stepPx: number): number {
  return placed.reduce((sum, { lines }) => sum + lines * stepPx, 0)
}

interface FrontPictureProps {
  readonly placed: PlacedCabinet
  readonly spec: CompartmentPieceSpec
}

export function FrontPicture({ placed, spec }: FrontPictureProps): ReactElement {
  const t = useT()
  const [measure, size] = useSize()
  const pressedOutside = useRef(false)
  const selected = useAppStore((state) => state.editor.selectedCompartmentIds)
  const frontMaterialId = useAppStore((state) => state.scene.frontMaterialId)
  const projectPlinthMm = useAppStore((state) => state.scene.plinth.heightMm)
  const plinthMaterialId = useAppStore((state) => state.scene.plinth.materialId)
  const priceDb = useAppStore((state) => state.priceDb)
  const doorsHidden = useAppStore((state) => state.pieceDoorsHidden)
  const selectCompartment = useAppStore((state) => state.selectCompartment)
  const updateSelectedDesign = useAppStore((state) => state.updateSelectedDesign)
  const refusePiece = useAppStore((state) => state.refusePiece)
  const plinths = usePlinths()
  const build = buildForPlaced({ frontMaterialId }, placed)
  const geometry = useMemo(() => new GeneratedGeometry(build).describe(), [build])
  const layout = useMemo(() => layoutPiece(spec), [spec])
  const numbers = compartmentNumbers(spec.root)
  const selectedLeaves = leafIdsIn(spec.root, selected)
  const plinthMm = plinths.some((strip) => strip.memberIds.includes(placed.id)) ? projectPlinthMm : 0
  const chains = sizeChains(spec, selected)
  const columns = chains.filter((chain) => chain.direction === 'columns')
  const rows = chains.filter((chain) => chain.direction === 'rows')

  const fit = (area: Size): { pxPerMm: number; below: readonly PlacedChain[]; beside: readonly PlacedChain[] } => {
    let pxPerMm = 0
    let below = stacked(columns, 1, CHAIN_PX)
    let beside = stacked(rows, 1, SIDE_PX)
    for (let round = 0; round < 3; round += 1) {
      const wide = area.width - 2 * Math.max(SIDE_PX, depthOf(beside, SIDE_PX)) - 2 * EDGE_PX
      const high = area.height - 2 * EDGE_PX - CHAIN_PX - depthOf(below, CHAIN_PX)
      pxPerMm = Math.max(0.01, Math.min(wide / spec.widthMm, high / (spec.heightMm + plinthMm)))
      below = stacked(columns, pxPerMm, CHAIN_PX)
      beside = stacked(rows, pxPerMm, SIDE_PX)
    }
    return { pxPerMm, below, beside }
  }

  const resizeSelectedPiece = useAppStore((state) => state.resizeSelectedPiece)
  const resize = (field: 'widthMm' | 'heightMm') => (mm: number) =>
    resizeSelectedPiece({ [field]: Math.round(mm) }, field)

  const picture = (area: Size): ReactElement => {
    const { pxPerMm, below, beside } = fit(area)
    const width = spec.widthMm * pxPerMm
    const height = (spec.heightMm + plinthMm) * pxPerMm
    const belowPx = depthOf(below, CHAIN_PX)
    const left = (area.width - width) / 2
    const top = Math.max(EDGE_PX, (area.height - height - belowPx - CHAIN_PX) / 2)
    const place = ({ left: from, right, bottom, top: upper }: Area): Record<'left' | 'top' | 'width' | 'height', number> => ({
      left: from * pxPerMm,
      top: (spec.heightMm - upper) * pxPerMm,
      width: (right - from) * pxPerMm,
      height: (upper - bottom) * pxPerMm
    })
    const chainTags = ({ chain, offsetPx, lines }: PlacedChain): ReactElement[] => {
      const across = chain.direction === 'columns'
      const totalMm = chain.parts.reduce((sum, part) => sum + part.toMm - part.fromMm, 0)
      return chain.parts.map((part, index) => {
        const middle = ((part.fromMm + part.toMm) / 2) * pxPerMm
        const line = offsetPx + (lines === 2 && index % 2 === 1 ? (across ? CHAIN_PX : SIDE_PX) : 0)
        const covered = leafIdsIn(spec.root, [part.id])
        const n = covered.map((id) => numbers.get(id)).filter((_, at, all) => at === 0 || at === all.length - 1).join('–')
        return (
          <SizeTag
            key={part.id}
            id={part.id}
            what={filled(t(across ? 'compartment.widthOf' : 'compartment.heightOf'), { n })}
            mm={part.toMm - part.fromMm}
            min={MIN_COMPARTMENT_MM}
            max={Math.max(
              MIN_COMPARTMENT_MM,
              Math.floor(totalMm - (chain.parts.length - 1) * MIN_COMPARTMENT_MM)
            )}
            x={across ? middle : width + line + SIDE_PX / 2}
            y={across ? height + line + CHAIN_PX / 2 : spec.heightMm * pxPerMm - middle}
            own={covered.every((id) => selectedLeaves.includes(id))}
            onCommit={(mm) => {
              const next = setPartSize(spec, part.id, mm)
              if (checkCompartmentPiece(next) === null) {
                updateSelectedDesign(compartmentPieceOf(next), `size:${part.id}`)
              } else {
                refusePiece({
                  code: 'limit',
                  field: across ? 'widthMm' : 'heightMm',
                  ...partSizeRange(spec, part.id, part.toMm - part.fromMm, totalMm)
                })
              }
            }}
            {...(part.size === 'equal'
              ? {}
              : {
                  onUnlock: () => updateSelectedDesign(compartmentPieceOf(setPartSize(spec, part.id, 'equal')))
                })}
          />
        )
      })
    }
    const ticks = [...below, ...beside].flatMap(({ chain, offsetPx }) =>
      chain.parts.flatMap((part) =>
        [part.fromMm, part.toMm].map((mm) =>
          chain.direction === 'columns' ? (
            <line key={`${part.id}-${mm}`} x1={mm * pxPerMm} x2={mm * pxPerMm} y1={height + offsetPx + 4} y2={height + offsetPx + 12} />
          ) : (
            <line
              key={`${part.id}-${mm}`}
              x1={width + offsetPx + 4}
              x2={width + offsetPx + 12}
              y1={(spec.heightMm - mm) * pxPerMm}
              y2={(spec.heightMm - mm) * pxPerMm}
            />
          )
        )
      )
    )
    const totalY = height + belowPx + CHAIN_PX / 2
    return (
      <div className="front-picture__piece" style={{ left, top, width, height }}>
        <FrontDrawing
          geometry={geometry}
          priceDb={priceDb}
          doorsHidden={doorsHidden}
          scale={{ pxPerMm, heightMm: spec.heightMm }}
          plinthMm={plinthMm}
          plinthMaterialId={plinthMaterialId}
          hanging={spec.mountingHeightMm > 0}
        />
        <svg className="front-picture__lines" width={width} height={height} aria-hidden="true">
          {ticks}
          <path d={`M0 ${totalY}H${width}M0 ${totalY - 5}v10M${width} ${totalY - 5}v10`} />
          <path
            d={`M${-SIDE_PX / 2} 0V${spec.heightMm * pxPerMm}M${-SIDE_PX / 2 - 5} 0h10M${-SIDE_PX / 2 - 5} ${spec.heightMm * pxPerMm}h10`}
          />
        </svg>
        <div role="group" aria-label={t('compartment.picture')}>
          {layout.compartments
            .filter((box) => !isSplit(box.node))
            .map((box) => {
              const { id } = box.node
              const spot = place(box.area)
              const picked = selectedLeaves.includes(id)
              const number = numbers.get(id) ?? 0
              return (
                <button
                  key={id}
                  type="button"
                  className="front-picture__part"
                  style={spot}
                  data-compartment={id}
                  aria-pressed={picked}
                  aria-label={describe(t, box, number)}
                  onClick={(event) => selectCompartment(id, event.shiftKey)}
                >
                  {numbers.size > 1 && Math.min(spot.width, spot.height) >= NUMBER_FITS_PX && (
                    <span className="part-number">{number}</span>
                  )}
                </button>
              )
            })}
        </div>
        {[...below, ...beside].flatMap(chainTags)}
        <SizeTag
          id="width"
          what={t('compartment.width').toLowerCase()}
          mm={spec.widthMm}
          {...COMPARTMENT_PIECE_LIMITS.widthMm}
          x={width / 2}
          y={totalY}
          onCommit={resize('widthMm')}
        />
        <SizeTag
          id="height"
          what={t('compartment.height').toLowerCase()}
          mm={spec.heightMm}
          {...COMPARTMENT_PIECE_LIMITS.heightMm}
          x={-SIDE_PX / 2}
          y={(spec.heightMm * pxPerMm) / 2}
          onCommit={resize('heightMm')}
        />
      </div>
    )
  }

  const isBackground = (target: EventTarget): boolean =>
    target instanceof Element && target.closest('button, input') === null
  return (
    <div
      ref={measure}
      className="front-picture"
      onPointerDown={(event) => {
        pressedOutside.current = isBackground(event.target)
      }}
      onClick={(event) => {
        if (pressedOutside.current && isBackground(event.target)) {
          selectCompartment(null)
        }
      }}
    >
      {size !== null && size.width > 0 && picture(size)}
    </div>
  )
}
