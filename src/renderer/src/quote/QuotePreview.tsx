import { useEffect, useRef, type ReactElement } from 'react'
import { useT } from '../i18n'

const VIEWER_OPTIONS = '#toolbar=0&navpanes=0'

export function QuotePreview({ url }: { readonly url: string }): ReactElement {
  const t = useT()
  const frameRef = useRef<HTMLIFrameElement | null>(null)

  useEffect(() => {
    const giveFocusBack = (): void => {
      setTimeout(() => {
        const frame = frameRef.current
        if (frame !== null && document.activeElement === frame) {
          frame.blur()
        }
      })
    }
    window.addEventListener('blur', giveFocusBack)
    return () => window.removeEventListener('blur', giveFocusBack)
  }, [])

  return (
    <iframe
      ref={frameRef}
      className="quote-preview"
      title={t('quote.previewTitle')}
      tabIndex={-1}
      src={`${url}${VIEWER_OPTIONS}`}
    />
  )
}
