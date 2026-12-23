import type { ReactElement } from 'react'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { Notice } from '../shell/Notice'

/** A failed open or save: a refused file is never silent. */
export function ProjectNotice(): ReactElement | null {
  const projectError = useAppStore((state) => state.projectError)
  const setProjectError = useAppStore((state) => state.setProjectError)
  const customerView = useAppStore((state) => state.customerView)
  const t = useT()
  return projectError === null ? null : (
    <Notice text={customerView ? t('customerView.projectError') : projectError} onClose={() => setProjectError(null)} />
  )
}
