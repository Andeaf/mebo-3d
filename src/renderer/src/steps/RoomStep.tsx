import type { ReactElement } from 'react'
import { ROOM_LIMITS, type RoomDesign } from '@core/room'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { DimensionField } from '../panels/DimensionField'
import { useGoToStep } from '../shell/useGoToStep'

export function RoomStep(): ReactElement {
  const t = useT()
  const room = useAppStore((state) => state.scene.room)
  const updateRoom = useAppStore((state) => state.updateRoom)
  const goToStep = useGoToStep()
  const patch = (next: Partial<RoomDesign>): void =>
    updateRoom({ ...room, ...next }, Object.keys(next).join('+'))

  return (
    <section className="step" aria-labelledby="room-title">
      <h2 id="room-title" className="step__title">
        {t('steps.room')}
      </h2>
      <p className="note">{t('room.hint')}</p>
      <DimensionField
        labelKey="room.width"
        slider={false}
        value={room.widthMm}
        min={ROOM_LIMITS.widthMm.min}
        max={ROOM_LIMITS.widthMm.max}
        onChange={(widthMm) => patch({ widthMm })}
      />
      <DimensionField
        labelKey="room.length"
        slider={false}
        value={room.lengthMm}
        min={ROOM_LIMITS.lengthMm.min}
        max={ROOM_LIMITS.lengthMm.max}
        onChange={(lengthMm) => patch({ lengthMm })}
      />
      <DimensionField
        labelKey="room.wallHeight"
        slider={false}
        value={room.wallHeightMm}
        min={ROOM_LIMITS.wallHeightMm.min}
        max={ROOM_LIMITS.wallHeightMm.max}
        onChange={(wallHeightMm) => patch({ wallHeightMm })}
      />
      <button type="button" className="button button--primary button--wide" onClick={() => goToStep('cabinets')}>
        {t('room.next')}
      </button>
    </section>
  )
}
