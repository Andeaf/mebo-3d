import type { ReactElement } from 'react'
import { useAppStore } from '@state/store'
import { Notice } from '../shell/Notice'

/** A failed open or save: a refused file is never silent. */
export function ProjectNotice(): ReactElement | null {
  const projectError = useAppStore((state) => state.projectError)
  const setProjectError = useAppStore((state) => state.setProjectError)
  return projectError === null ? null : <Notice text={projectError} onClose={() => setProjectError(null)} />
}
