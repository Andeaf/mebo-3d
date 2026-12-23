import { useState, type ReactElement } from 'react'
import type { CutListView } from '@core/cutList/tables'
import { useAppStore } from '@state/store'
import { useT, type TranslationKey } from '../i18n'
import { Segmented } from '../panels/Segmented'
import { BuildUpStage } from '../quote/BuildUpStage'
import { QuoteActions } from '../quote/QuoteActions'
import { QuoteStage } from '../quote/QuoteStage'
import { CutListPanel } from './CutListPanel'
import './cutlist.css'
import { exportCutList, type ExportKind } from './exportList'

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

export function PriceStage(): ReactElement {
  const t = useT()
  const customerView = useAppStore((state) => state.customerView)
  const tab = useAppStore((state) => (state.customerView ? 'quote' : state.priceTab))
  const setTab = useAppStore((state) => state.setPriceTab)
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
        {customerView ? (
          <span />
        ) : (
          <Segmented
            label={t('cutlist.tabs')}
            options={[
              { value: 'quote', label: t('quote.title') },
              { value: 'build-up', label: t('price.title') },
              { value: 'cut-list', label: t('cutlist.title') }
            ]}
            value={tab}
            onChange={setTab}
          />
        )}
        {tab === 'quote' && <QuoteActions />}
        {tab === 'cut-list' && (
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
      {tab === 'cut-list' && (
        <p className="price-stage__status" role="status">
          {outcome === null ? '' : outcomeText(t, outcome)}
        </p>
      )}
      {tab === 'quote' && <QuoteStage />}
      {tab === 'build-up' && <BuildUpStage />}
      {tab === 'cut-list' && <CutListPanel view={view} setView={setView} />}
    </div>
  )
}
