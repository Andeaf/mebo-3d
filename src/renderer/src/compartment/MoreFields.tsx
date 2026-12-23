import type { ReactElement } from 'react'
import { setHinge } from '@core/compartment/edit'
import {
  findCompartment,
  COMPARTMENT_PIECE_LIMITS,
  HINGE_SIDES,
  MAX_NAME_LENGTH,
  type CompartmentPieceSpec
} from '@core/compartment/spec'
import { compartmentPieceOf } from '@core/design'
import { BACK_THICKNESS_MM } from '@core/catalog/parts'
import { findMaterial, type Material } from '@core/materials'
import { FRONT_GRAINS } from '@core/panel'
import type { PlacedCabinet } from '@core/scene'
import { useAppStore } from '@state/store'
import { useT, type TranslationKey } from '../i18n'
import {
  isCarcassBoard,
  isEdgeBand,
  isFrontBoard,
  shortMaterialName,
  type MaterialFilter
} from '../panels/materialChoices'
import { NumberInput } from '../panels/NumberInput'
import { TextField } from '../panels/TextField'
import { hingeOf } from './offers'
import { Choices } from './Choices'
import { ConvertDialog } from './ConvertDialog'
import { filled } from './problemText'

const isBackBoard: MaterialFilter = (material) =>
  material.category === 'board' && material.thicknessMm === BACK_THICKNESS_MM

interface MaterialFieldProps {
  readonly id: string
  readonly labelKey: TranslationKey
  readonly accepts: MaterialFilter
  readonly value: string | null
  readonly onChange: (materialId: string) => void
  readonly onDefault?: () => void
}

function MaterialField({ id, labelKey, accepts, value, onChange, onDefault }: MaterialFieldProps): ReactElement {
  const t = useT()
  const priceDb = useAppStore((state) => state.priceDb)
  const offered = priceDb?.materials.filter(accepts) ?? []
  const nameOf = (material: Material): string =>
    `${shortMaterialName(material)}${material.example === true ? ` (${t('finishes.example')})` : ''}`
  const known = priceDb === null || value === null ? undefined : findMaterial(priceDb, value)
  return (
    <div className="field">
      <label className="part-panel__label" htmlFor={id}>
        {t(labelKey)}
      </label>
      <select
        id={id}
        className="field__select"
        value={value ?? ''}
        onChange={(event) =>
          event.target.value === '' && onDefault !== undefined ? onDefault() : onChange(event.target.value)
        }
      >
        {onDefault !== undefined && <option value="">{t('compartment.frontDefault')}</option>}
        {value !== null && offered.every((material) => material.id !== value) && (
          <option value={value}>{known === undefined ? value : nameOf(known)}</option>
        )}
        {offered.map((material) => (
          <option key={material.id} value={material.id}>
            {nameOf(material)}
          </option>
        ))}
      </select>
    </div>
  )
}

interface MoreFieldsProps {
  readonly placed: PlacedCabinet
  readonly spec: CompartmentPieceSpec
  readonly asking: boolean
  readonly setAsking: (asking: boolean) => void
}

function HingeFields({ spec }: { readonly spec: CompartmentPieceSpec }): ReactElement {
  const t = useT()
  const selected = useAppStore((state) => state.editor.selectedCompartmentIds)
  const editPiece = useAppStore((state) => state.editPiece)
  const ids = selected.filter((id) => findCompartment(spec.root, id) !== null)
  const hinge = hingeOf(spec.root, ids)
  return (
    <div>
      <div className="part-panel__row">
        <span className="part-panel__name">{t('compartment.hinge')}</span>
        <Choices
          label={t('compartment.hinge')}
          choices={HINGE_SIDES.map((side) => ({
            value: side,
            label: t(`compartment.hinge.${side}`),
            ...(hinge === 'none' ? { disabledReason: t('compartment.hinge.none') } : {})
          }))}
          value={hinge === 'none' ? null : hinge}
          onChoose={(side) => editPiece({ spec: setHinge(spec, ids, side), selectedIds: selected })}
        />
      </div>
      {hinge === 'none' && <p className="field__hint">{t('compartment.hinge.none')}</p>}
    </div>
  )
}

