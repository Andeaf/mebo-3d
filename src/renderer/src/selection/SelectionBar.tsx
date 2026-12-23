import { useEffect, useRef, type ReactElement } from 'react'
import {
  DOOR_COUNTS,
  MAX_SINGLE_DOOR_CABINET_WIDTH_MM,
  type CabinetDesign,
  type DoorCount
} from '@core/cabinet'
import { DRAWER_CABINET_LIMITS } from '@core/catalog/drawerCabinet'
import type { DesignOfKind } from '@core/catalog/registry'
import {
  designDoorHinge,
  designFootprintSize,
  designOwnName,
  designVerticalExtent,
  designWidthLimits,
  designWithDoorHinge
} from '@core/design'
import { SINK_DOOR_COUNTS } from '@core/catalog/sinkCabinet'
import type { PlacedCabinet } from '@core/scene'
import { buildForPlaced, useSelectedCabinet } from '@state/selectors'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { DoorSide } from '../panels/DoorSide'
import { NumberInput } from '../panels/NumberInput'
import { Segmented } from '../panels/Segmented'
import { ChevronIcon, DeleteIcon, DuplicateIcon } from '../shell/icons'

const WIDTH_STEP_MM = 100

interface SelectionBarProps {
  readonly more: boolean
  readonly setMore: (open: boolean) => void
}

function WidthControl({
  id,
  design,
  min,
  max
}: {
  readonly id: string
  readonly design: CabinetDesign
  readonly min: number
  readonly max: number
}): ReactElement {
  const t = useT()
  const resizeSelectedWidth = useAppStore((state) => state.resizeSelectedWidth)
  const widthEditId = useAppStore((state) => state.widthEditId)
  const clearWidthEdit = useAppStore((state) => state.clearWidthEdit)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const widthMm = designFootprintSize(design).widthMm

  useEffect(() => {
    if (widthEditId === id) {
      inputRef.current?.focus()
      inputRef.current?.select()
      clearWidthEdit()
    }
  }, [widthEditId, id, clearWidthEdit])

  const stepBy = (delta: number): void =>
    resizeSelectedWidth(Math.min(max, Math.max(min, widthMm + delta)))

  return (
    <div className="bar__width">
      <label className="bar__label" htmlFor="dim-params.width">
        {t('params.width')}
      </label>
      <button
        type="button"
        className="button button--square"
        title={t('selection.narrower')}
        aria-label={t('selection.narrower')}
        disabled={widthMm <= min}
        onClick={() => stepBy(-WIDTH_STEP_MM)}
      >
        −
      </button>
      <NumberInput
        id="dim-params.width"
        name={t('params.width')}
        arrows={false}
        inputRef={inputRef}
        value={widthMm}
        min={min}
        max={max}
        onCommit={(value) => resizeSelectedWidth(value, 'widthMm')}
      />
      <button
        type="button"
        className="button button--square"
        title={t('selection.wider')}
        aria-label={t('selection.wider')}
        disabled={widthMm >= max}
        onClick={() => stepBy(WIDTH_STEP_MM)}
      >
        +
      </button>
    </div>
  )
}

function DoorChoice<C extends DoorCount>({
  counts,
  widthMm,
  value,
  onChange
}: {
  readonly counts: readonly C[]
  readonly widthMm: number
  readonly value: C
  readonly onChange: (count: C) => void
}): ReactElement {
  const t = useT()
  return (
    <div className="bar__choice">
      <span className="bar__label">{t('params.doors')}</span>
      <Segmented
        label={t('params.doors')}
        options={counts.map((count) => ({
          value: count,
          label: String(count),
          ...(count === 1 && widthMm > MAX_SINGLE_DOOR_CABINET_WIDTH_MM
            ? { disabledReason: t('params.singleDoorLimit') }
            : {})
        }))}
        value={value}
        onChange={onChange}
      />
    </div>
  )
}

function DoorSideChoice({ design }: { readonly design: CabinetDesign }): ReactElement | null {
  const update = useAppStore((state) => state.updateSelectedDesign)
  const hinge = designDoorHinge(design)
  return hinge === null ? null : (
    <DoorSide value={hinge} onChoose={(side) => update(designWithDoorHinge(design, side))} />
  )
}

function DrawerChoice({ design }: { readonly design: DesignOfKind<'drawer-cabinet'> }): ReactElement {
  const t = useT()
  const updateSelectedDesign = useAppStore((state) => state.updateSelectedDesign)
  const { min, max } = DRAWER_CABINET_LIMITS.drawerCount
  return (
    <div className="bar__choice">
      <span className="bar__label">{t('params.drawers')}</span>
      <Segmented
        label={t('params.drawers')}
        options={Array.from({ length: max - min + 1 }, (_, index) => ({
          value: min + index,
          label: String(min + index)
        }))}
        value={design.params.drawerCount}
        onChange={(drawerCount) =>
          updateSelectedDesign({ kind: design.kind, params: { ...design.params, drawerCount } })
        }
      />
    </div>
  )
}

