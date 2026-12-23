import type { ReactElement } from 'react'
import { canRedo, canUndo } from '@state/history'
import { isHistoryHidden, useAppStore, type WorkflowStep } from '@state/store'
import { useT } from '../i18n'
import { formatInternalEur } from '../internalMoney'
import { LanguageSwitcher } from '../LanguageSwitcher'
import { headerPrice } from '../quote/figures'
import { useCustomerFigures } from '../quote/QuoteOutcomeContext'
import { formatCents, formatShortDay, withValues } from '../quote/words'
import { CustomerIcon, RedoIcon, UndoIcon } from './icons'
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
  const canUndoNow = useAppStore((state) => canUndo(state.history) && !isHistoryHidden(state))
  const canRedoNow = useAppStore((state) => canRedo(state.history) && !isHistoryHidden(state))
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

function CustomerSwitch(): ReactElement {
  const t = useT()
  const on = useAppStore((state) => state.customerView)
  const setCustomerView = useAppStore((state) => state.setCustomerView)
  return (
    <button
      type="button"
      role="switch"
      className="customer-switch"
      aria-checked={on}
      aria-label={t('customerView.switch')}
      title={t('customerView.switch')}
      onClick={() => setCustomerView(!on)}
    >
      <CustomerIcon />
      <span className="customer-switch__full">{t('customerView.switch')}</span>
      <span className="customer-switch__short">{t('customerView.short')}</span>
    </button>
  )
}

function CostTotal(): ReactElement {
  const t = useT()
  const quote = useSharedSceneQuote()
  return (
    <div className="total" role="status">
      <strong className="total__amount">{quote === null ? '–' : formatInternalEur(quote.totalEur)}</strong>
      <span className="total__label">{t('header.materialCost')}</span>
    </div>
  )
}

function CustomerTotal(): ReactElement {
  const t = useT()
  const language = useAppStore((state) => state.language)
  const { inclCents, earlier } = headerPrice(useCustomerFigures())
  return (
    <div className="total total--customer" role="status">
      <span className="total__line">
        <strong className="total__amount">{inclCents === null ? '–' : formatCents(inclCents)}</strong>
        {earlier !== null && <span className="total__label">{t('customerView.incl')}</span>}
      </span>
      <span className="total__label">
        {earlier === null
          ? t(inclCents === null ? 'customerView.notAvailable' : 'customerView.price')
          : withValues(t('customerView.earlier'), {
              date: formatShortDay(earlier.date, language),
              amount: formatCents(earlier.inclCents)
            })}
      </span>
    </div>
  )
}

export function Header({ onStep }: { readonly onStep: () => void }): ReactElement {
  const t = useT()
  const customerView = useAppStore((state) => state.customerView)
  return (
    <header className="header">
      <h1 className="header__name">{t('app.title')}</h1>
      <Steps onStep={onStep} />
      <HistoryButtons />
      <LanguageSwitcher />
      <CustomerSwitch />
      {customerView ? <CustomerTotal /> : <CostTotal />}
    </header>
  )
}
