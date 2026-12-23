import type { ReactElement } from 'react'
import { HINGE_SIDES, type HingeSide } from '@core/panel'
import { useT } from '../i18n'

const WIDTH = 32
const HINGE_X = 13
const LEAF_X = 3
const FAR_X = 30
const HANDLE_X = 26

function DoorDrawing({ side }: { readonly side: HingeSide }): ReactElement {
  const at = (x: number): number => (side === 'left' ? x : WIDTH - x)
  const across = (from: number, to: number): { readonly x: number; readonly width: number } => ({
    x: Math.min(at(from), at(to)),
    width: to - from
  })
  return (
    <svg className="door-side__drawing" viewBox={`0 0 ${WIDTH} 24`} width={WIDTH} height={24} aria-hidden="true">
      <rect className="door-side__front" {...across(HINGE_X, FAR_X)} y={4} height={16} />
      <rect className="door-side__handle" {...across(HANDLE_X - 1, HANDLE_X + 1)} y={9} height={6} />
      <path className="door-side__leaf" d={`M${at(HINGE_X)} 4L${at(LEAF_X)} 1V23L${at(HINGE_X)} 20Z`} />
    </svg>
  )
}

interface DoorSideProps {
  readonly value: HingeSide | null
  readonly onChoose: (side: HingeSide) => void
}

export function DoorSide({ value, onChoose }: DoorSideProps): ReactElement {
  const t = useT()
  return (
    <div className="segmented door-side" role="group" aria-label={t('door.opens')}>
      {HINGE_SIDES.map((side) => (
        <button
          key={side}
          type="button"
          className="segmented__option door-side__option"
          aria-label={t(`door.opensTo.${side}`)}
          aria-pressed={side === value}
          title={t(`door.opensTo.${side}`)}
          onClick={() => onChoose(side)}
        >
          <DoorDrawing side={side} />
          <span className="door-side__word">{t(`door.opens.${side}`)}</span>
        </button>
      ))}
    </div>
  )
}
