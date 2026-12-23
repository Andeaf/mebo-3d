import type { ReactElement } from 'react'
import { hardwareRowKey, CUSTOM_PIECE_LIMITS, type CustomHardwareRow } from '@core/customPiece'
import { useAppStore } from '@state/store'
import { useT, type TranslationKey } from '../i18n'
import { NumberInput } from '../panels/NumberInput'
import { useMaterialNames } from '../panels/useMaterialNames'
import { shownMm } from './shownMm'

interface HardwareFieldsProps {
  readonly titleKey?: TranslationKey
  readonly hardware: readonly CustomHardwareRow[]
  /** The key names the row whose quantity changed, so quick successive edits are one undo entry. */
  readonly onChange: (hardware: readonly CustomHardwareRow[], coalesceKey?: string) => void
}

/**
 * The piece's hardware list: one row per hardware material with a quantity.
 * A material appears at most once per length (the core refuses duplicates), so the
 * add button offers the next material not yet listed and disables when there
 * is none.
 */
export function HardwareFields({ titleKey = 'hardware.title', hardware, onChange }: HardwareFieldsProps): ReactElement {
  const t = useT()
  const names = useMaterialNames()
  const priceDb = useAppStore((state) => state.priceDb)
  const options = priceDb?.materials.filter((material) => material.category === 'hardware') ?? []
  const listed = new Set(hardware.map((item) => item.materialId))
  const nextFree = options.find((material) => !listed.has(material.id))
  const { min, max } = CUSTOM_PIECE_LIMITS.hardwareQuantity

  const replace = (index: number, item: CustomHardwareRow, coalesceKey?: string): void =>
    onChange(
      hardware.map((entry, i) => (i === index ? item : entry)),
      coalesceKey
    )

  return (
    <div className="field">
      <div className="field__head">
        <span className="field__label">{t(titleKey)}</span>
        <button
          type="button"
          className="button"
          disabled={nextFree === undefined}
          onClick={() => {
            if (nextFree !== undefined) {
              onChange([...hardware, { materialId: nextFree.id, quantity: 1, lengthMm: null }])
            }
          }}
        >
          + {t('hardware.add')}
        </button>
      </div>
      {hardware.length === 0 && <p className="field__hint">{t('hardware.none')}</p>}
      {hardware.map((item, index) => {
        const known = options.some((material) => material.id === item.materialId)
        return (
          <div key={hardwareRowKey(item)} className="hardware-row">
            <select
              className="field__select"
              aria-label={t('hardware.title')}
              value={item.materialId}
              onChange={(event) => replace(index, { ...item, materialId: event.target.value, lengthMm: null })}
            >
              {!known && <option value={item.materialId}>{item.materialId}</option>}
              {options.map((material) => (
                <option
                  key={material.id}
                  value={material.id}
                  disabled={material.id !== item.materialId && listed.has(material.id)}
                >
                  {names.full(material)}
                </option>
              ))}
            </select>
            <NumberInput
              name={t('hardware.quantity')}
              step={1}
              value={item.quantity}
              min={min}
              max={max}
              showUnit={false}
              onCommit={(quantity) => replace(index, { ...item, quantity }, `hardware:${hardwareRowKey(item)}`)}
            />
            {item.lengthMm !== null && (
              <span className="field__hint hardware-row__length">
                {shownMm(item.lengthMm)} {t('unit.mm')}
              </span>
            )}
            <button
              type="button"
              className="button button--danger"
              aria-label={t('hardware.remove')}
              onClick={() => onChange(hardware.filter((_, i) => i !== index))}
            >
              ×
            </button>
          </div>
        )
      })}
    </div>
  )
}
