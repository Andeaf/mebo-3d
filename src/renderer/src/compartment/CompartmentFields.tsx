import { useState, type ReactElement } from 'react'
import {
  findCompartment,
  isSplit,
  CONTENT_TYPES,
  DRAWER_COUNT,
  SHELF_COUNT,
  type CompartmentPieceSpec,
  type ContentType,
  type SplitDirection
} from '@core/compartment/spec'
import { setDoors, setHinge } from '@core/compartment/edit'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { DoorSide } from '../panels/DoorSide'
import {
  compartmentNumbers,
  contentOptions,
  countOptions,
  dividedDirection,
  divideOptions,
  doorOptions,
  doorsAreAcross,
  hingeOf,
  leafIdsIn,
  levelAround,
  type CountOptions,
  type DoorChoice,
  type Option
} from './offers'
import { Choices } from './Choices'
import { filled, problemText } from './problemText'

const SHOWN_TYPES: readonly ContentType[] = [...CONTENT_TYPES.filter((type) => type !== 'empty'), 'empty']
const DIRECTIONS: readonly SplitDirection[] = ['columns', 'rows']

interface SelectedProps {
  readonly spec: CompartmentPieceSpec
  readonly ids: readonly string[]
}

function useChoose(): <V>(options: readonly Option<V>[], value: V) => void {
  const editPiece = useAppStore((state) => state.editPiece)
  return (options, value) => {
    const chosen = options.find((option) => option.value === value)
    if (chosen !== undefined) {
      editPiece(chosen.edit)
    }
  }
}

function Divide({ spec, ids }: SelectedProps): ReactElement {
  const t = useT()
  const choose = useChoose()
  const key = ids.join()
  const [chosen, setChosen] = useState<{ readonly key: string; readonly direction: SplitDirection }>({
    key: '',
    direction: 'columns'
  })
  const direction =
    chosen.key === key ? chosen.direction : (dividedDirection(spec.root, ids) ?? chosen.direction)
  const { value, options } = divideOptions(spec, ids, direction)
  return (
    <>
      <div className="part-panel__row">
        <span className="part-panel__name">{t('compartment.divide')}</span>
        <Choices
          label={t('compartment.divide')}
          choices={options.map((option) => ({
            value: option.value,
            label: String(option.value),
            problem: option.value === value ? null : option.problem
          }))}
          value={value}
          onChoose={(count) => {
            if (count !== value) {
              choose(options, count)
            }
          }}
        />
      </div>
      <div className="part-panel__row">
        <span className="part-panel__name">{t('compartment.direction')}</span>
        <Choices
          label={t('compartment.direction')}
          choices={DIRECTIONS.map((own) => ({ value: own, label: t(`compartment.${own}`) }))}
          value={direction}
          onChoose={(own) => setChosen({ key, direction: own })}
        />
      </div>
    </>
  )
}

function CountStep({
  option,
  sign,
  label,
  limitReason
}: {
  readonly option: Option<1 | -1>
  readonly sign: string
  readonly label: string
  readonly limitReason: string | null
}): ReactElement {
  const t = useT()
  const editPiece = useAppStore((state) => state.editPiece)
  const refusePiece = useAppStore((state) => state.refusePiece)
  const { problem, edit } = option
  return (
    <button
      type="button"
      className="button button--square"
      aria-label={label}
      disabled={limitReason !== null}
      aria-disabled={problem !== null}
      title={limitReason ?? (problem === null ? undefined : problemText(t, problem))}
      onClick={() => (problem === null ? editPiece(edit) : refusePiece(problem))}
    >
      {sign}
    </button>
  )
}

function Count({ type, lowest, highest, fewer, more }: CountOptions): ReactElement {
  const t = useT()
  const { min, max } = type === 'drawers' ? DRAWER_COUNT : SHELF_COUNT
  const name = t(`compartment.count.${type}`)
  return (
    <div className="part-panel__row" role="group" aria-label={name}>
      <span className="part-panel__name">{name}</span>
      <span className="stepper">
        <CountStep
          option={fewer}
          sign="−"
          label={`${name}: ${t('stepper.fewer')}`}
          limitReason={lowest <= min ? t('compartment.fewest') : null}
        />
        <output className="stepper__value stepper__value--range">
          {lowest === highest ? lowest : `${lowest}–${highest}`}
        </output>
        <CountStep
          option={more}
          sign="+"
          label={`${name}: ${t('stepper.more')}`}
          limitReason={highest >= max ? filled(t('compartment.most'), { n: String(max) }) : null}
        />
      </span>
    </div>
  )
}

