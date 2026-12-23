import type { ReactElement } from 'react'
import { findMaterial } from '@core/materials'
import { useAppStore } from '@state/store'
import { useT, type TranslationKey } from '../i18n'
import type { MaterialFilter } from './materialChoices'
import { useMaterialNames } from './useMaterialNames'

interface MaterialSelectProps {
  readonly id: string
  readonly labelKey: TranslationKey
  readonly accepts: MaterialFilter
  readonly value: string
  readonly onChange: (materialId: string) => void
}

/**
 * Picker over the loaded price database, limited to the materials `accepts`
 * allows. A value outside that list is still shown, by its name when the
 * database knows it and by its id otherwise, so the user sees what the
 * design says.
 */
export function MaterialSelect({ id, labelKey, accepts, value, onChange }: MaterialSelectProps): ReactElement {
  const t = useT()
  const names = useMaterialNames()
  const priceDb = useAppStore((state) => state.priceDb)
  const current = priceDb === null ? undefined : findMaterial(priceDb, value)
  const options = priceDb?.materials.filter(accepts) ?? []
  const listed = options.some((material) => material.id === value)

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {t(labelKey)}
      </label>
      <select
        id={id}
        className="field__select"
        value={value}
        disabled={options.length === 0}
        onChange={(event) => onChange(event.target.value)}
      >
        {!listed && (
          <option value={value}>{current === undefined ? value : names.full(current)}</option>
        )}
        {options.map((material) => (
          <option key={material.id} value={material.id}>
            {names.full(material)}
          </option>
        ))}
      </select>
    </div>
  )
}
