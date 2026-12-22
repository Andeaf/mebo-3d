import { useState, type ReactElement } from 'react'
import type { CutListView } from '@core/cutList/tables'
import { useAppStore } from '@state/store'
import { useT, type TranslationKey } from '../i18n'
import { PricePanel } from '../panels/PricePanel'
import { Segmented } from '../panels/Segmented'
import { CutListPanel } from './CutListPanel'
import './cutlist.css'
import { exportCutList, type ExportKind } from './exportList'

export type PriceTab = 'price' | 'cutlist'

const EXPORTS: readonly (readonly [ExportKind, TranslationKey])[] = [
  ['pdf', 'cutlist.savePdf'],
  ['print', 'cutlist.print'],
  ['csv', 'cutlist.saveCsv']
]

type Outcome =
  | { readonly state: 'busy' | 'printed' }
  | { readonly state: 'saved'; readonly fileName: string }

function outcomeText(t: (key: TranslationKey) => string, outcome: Outcome): string {
  switch (outcome.state) {
    case 'busy':
      return t('cutlist.busy')
    case 'printed':
      return t('cutlist.printed')
    case 'saved':
      return `${t('cutlist.saved')} ${outcome.fileName}`
  }
}

interface PriceStageProps {
  readonly tab: PriceTab
  readonly setTab: (tab: PriceTab) => void
}

export function PriceStage({ tab, setTab }: PriceStageProps): ReactElement {
  const t = useT()
  const [view, setView] = useState<CutListView>('per-cabinet')
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const canExport = useAppStore((state) => state.priceDb !== null && state.scene.cabinets.length > 0)
  const busy = outcome?.state === 'busy'

  const run = async (kind: ExportKind): Promise<void> => {
    setOutcome({ state: 'busy' })
    const result = await exportCutList(kind, view)
    if (result.status !== 'done') {
      setOutcome(null)
    } else {
      setOutcome(kind === 'print' ? { state: 'printed' } : { state: 'saved', fileName: result.fileName })
    }
  }

  return (
    <div className="price-stage">
      <div className="price-stage__bar">
        <Segmented
          label={t('cutlist.tabs')}
          options={[
            { value: 'price', label: t('price.title') },
            { value: 'cutlist', label: t('cutlist.title') }
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === 'cutlist' && (
          <div className="price-stage__actions">
            {EXPORTS.map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                className="button"
                disabled={!canExport || busy}
                onClick={() => void run(kind)}
              >
                {t(label)}
              </button>
            ))}
          </div>
        )}
      </div>
      {tab === 'cutlist' && (
        <p className="price-stage__status" role="status">
          {outcome === null ? '' : outcomeText(t, outcome)}
        </p>
      )}
      {tab === 'price' ? <PricePanel /> : <CutListPanel view={view} setView={setView} />}
    </div>
  )
}
