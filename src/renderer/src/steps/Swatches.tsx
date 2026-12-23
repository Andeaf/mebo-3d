import type { ReactElement } from 'react'
import { findMaterial } from '@core/materials'
import { useAppStore } from '@state/store'
import type { MaterialFilter } from '../panels/materialChoices'
import { useMaterialNames } from '../panels/useMaterialNames'

const DRAWN_AS_WOOD: readonly string[] = ['worktop-oak-40']

interface SwatchesProps {
  readonly label: string
  readonly accepts: MaterialFilter
  readonly columns?: 2 | 3
  readonly value: string | null
  readonly onChange: (materialId: string) => void
}

export function Swatches({ label, accepts, columns = 3, value, onChange }: SwatchesProps): ReactElement {
  const names = useMaterialNames()
  const priceDb = useAppStore((state) => state.priceDb)
  const offered = priceDb?.materials.filter(accepts) ?? []
  const current = priceDb === null || value === null ? undefined : findMaterial(priceDb, value)
  const materials = current === undefined || offered.includes(current) ? offered : [current, ...offered]
  return (
    <div className={`swatches swatches--${columns}`} role="group" aria-label={label}>
      {materials.map((material) => (
        <button
          key={material.id}
          type="button"
          className="swatch"
          aria-pressed={material.id === value}
          title={names.full(material)}
          onClick={() => onChange(material.id)}
        >
          <span
            className={
              material.texture === 'wood' || DRAWN_AS_WOOD.includes(material.id)
                ? 'swatch__colour swatch__colour--wood'
                : 'swatch__colour'
            }
            style={{ backgroundColor: material.color ?? '#cccccc' }}
          />
          <span className="swatch__name">
            {names.short(material)}
            {names.isExample(material) && '*'}
          </span>
        </button>
      ))}
    </div>
  )
}
