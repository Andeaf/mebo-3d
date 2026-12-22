import { useEffect, useRef, type ReactElement } from 'react'
import { useT } from '../i18n'

interface ConvertDialogProps {
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

export function ConvertDialog({ onConfirm, onCancel }: ConvertDialogProps): ReactElement {
  const t = useT()
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const cancelRef = useRef<HTMLButtonElement | null>(null)
  const onCancelRef = useRef(onCancel)
  onCancelRef.current = onCancel

  useEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement
    dialog?.showModal()
    cancelRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent): void => {
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancelRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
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
      aria-labelledby="convert-title"
      aria-describedby="convert-text"
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
    >
      <h2 id="convert-title" className="step__title">
        {t('compartment.convertTitle')}
      </h2>
      <p id="convert-text">{t('compartment.convertText')}</p>
      <div className="dialog__actions">
        <button ref={cancelRef} type="button" className="button" onClick={onCancel}>
          {t('compartment.convertNo')}
        </button>
        <button type="button" className="button button--primary" onClick={onConfirm}>
          {t('compartment.convertYes')}
        </button>
      </div>
    </dialog>
  )
}
