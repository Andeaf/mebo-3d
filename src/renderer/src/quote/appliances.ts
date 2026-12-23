import type { ApplianceKind } from '@core/catalog/parts'
import type { NotIncluded } from '@core/customerQuote/types'
import type { TranslationKey } from '../i18n'

export interface ApplianceTick {
  readonly labelKey: TranslationKey
  readonly kinds: readonly ApplianceKind[]
}

const SINK_AND_TAP: ApplianceTick = { labelKey: 'quote.appliance.sink-tap', kinds: ['sink', 'tap'] }

const tickOf = (kind: ApplianceKind): ApplianceTick => ({ labelKey: `quote.appliance.${kind}`, kinds: [kind] })

export function applianceTicks(drawn: readonly ApplianceKind[]): readonly ApplianceTick[] {
  const both = SINK_AND_TAP.kinds.every((kind) => drawn.includes(kind))
  return both
    ? [SINK_AND_TAP, ...drawn.filter((kind) => !SINK_AND_TAP.kinds.includes(kind)).map(tickOf)]
    : drawn.map(tickOf)
}

export function withSupplied(
  supplied: readonly ApplianceKind[],
  { kinds }: ApplianceTick,
  on: boolean
): readonly ApplianceKind[] {
  const others = supplied.filter((kind) => !kinds.includes(kind))
  return on ? [...others, ...kinds] : others
}

export function notIncludedKeys(notIncluded: readonly NotIncluded[]): readonly TranslationKey[] {
  const appliances = notIncluded.filter((entry) => entry !== 'installation')
  return [
    ...applianceTicks(appliances).map(({ labelKey }) => labelKey),
    ...(notIncluded.includes('installation') ? (['quote.installation'] as const) : [])
  ]
}
