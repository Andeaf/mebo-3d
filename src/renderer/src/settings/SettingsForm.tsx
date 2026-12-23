import type { ReactElement } from 'react'
import {
  COMPANY_TEXT_LIMITS,
  type CompanySettings,
  type MissingSetting,
  type PricingSettings
} from '@core/companySettings'
import type { CompanyDetails, StandardTexts } from '@core/companyDetails'
import { useT, type TranslationKey } from '../i18n'
import { companySettings } from './companySettings'
import { BlockField, LineField, MissingMark, PricingFieldInput } from './fields'
import { LogoField } from './LogoField'
import { withPricing, type PricingField } from './settingValues'

function change(edit: (settings: CompanySettings) => CompanySettings): void {
  void companySettings.getState().change(edit)
}

function setCompany<K extends keyof CompanyDetails>(field: K, value: CompanyDetails[K]): void {
  change((settings) =>
    settings.company[field] === value
      ? settings
      : { ...settings, company: { ...settings.company, [field]: value } }
  )
}

function setText(field: keyof StandardTexts, value: string): void {
  change((settings) =>
    settings.texts[field] === value ? settings : { ...settings, texts: { ...settings.texts, [field]: value } }
  )
}

function setPricing(field: PricingField, text: string): void {
  change((settings) => {
    const pricing = withPricing(settings.pricing, field, text)
    return pricing === settings.pricing ? settings : { ...settings, pricing }
  })
}

interface CompanyBlockProps {
  readonly company: CompanyDetails
  readonly missing: ReadonlySet<MissingSetting>
}

function CompanyBlock({ company, missing }: CompanyBlockProps): ReactElement {
  const t = useT()
  const { line, address } = COMPANY_TEXT_LIMITS
  const noContact = missing.has('contact')
  const contactMark = noContact ? 'settings-contact-missing' : undefined
  return (
    <section className="settings__column" aria-labelledby="settings-company-title">
      <h3 id="settings-company-title" className="settings__subtitle">
        {t('settings.company')}
      </h3>
      <LineField
        id="settings-name"
        labelKey="settings.name"
        value={company.name}
        maxLength={line}
        missing={missing.has('name')}
        onChange={(value) => setCompany('name', value)}
      />
      <BlockField
        id="settings-address"
        labelKey="settings.address"
        value={company.address}
        maxLength={address}
        rows={3}
        missing={missing.has('address')}
        onChange={(value) => setCompany('address', value)}
      />
      <div className={noContact ? 'settings__contact settings__contact--missing' : 'settings__contact'}>
        {noContact && <MissingMark id="settings-contact-missing" textKey="settings.contactMissing" />}
        <LineField
          id="settings-email"
          labelKey="settings.email"
          value={company.email}
          maxLength={line}
          describedBy={contactMark}
          onChange={(value) => setCompany('email', value)}
        />
        <LineField
          id="settings-phone"
          labelKey="settings.phone"
          value={company.phone}
          maxLength={line}
          describedBy={contactMark}
          onChange={(value) => setCompany('phone', value)}
        />
      </div>
      <LineField
        id="settings-kvk"
        labelKey="settings.kvk"
        value={company.kvk}
        maxLength={line}
        missing={missing.has('kvk')}
        onChange={(value) => setCompany('kvk', value)}
      />
      <LineField
        id="settings-btwNumber"
        labelKey="settings.btwNumber"
        value={company.btwNumber}
        maxLength={line}
        missing={missing.has('btwNumber')}
        onChange={(value) => setCompany('btwNumber', value)}
      />
      <LineField
        id="settings-iban"
        labelKey="settings.iban"
        value={company.iban}
        maxLength={line}
        onChange={(value) => setCompany('iban', value)}
      />
      <LogoField logo={company.logo} onChange={(logo) => setCompany('logo', logo)} />
    </section>
  )
}

type PricingRow = readonly [PricingField, TranslationKey, TranslationKey]

const MARKUP_ROWS: readonly PricingRow[] = [
  ['boardMarkup', 'settings.boardMarkup', 'settings.percent'],
  ['worktopMarkup', 'settings.worktopMarkup', 'settings.percent'],
  ['hardwareMarkup', 'settings.hardwareMarkup', 'settings.percent']
]

const OTHER_ROWS: readonly PricingRow[] = [
  ['hourlyRateCents', 'settings.hourlyRate', 'settings.euro'],
  ['preparationFeeCents', 'settings.preparationFee', 'settings.euro'],
  ['roundingCents', 'settings.rounding', 'settings.euro'],
  ['btwBasisPoints', 'settings.btw', 'settings.percent'],
  ['validDays', 'settings.validDays', 'settings.days']
]

interface PricingBlockProps {
  readonly pricing: PricingSettings
  readonly pricesChecked: boolean
}

function PricingBlock({ pricing, pricesChecked }: PricingBlockProps): ReactElement {
  const t = useT()
  const row = ([field, labelKey, unitKey]: PricingRow, describedBy?: string): ReactElement => (
    <PricingFieldInput
      key={field}
      field={field}
      labelKey={labelKey}
      unitKey={unitKey}
      value={pricing[field]}
      describedBy={describedBy}
      onCommit={setPricing}
    />
  )
  return (
    <section className="settings__column" aria-labelledby="settings-pricing-title">
      <h3 id="settings-pricing-title" className="settings__subtitle">
        {t('settings.pricing')}
      </h3>
      {MARKUP_ROWS.map((markup) => row(markup, 'settings-markup-hint'))}
      <p id="settings-markup-hint" className="remark">
        {t('settings.markupHint')}
      </p>
      {OTHER_ROWS.map((other) => row(other))}
      <label className="checkbox settings__checked">
        <input
          type="checkbox"
          checked={pricesChecked}
          aria-describedby="settings-checked-hint"
          onChange={({ currentTarget }) => {
            const pricesCheckedAt = currentTarget.checked ? new Date().toISOString() : null
            change((settings) => ({ ...settings, pricesCheckedAt }))
          }}
        />
        {t('settings.pricesChecked')}
      </label>
      <p id="settings-checked-hint" className="field__hint">
        {t('settings.pricesCheckedHint')}
      </p>
    </section>
  )
}

const TEXT_FIELDS: readonly (readonly [keyof StandardTexts, TranslationKey])[] = [
  ['payment', 'settings.payment'],
  ['delivery', 'settings.delivery'],
  ['notIncluded', 'settings.notIncluded']
]

function TextsBlock({ texts }: { readonly texts: StandardTexts }): ReactElement {
  const t = useT()
  return (
    <section className="settings__column" aria-labelledby="settings-texts-title">
      <h3 id="settings-texts-title" className="settings__subtitle">
        {t('settings.texts')}
      </h3>
      <p className="field__hint">{t('settings.textsHint')}</p>
      {TEXT_FIELDS.map(([field, labelKey]) => (
        <BlockField
          key={field}
          id={`settings-${field}`}
          labelKey={labelKey}
          value={texts[field]}
          maxLength={COMPANY_TEXT_LIMITS.text}
          rows={5}
          onChange={(value) => setText(field, value)}
        />
      ))}
    </section>
  )
}

interface SettingsFormProps {
  readonly settings: CompanySettings
  readonly missing: readonly MissingSetting[]
}

export function SettingsForm({ settings, missing }: SettingsFormProps): ReactElement {
  return (
    <div className="settings__columns">
      <CompanyBlock company={settings.company} missing={new Set(missing)} />
      <PricingBlock pricing={settings.pricing} pricesChecked={settings.pricesCheckedAt !== null} />
      <TextsBlock texts={settings.texts} />
    </div>
  )
}