function Contents({ spec, ids }: SelectedProps): ReactElement {
  const t = useT()
  const choose = useChoose()
  const { value, options } = contentOptions(spec, ids, SHOWN_TYPES)
  const count = countOptions(spec, ids)
  return (
    <>
      <Choices
        label={t('compartment.content')}
        choices={options.map((option) => ({
          value: option.value,
          label: t(`compartment.content.${option.value}`),
          problem: option.problem
        }))}
        value={value}
        onChoose={(type) => choose(options, type)}
      />
      {count !== null && <Count {...count} />}
    </>
  )
}

function Doors({ spec, ids }: SelectedProps): ReactElement {
  const t = useT()
  const choose = useChoose()
  const editPiece = useAppStore((state) => state.editPiece)
  const key = ids.join()
  const [wished, setWished] = useState<{ readonly key: string; readonly across: boolean } | null>(null)
  const hasAcross = doorsAreAcross(spec.root, ids)
  const across = wished?.key === key ? wished.across : hasAcross
  const { value, neighbours, sharedWithOthers, options } = doorOptions(spec, ids, across)

  const hinge = hingeOf(spec.root, ids)

  const setAcross = (next: boolean): void => {
    setWished({ key, across: next })
    if (value !== null && value !== 0 && next !== hasAcross) {
      const leaves: DoorChoice = value
      editPiece({ spec: setDoors(spec, ids, leaves, next), selectedIds: ids })
    }
  }

  return (
    <>
      <div className="part-panel__row">
        <span className="part-panel__name">{t('compartment.doors')}</span>
        <Choices
          label={t('compartment.doors')}
          choices={options.map((option) => ({
            value: option.value,
            label: t(`compartment.doors.${option.value}`),
            problem: option.problem
          }))}
          value={value}
          onChoose={(leaves) => choose(options, leaves)}
        />
      </div>
      {hinge !== 'none' && (
        <div className="part-panel__row">
          <span className="part-panel__name">{t('door.opens')}</span>
          <DoorSide
            value={hinge}
            onChoose={(side) =>
              editPiece({ spec: setHinge(spec, leafIdsIn(spec.root, ids), side), selectedIds: ids })
            }
          />
        </div>
      )}
      {ids.length > 1 && (
        <Choices
          label={t('compartment.doorsSpan')}
          choices={[
            { value: false, label: t('compartment.doorsEach') },
            {
              value: true,
              label: filled(t('compartment.doorsAcross'), { n: String(ids.length) }),
              ...(neighbours ? {} : { disabledReason: t('compartment.notNeighbours') })
            }
          ]}
          value={across}
          onChoose={setAcross}
        />
      )}
      {sharedWithOthers && <p className="field__hint">{t('compartment.doorShared')}</p>}
    </>
  )
}

export function CompartmentFields({ spec }: { readonly spec: CompartmentPieceSpec }): ReactElement {
  const t = useT()
  const selected = useAppStore((state) => state.editor.selectedCompartmentIds)
  const editPiece = useAppStore((state) => state.editPiece)
  const { root } = spec
  const ids = selected.filter((id) => findCompartment(root, id) !== null)
  const numbers = compartmentNumbers(root)
  const leaves = leafIdsIn(root, ids)
  const title =
    leaves.length === 0
      ? t('compartment.none')
      : leaves.length === 1
        ? filled(t('compartment.one'), { n: String(numbers.get(leaves[0]) ?? '') })
        : filled(t('compartment.many'), { n: String(leaves.length) })
  const level = ids.length === 0 && isSplit(root) ? root.parts.map((part) => part.content.id) : levelAround(root, ids)
  return (
    <section className="part-panel__section" aria-labelledby="compartment-selected">
      <div className="part-panel__head">
        <h2 id="compartment-selected" className="step__title" aria-live="polite">
          {title}
        </h2>
        {level !== null && (
          <button
            type="button"
            className="part-panel__link"
            onClick={() => editPiece({ spec, selectedIds: level })}
          >
            {filled(t('compartment.all'), { n: String(leafIdsIn(root, level).length) })}
          </button>
        )}
      </div>
      {ids.length === 0 ? (
        <p className="note">{t('compartment.noneHint')}</p>
      ) : (
        <>
          <Divide spec={spec} ids={ids} />
          <Contents spec={spec} ids={ids} />
          <Doors spec={spec} ids={ids} />
        </>
      )}
      {isSplit(root) && ids.length < 2 && <p className="field__hint">{t('compartment.addHint')}</p>}
    </section>
  )
}
