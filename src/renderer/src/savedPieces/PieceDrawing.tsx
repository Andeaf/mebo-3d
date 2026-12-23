import { memo, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { generateCabinet } from '@core/design'
import { GeneratedGeometry } from '@core/geometry/GeometrySource'
import type { SavedPiece } from '@core/savedPieces'
import { useAppStore } from '@state/store'
import { FrontDrawing } from '../compartment/FrontDrawing'

const DRAWN_PX = 200
const EDGE_PX = 6
const LOOK_AHEAD_PX = 400

function Drawing({ entry }: { readonly entry: SavedPiece }): ReactElement {
  const priceDb = useAppStore((state) => state.priceDb)
  const projectFront = useAppStore((state) => state.scene.frontMaterialId)
  const { design } = entry
  const front = entry.frontMaterialId ?? projectFront
  const geometry = useMemo(() => new GeneratedGeometry(generateCabinet(design, front)).describe(), [design, front])
  const { widthMm, heightMm, mountingHeightMm } = design.spec
  const pxPerMm = DRAWN_PX / Math.max(widthMm, heightMm)
  const width = widthMm * pxPerMm + 2 * EDGE_PX
  const height = heightMm * pxPerMm + 2 * EDGE_PX
  return (
    <svg viewBox={`${-EDGE_PX} ${-EDGE_PX} ${width} ${height}`} aria-hidden="true">
      <FrontDrawing
        geometry={geometry}
        priceDb={priceDb}
        doorsHidden={false}
        scale={{ pxPerMm, heightMm }}
        plinthMm={0}
        plinthMaterialId={front}
        hanging={mountingHeightMm > 0}
      />
    </svg>
  )
}

export const PieceDrawing = memo(function PieceDrawing({ entry }: { readonly entry: SavedPiece }): ReactElement {
  const place = useRef<HTMLSpanElement | null>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const element = place.current
    if (near || element === null) {
      return undefined
    }
    const observer = new IntersectionObserver(
      (seen) => {
        if (seen.some((one) => one.isIntersecting)) {
          setNear(true)
        }
      },
      { root: element.closest('.column'), rootMargin: `${LOOK_AHEAD_PX}px 0px` }
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [near])
  return (
    <span ref={place} className="saved-piece__drawing">
      {near && <Drawing entry={entry} />}
    </span>
  )
})
