import type { ReactElement } from 'react'

function Icon({ path }: { readonly path: string }): ReactElement {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export const UndoIcon = (): ReactElement => <Icon path="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3" />

export const RedoIcon = (): ReactElement => <Icon path="m16 5 4 4-4 4M20 9H10a6 6 0 0 0 0 12h3" />

export const DuplicateIcon = (): ReactElement => <Icon path="M9 9h11v11H9zM5 15H4V4h11v1" />

export const DeleteIcon = (): ReactElement => <Icon path="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />

const CHEVRONS = {
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6'
}

export const ChevronIcon = ({ to }: { readonly to: keyof typeof CHEVRONS }): ReactElement => <Icon path={CHEVRONS[to]} />

export const CloseIcon = (): ReactElement => <Icon path="m6 6 12 12M18 6 6 18" />

export const RotateIcon = (): ReactElement => <Icon path="M20 5v5h-5M20 10a8 8 0 1 0 .5 5" />

export const CustomerIcon = (): ReactElement => (
  <Icon path="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 20a8 6 0 0 1 16 0" />
)
