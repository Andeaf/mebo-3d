import type { ReactElement } from 'react'
import { useT, type TranslationKey } from '../i18n'
import { useDraft } from '../panels/useDraft'
import { shownSetting, type PricingField } from './settingValues'
import { useTextDraft } from './useTextDraft'

export function MissingMark({ id, textKey }: { readonly id: string; readonly textKey: TranslationKey }): ReactElement {
  const t = useT()
  return (
    <span id={id} className="settings__missing">
      <span className="settings__missing-sign" aria-hidden="true">
        !
      </span>
      {t(textKey)}
    </span>
  )
}

interface HeadProps {
  readonly id: string
  readonly labelKey: TranslationKey
  readonly missing: boolean
}

function FieldHead({ id, labelKey, missing }: HeadProps): ReactElement {
  const t = useT()
  return (
    <div className="settings__head">
      <label className="field__label" htmlFor={id}>
        {t(labelKey)}
      </label>
      {missing && <MissingMark id={`${id}-missing`} textKey="settings.missing" />}
    </div>
  )
}

interface LineFieldProps {
  readonly id: string
  readonly labelKey: TranslationKey
  readonly value: string
  readonly maxLength: number
  readonly missing?: boolean
  readonly describedBy?: string
  readonly onChange: (value: string) => void
}

export function LineField({
  id,
  labelKey,
  value,
  maxLength,
  missing = false,
  describedBy,
  onChange
}: LineFieldProps): ReactElement {
  const { inputProps } = useDraft(value, (text) => onChange(text.trim()))
  return (
    <div className="settings__field">
      <FieldHead id={id} labelKey={labelKey} missing={missing} />
      <input
        {...inputProps}
        id={id}
        className="field__text"
        type="text"
        autoComplete="off"
        maxLength={maxLength}
        aria-describedby={missing ? `${id}-missing` : describedBy}
      />
    </div>
  )
}

interface BlockFieldProps extends Omit<LineFieldProps, 'describedBy'> {
  readonly rows: number
}

export function BlockField({
  id,
  labelKey,
  value,
  maxLength,
  rows,
  missing = false,
  onChange
}: BlockFieldProps): ReactElement {
  const draft = useTextDraft(value, (text) => onChange(text.trim()))
  return (
    <div className="settings__field">
      <FieldHead id={id} labelKey={labelKey} missing={missing} />
      <textarea
        {...draft}
        id={id}
        className="settings__block"
        rows={rows}
        maxLength={maxLength}
        aria-describedby={missing ? `${id}-missing` : undefined}
      />
    </div>
  )
}

interface PricingFieldInputProps {
  readonly field: PricingField
  readonly labelKey: TranslationKey
  readonly unitKey: TranslationKey
  readonly value: number | null
  readonly describedBy?: string
  readonly onCommit: (field: PricingField, text: string) => void
}

export function PricingFieldInput({
  field,
  labelKey,
  unitKey,
  value,
  describedBy,
  onCommit
}: PricingFieldInputProps): ReactElement {
  const t = useT()
  const id = `settings-${field}`
  const missing = value === null
  const { inputProps } = useDraft(shownSetting(field, value, t('compartment.decimalMark')), (text) =>
    onCommit(field, text)
  )
  const described = [missing ? `${id}-missing` : null, `${id}-unit`, describedBy].filter(Boolean).join(' ')
  return (
    <div className="settings__number-row">
      <FieldHead id={id} labelKey={labelKey} missing={missing} />
      <span className="field__number-wrap">
        <input
          {...inputProps}
          id={id}
          className="field__number settings__number"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-describedby={described}
        />
        <span id={`${id}-unit`} className="field__unit">
          {t(unitKey)}
        </span>
      </span>
    </div>
  )
}
