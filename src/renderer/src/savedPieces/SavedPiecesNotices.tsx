import type { ReactElement } from 'react'
import { useT } from '../i18n'
import { Notice } from '../shell/Notice'
import { savedPieces, useSavedPieces } from './savedPieces'

function RemovedNotice(): ReactElement | null {
  const t = useT()
  const removed = useSavedPieces((state) => state.removed)
  const { undoRemove, dismissRemoved } = savedPieces.getState()
  return removed === null ? null : (
    <div className="v-msg v-msg--removed" role="status">
      <div>
        <p>{t('savedPieces.removed').replace('{name}', () => removed.name)}</p>
        <div className="v-msg__actions">
          <button type="button" onClick={() => void undoRemove()}>
            {t('savedPieces.undoRemove')}
          </button>
          <button type="button" className="v-msg__quiet" onClick={dismissRemoved}>
            {t('gate.dismiss')}
          </button>
        </div>
      </div>
    </div>
  )
}

export function SavedPiecesNotices(): ReactElement {
  const t = useT()
  const problem = useSavedPieces((state) => state.problem)
  const damagedPath = useSavedPieces((state) => state.damagedPath)
  const { dismissProblem, dismissDamaged } = savedPieces.getState()
  const problemText =
    problem === null
      ? null
      : problem.kind === 'newer'
        ? t('savedPieces.notSavedNewer')
        : `${t(problem.saving ? 'savedPieces.notSaved' : 'savedPieces.notChanged')} ${problem.message}`
  return (
    <>
      {damagedPath !== null && (
        <Notice text={`${t('savedPieces.damaged')} ${damagedPath}`} onClose={dismissDamaged} />
      )}
      {problemText !== null && <Notice text={problemText} onClose={dismissProblem} />}
      <RemovedNotice />
    </>
  )
}
