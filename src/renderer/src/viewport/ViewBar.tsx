import type { ReactElement } from 'react'
import type { WallId } from '@core/room'
import { useAppStore, type ViewMode } from '@state/store'
import { useT } from '../i18n'

const VIEWS: readonly ViewMode[] = ['3d', 'front', 'top']
const WALLS: readonly WallId[] = ['left', 'back', 'right', 'front']

export function ViewBar(): ReactElement {
  const t = useT()
  const view = useAppStore((state) => state.view)
  const frontWall = useAppStore((state) => state.frontWall)
  const doorsOpen = useAppStore((state) => state.doorsOpen)
  const setView = useAppStore((state) => state.setView)
  const setFrontWall = useAppStore((state) => state.setFrontWall)
  const toggleDoors = useAppStore((state) => state.toggleDoors)
  const requestFitView = useAppStore((state) => state.requestFitView)
  return (
    <div className="v-bar">
      {view === 'front' && (
        <div className="v-bar__group" role="group" aria-label={t('wallPicker.label')}>
          {WALLS.map((wall) => (
            <button key={wall} type="button" aria-pressed={frontWall === wall} onClick={() => setFrontWall(wall)}>
              {t(`wallPicker.${wall}`)}
            </button>
          ))}
        </div>
      )}
      <div className="v-bar__group" role="group" aria-label={t('view.label')}>
        {VIEWS.map((mode) => (
          <button key={mode} type="button" aria-pressed={view === mode} onClick={() => setView(mode)}>
            {t(`view.${mode}`)}
          </button>
        ))}
      </div>
      <button type="button" className={doorsOpen ? 'v-bar__on' : ''} onClick={toggleDoors}>
        {t(doorsOpen ? 'view.closeDoors' : 'view.openDoors')}
      </button>
      <button type="button" onClick={requestFitView}>
        {t('view.fit')}
      </button>
    </div>
  )
}