function MainChoice({ design }: { readonly design: CabinetDesign }): ReactElement | null {
  const t = useT()
  const update = useAppStore((state) => state.updateSelectedDesign)
  const enterPieceEditor = useAppStore((state) => state.enterPieceEditor)
  switch (design.kind) {
    case 'base-cabinet': {
      const { kind, params } = design
      return (
        <DoorChoice
          counts={DOOR_COUNTS}
          widthMm={params.widthMm}
          value={params.doorCount}
          onChange={(doorCount) => update({ kind, params: { ...params, doorCount } })}
        />
      )
    }
    case 'wall-cabinet': {
      const { kind, params } = design
      return (
        <DoorChoice
          counts={DOOR_COUNTS}
          widthMm={params.widthMm}
          value={params.doorCount}
          onChange={(doorCount) => update({ kind, params: { ...params, doorCount } })}
        />
      )
    }
    case 'tall-cabinet': {
      const { kind, params } = design
      return (
        <DoorChoice
          counts={DOOR_COUNTS}
          widthMm={params.widthMm}
          value={params.doorCount}
          onChange={(doorCount) => update({ kind, params: { ...params, doorCount } })}
        />
      )
    }
    case 'drawer-door-cabinet': {
      const { kind, params } = design
      return (
        <DoorChoice
          counts={DOOR_COUNTS}
          widthMm={params.widthMm}
          value={params.doorCount}
          onChange={(doorCount) => update({ kind, params: { ...params, doorCount } })}
        />
      )
    }
    case 'sink-cabinet': {
      const { kind, params } = design
      return (
        <DoorChoice
          counts={SINK_DOOR_COUNTS}
          widthMm={params.widthMm}
          value={params.doorCount}
          onChange={(doorCount) => update({ kind, params: { ...params, doorCount } })}
        />
      )
    }
    case 'drawer-cabinet':
      return <DrawerChoice design={design} />
    case 'custom-piece':
    case 'compartment-piece':
      return (
        <button type="button" className="button button--primary" onClick={enterPieceEditor}>
          {t(design.kind === 'custom-piece' ? 'piece.edit' : 'compartment.edit')}
        </button>
      )
    case 'oven-hob-cabinet':
    case 'fridge-column':
    case 'dishwasher-space':
      return null
  }
}

function NameAndSize({ placed }: { readonly placed: PlacedCabinet }): ReactElement {
  const t = useT()
  const { design } = placed
  const { widthMm, depthMm } = designFootprintSize(design)
  const { bottomMm, topMm } = designVerticalExtent(design)
  const name = designOwnName(design) ?? t(`kind.${design.kind}`)
  return (
    <div className="bar__name">
      <strong title={name}>{name}</strong>
      <span>
        {Math.round(widthMm)} × {Math.round(topMm - bottomMm)} × {Math.round(depthMm)} {t('unit.mm')}
      </span>
    </div>
  )
}

function Bar({ placed, more, setMore }: SelectionBarProps & { readonly placed: PlacedCabinet }): ReactElement {
  const t = useT()
  const duplicateSelected = useAppStore((state) => state.duplicateSelected)
  const deleteSelected = useAppStore((state) => state.deleteSelected)
  const frontMaterialId = useAppStore((state) => state.scene.frontMaterialId)
  const { design } = placed
  const limits = designWidthLimits(design)
  const canEditWidth = limits !== null && limits.min < limits.max
  const widthEditId = useAppStore((state) => state.widthEditId)
  const clearWidthEdit = useAppStore((state) => state.clearWidthEdit)

  useEffect(() => {
    if (widthEditId === placed.id && !canEditWidth) {
      clearWidthEdit()
    }
  }, [widthEditId, placed.id, canEditWidth, clearWidthEdit])

  const hasAppliance = (buildForPlaced({ frontMaterialId }, placed).appliances ?? []).length > 0

  useEffect(() => {
    if (!more) {
      return undefined
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      const typing = event.target instanceof HTMLInputElement && event.target.type === 'text'
      if (event.key === 'Escape' && !typing) {
        setMore(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [more, setMore])

  return (
    <section className="bar" aria-label={t('selection.label')} data-cabinet-id={placed.id}>
      <div className="bar__row">
        <NameAndSize placed={placed} />
        {limits !== null &&
          (!canEditWidth ? (
            <span className="bar__label">{t('selection.fixedWidth')}</span>
          ) : (
            <WidthControl
              key={`width-${placed.id}`}
              id={placed.id}
              design={design}
              min={limits.min}
              max={limits.max}
            />
          ))}
        <MainChoice design={design} />
        <DoorSideChoice design={design} />
        <button
          type="button"
          className="button bar__action"
          title={`${t('toolbar.duplicate')} (Ctrl+D)`}
          aria-label={t('toolbar.duplicate')}
          onClick={duplicateSelected}
        >
          <DuplicateIcon />
          <span className="bar__action-text">{t('toolbar.duplicate')}</span>
        </button>
        <button
          type="button"
          className="button button--danger bar__action"
          title={`${t('toolbar.delete')} (Del)`}
          aria-label={t('toolbar.delete')}
          onClick={deleteSelected}
        >
          <DeleteIcon />
          <span className="bar__action-text">{t('toolbar.delete')}</span>
        </button>
        <button
          type="button"
          className="button button--disclosure"
          aria-expanded={more}
          aria-controls="more-options"
          onClick={() => setMore(!more)}
        >
          {t('selection.more')}
          <ChevronIcon to={more ? 'right' : 'left'} />
        </button>
      </div>
      {hasAppliance && <p className="bar__note">{t(design.kind === 'sink-cabinet' ? 'selection.sinkNotIncluded' : 'selection.applianceNotIncluded')}</p>}
    </section>
  )
}

export function SelectionBar(props: SelectionBarProps): ReactElement | null {
  const placed = useSelectedCabinet()
  return placed === null ? null : <Bar placed={placed} {...props} />
}
