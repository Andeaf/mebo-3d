import { useEffect, useRef, type ReactElement } from 'react'
import { useT } from '../i18n'

interface ClearQuoteDialogProps {
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

export function ClearQuoteDialog({ onConfirm, onCancel }: ClearQuoteDialogProps): ReactElement {
  const t = useT()
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const cancelRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement
    dialog?.showModal()
    cancelRef.current?.focus()
    return () => {
      dialog?.close()
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus()
      }
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="clear-quote-title"
      aria-describedby="clear-quote-text"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
    >
      <h2 id="clear-quote-title" className="step__title">
        {t('quote.clearTitle')}
      </h2>
      <p id="clear-quote-text">{t('quote.clearText')}</p>
      <div className="dialog__actions">
        <button ref={cancelRef} type="button" className="button" onClick={onCancel}>
          {t('quote.clearNo')}
        </button>
        <button type="button" className="button button--danger" onClick={onConfirm}>
          {t('quote.clearYes')}
        </button>
      </div>
    </dialog>
  )
}
