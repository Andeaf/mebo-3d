import type { ReactElement } from 'react'
import { useT } from '../i18n'

interface NoticeProps {
  readonly text: string
  readonly onClose?: () => void
}

export function Notice({ text, onClose }: NoticeProps): ReactElement {
  const t = useT()
  return (
    <div className="notice" role="alert">
      <p className="notice__text">{text}</p>
      {onClose !== undefined && (
        <button type="button" className="notice__close" onClick={onClose}>
          {t('project.dismiss')}
        </button>
      )}
    </div>
  )
}
