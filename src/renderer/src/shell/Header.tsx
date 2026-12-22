import type { ReactElement } from 'react'
import { canRedo, canUndo } from '@state/history'
import { useAppStore, type WorkflowStep } from '@state/store'
import { formatEur } from '../format'
import { useT } from '../i18n'
import { LanguageSwitcher } from '../LanguageSwitcher'
import { RedoIcon, UndoIcon } from './icons'
import { useSharedSceneQuote } from './SceneQuoteContext'
import { useGoToStep } from './useGoToStep'

const STEPS: readonly WorkflowStep[] = ['room', 'cabinets', 'finishes', 'price']

function Steps({ onStep }: { readonly onStep: () => void }): ReactElement {
  const t = useT()
  const current = useAppStore((state) => state.step)
  const goToStep = useGoToStep()
  return (
    <nav className="steps" aria-label={t('steps.label')}>
      {STEPS.map((step, index) => (
        <button
          key={step}
          type="button"
          className="steps__step"
          aria-current={step === current ? 'step' : undefined}
          onClick={() => {
            goToStep(step)
            onStep()
          }}
        >
          {index + 1}. {t(`steps.${step}`)}
        </button>
      ))}
    </nav>
  )
}

function HistoryButtons(): ReactElement {
  const t = useT()
  const canUndoNow = useAppStore((state) => canUndo(state.history))
  const canRedoNow = useAppStore((state) => canRedo(state.history))
  const undo = useAppStore((state) => state.undo)
  const redo = useAppStore((state) => state.redo)
  return (
    <div className="header__history">
      <button
        type="button"
        className="button button--square"
        title={t('toolbar.undo')}
        aria-label={t('toolbar.undo')}
        disabled={!canUndoNow}
        onClick={undo}
      >
        <UndoIcon />
      </button>
      <button
        type="button"
        className="button button--square"
        title={t('toolbar.redo')}
        aria-label={t('toolbar.redo')}
        disabled={!canRedoNow}
        onClick={redo}
      >
        <RedoIcon />
      </button>
    </div>
  )
}

function Total(): ReactElement {
  const t = useT()
  const quote = useSharedSceneQuote()
  return (
    <div className="total" role="status">
      <strong className="total__amount">{quote === null ? '–' : formatEur(quote.totalEur)}</strong>
      <span className="total__label">{t('header.materialCost')}</span>
    </div>
  )
}

export function Header({ onStep }: { readonly onStep: () => void }): ReactElement {
  const t = useT()
  return (
    <header className="header">
      <h1 className="header__name">{t('app.title')}</h1>
      <Steps onStep={onStep} />
      <HistoryButtons />
      <LanguageSwitcher />
      <Total />
    </header>
  )
}