function StandingFields({ spec }: { readonly spec: CompartmentPieceSpec }): ReactElement {
  const t = useT()
  const plinthMm = useAppStore((state) => state.scene.plinth.heightMm)
  const updateSelectedDesign = useAppStore((state) => state.updateSelectedDesign)
  if (spec.mountingHeightMm > 0) {
    const { min, max } = COMPARTMENT_PIECE_LIMITS.mountingHeightMm
    return (
      <div className="part-panel__row">
        <label className="part-panel__name" htmlFor="compartment-mountingHeightMm">
          {t('compartment.hanging')}
        </label>
        <NumberInput
          id="compartment-mountingHeightMm"
          name={t('compartment.hanging')}
          value={spec.mountingHeightMm}
          min={Math.max(1, min)}
          max={max}
          onCommit={(value) =>
            updateSelectedDesign(
              compartmentPieceOf({ ...spec, mountingHeightMm: Math.max(1, Math.round(value)) }),
              'mountingHeightMm'
            )
          }
        />
      </div>
    )
  }
  return (
    <div>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={spec.onPlinth}
          onChange={(event) =>
            updateSelectedDesign(compartmentPieceOf({ ...spec, onPlinth: event.target.checked }))
          }
        />
        {t('compartment.plinth')}
      </label>
      {spec.onPlinth && (
        <p className="field__hint">
          {plinthMm === 0
            ? t('compartment.plinthNone')
            : filled(t('compartment.plinthTotal'), { n: String(spec.heightMm + plinthMm) })}
        </p>
      )}
    </div>
  )
}

export function MoreFields({ placed, spec, asking, setAsking }: MoreFieldsProps): ReactElement {
  const t = useT()
  const updateSelectedDesign = useAppStore((state) => state.updateSelectedDesign)
  const setSelectedFront = useAppStore((state) => state.setSelectedFront)
  const convertPiece = useAppStore((state) => state.convertPiece)
  const exitPieceEditor = useAppStore((state) => state.exitPieceEditor)
  const addCustomPiece = useAppStore((state) => state.addCustomPiece)
  const change = (patch: Partial<CompartmentPieceSpec>): void =>
    updateSelectedDesign(compartmentPieceOf({ ...spec, ...patch }))
  return (
    <div id="compartment-more" className="part-panel__options">
      <HingeFields spec={spec} />
      <div>
        <p className="part-panel__label">{t('compartment.grain')}</p>
        <Choices
          label={t('compartment.grain')}
          choices={FRONT_GRAINS.map((grain) => ({ value: grain, label: t(`compartment.grain.${grain}`) }))}
          value={spec.frontGrain}
          onChoose={(frontGrain) => change({ frontGrain })}
        />
      </div>
      <StandingFields spec={spec} />
      <MaterialField
        id="compartment-front"
        labelKey="compartment.frontMaterial"
        accepts={isFrontBoard}
        value={placed.frontMaterialId}
        onChange={setSelectedFront}
        onDefault={() => setSelectedFront(null)}
      />
      <MaterialField
        id="compartment-carcass"
        labelKey="compartment.carcassMaterial"
        accepts={isCarcassBoard}
        value={spec.carcassMaterialId}
        onChange={(carcassMaterialId) => change({ carcassMaterialId })}
      />
      <MaterialField
        id="compartment-back"
        labelKey="compartment.backMaterial"
        accepts={isBackBoard}
        value={spec.backMaterialId}
        onChange={(backMaterialId) => change({ backMaterialId })}
      />
      <MaterialField
        id="compartment-band"
        labelKey="compartment.bandMaterial"
        accepts={isEdgeBand}
        value={spec.edgeBandMaterialId}
        onChange={(edgeBandMaterialId) => change({ edgeBandMaterialId })}
      />
      <TextField
        id="compartment-name"
        labelKey="compartment.name"
        placeholderKey="compartment.namePlaceholder"
        value={spec.name}
        maxLength={MAX_NAME_LENGTH}
        onChange={(name) => change({ name })}
      />
      <button type="button" className="button button--wide" onClick={() => setAsking(true)}>
        {t('compartment.convert')}
      </button>
      <button
        type="button"
        className="button button--wide"
        onClick={() => {
          exitPieceEditor()
          addCustomPiece(t('piece.defaultName'))
        }}
      >
        {t('compartment.panels')}
      </button>
      {asking && (
        <ConvertDialog
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false)
            convertPiece()
          }}
        />
      )}
    </div>
  )
}
