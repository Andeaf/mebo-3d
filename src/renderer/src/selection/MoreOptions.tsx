import type { ReactElement } from 'react'
import {
  BASE_CABINET_LIMITS,
  TOP_CONSTRUCTIONS,
  type BaseCabinetParams,
  type NumericLimit
} from '@core/cabinet'
import { DISHWASHER_SPACE_LIMITS } from '@core/catalog/dishwasherSpace'
import {
  shallowFrontHeightMaxMm,
  DRAWER_CABINET_LIMITS,
  type DrawerCabinetParams
} from '@core/catalog/drawerCabinet'
import {
  drawerFrontHeightMaxMm,
  DRAWER_DOOR_CABINET_LIMITS,
  type DrawerDoorCabinetParams
} from '@core/catalog/drawerDoorCabinet'
import { FRIDGE_COLUMN_LIMITS } from '@core/catalog/fridgeColumn'
import { OVEN_HOB_CABINET_LIMITS } from '@core/catalog/ovenHobCabinet'
import type { CatalogDesign } from '@core/catalog/registry'
import { SINK_CABINET_LIMITS } from '@core/catalog/sinkCabinet'
import { TALL_CABINET_LIMITS, type TallCabinetParams } from '@core/catalog/tallCabinet'
import { WALL_CABINET_LIMITS, type WallCabinetParams } from '@core/catalog/wallCabinet'
import { findMaterial } from '@core/materials'
import type { PlacedCabinet } from '@core/scene'
import { useSelectedWallDistance } from '@state/selectors'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { DimensionField } from '../panels/DimensionField'
import { isCarcassBoard, isFrontBoard } from '../panels/materialChoices'
import { MaterialSelect } from '../panels/MaterialSelect'
import { Segmented } from '../panels/Segmented'
import { Stepper } from '../panels/Stepper'
import { useMaterialNames } from '../panels/useMaterialNames'
import { CloseIcon, RotateIcon } from '../shell/icons'

const burstKey = (next: object): string => Object.keys(next).join('+')

interface SizeFieldsProps {
  readonly params: { readonly heightMm: number; readonly depthMm: number }
  readonly limits: { readonly heightMm: NumericLimit; readonly depthMm: NumericLimit }
  readonly onChange: (next: { readonly heightMm?: number; readonly depthMm?: number }) => void
}

function SizeFields({ params, limits, onChange }: SizeFieldsProps): ReactElement {
  return (
    <>
      <DimensionField
        labelKey="params.height"
        slider={false}
        value={params.heightMm}
        min={limits.heightMm.min}
        max={limits.heightMm.max}
        onChange={(heightMm) => onChange({ heightMm })}
      />
      <DimensionField
        labelKey="params.depth"
        slider={false}
        value={params.depthMm}
        min={limits.depthMm.min}
        max={limits.depthMm.max}
        onChange={(depthMm) => onChange({ depthMm })}
      />
    </>
  )
}

function Shelves({
  value,
  limits,
  onChange
}: {
  readonly value: number
  readonly limits: NumericLimit
  readonly onChange: (next: { readonly shelfCount: number }) => void
}): ReactElement {
  return (
    <Stepper
      labelKey="params.shelves"
      value={value}
      min={limits.min}
      max={limits.max}
      onChange={(shelfCount) => onChange({ shelfCount })}
    />
  )
}

function CarcassMaterial({
  value,
  onChange
}: {
  readonly value: string
  readonly onChange: (next: { readonly carcassMaterialId: string }) => void
}): ReactElement {
  return (
    <MaterialSelect
      id="carcass-material"
      labelKey="params.material"
      accepts={isCarcassBoard}
      value={value}
      onChange={(carcassMaterialId) => onChange({ carcassMaterialId })}
    />
  )
}

function ShallowDrawerFields({
  params,
  onPick,
  onSize
}: {
  readonly params: DrawerCabinetParams
  readonly onPick: (next: Partial<DrawerCabinetParams>) => void
  readonly onSize: (next: Partial<DrawerCabinetParams>) => void
}): ReactElement | null {
  const t = useT()
  if (params.drawerCount < 2) {
    return null
  }
  return (
    <>
      <div className="field">
        <span className="field__label">{t('params.shallowDrawers')}</span>
        <Segmented
          label={t('params.shallowDrawers')}
          options={Array.from({ length: params.drawerCount }, (_, count) => ({
            value: count,
            label: String(count)
          }))}
          value={params.shallowDrawerCount}
          onChange={(shallowDrawerCount) => onPick({ shallowDrawerCount })}
        />
      </div>
      {params.shallowDrawerCount > 0 && (
        <div className="field" title={t('params.shallowHint')}>
          <DimensionField
            labelKey="params.shallowFrontHeight"
            slider={false}
            value={params.shallowFrontHeightMm}
            min={DRAWER_CABINET_LIMITS.shallowFrontHeightMm.min}
            max={shallowFrontHeightMaxMm(params)}
            onChange={(shallowFrontHeightMm) => onSize({ shallowFrontHeightMm })}
          />
        </div>
      )}
    </>
  )
}

function KindFields({ design }: { readonly design: CatalogDesign }): ReactElement {
  const t = useT()
  const update = useAppStore((state) => state.updateSelectedDesign)

  switch (design.kind) {
    case 'base-cabinet': {
      const { kind, params } = design
      const pick = (next: Partial<BaseCabinetParams>): void => update({ kind, params: { ...params, ...next } })
      const size = (next: Partial<BaseCabinetParams>): void =>
        update({ kind, params: { ...params, ...next } }, burstKey(next))
      return (
        <>
          <SizeFields params={params} limits={BASE_CABINET_LIMITS} onChange={size} />
          <Shelves value={params.shelfCount} limits={BASE_CABINET_LIMITS.shelfCount} onChange={pick} />
          <div className="field">
            <span className="field__label">{t('params.topConstruction')}</span>
            <Segmented
              label={t('params.topConstruction')}
              options={TOP_CONSTRUCTIONS.map((construction) => ({
                value: construction,
                label: t(`params.topConstruction.${construction}`)
              }))}
              value={params.topConstruction}
              onChange={(topConstruction) => pick({ topConstruction })}
            />
          </div>
          <CarcassMaterial value={params.carcassMaterialId} onChange={pick} />
        </>
      )
    }
    case 'wall-cabinet': {
      const { kind, params } = design
      const pick = (next: Partial<WallCabinetParams>): void => update({ kind, params: { ...params, ...next } })
      const size = (next: Partial<WallCabinetParams>): void =>
        update({ kind, params: { ...params, ...next } }, burstKey(next))
      return (
        <>
          <SizeFields params={params} limits={WALL_CABINET_LIMITS} onChange={size} />
          <DimensionField
            labelKey="params.mountingHeight"
            slider={false}
            value={params.mountingHeightMm}
            min={WALL_CABINET_LIMITS.mountingHeightMm.min}
            max={WALL_CABINET_LIMITS.mountingHeightMm.max}
            onChange={(mountingHeightMm) => size({ mountingHeightMm })}
          />
          <Shelves value={params.shelfCount} limits={WALL_CABINET_LIMITS.shelfCount} onChange={pick} />
          <CarcassMaterial value={params.carcassMaterialId} onChange={pick} />
        </>
      )
    }
    case 'tall-cabinet': {
      const { kind, params } = design
      const pick = (next: Partial<TallCabinetParams>): void => update({ kind, params: { ...params, ...next } })
      return (
        <>
          <SizeFields
            params={params}
            limits={TALL_CABINET_LIMITS}
            onChange={(next) => update({ kind, params: { ...params, ...next } }, burstKey(next))}
          />
          <Shelves value={params.shelfCount} limits={TALL_CABINET_LIMITS.shelfCount} onChange={pick} />
          <CarcassMaterial value={params.carcassMaterialId} onChange={pick} />
        </>
      )
    }
    case 'drawer-cabinet': {
      const { kind, params } = design
      const pick = (next: Partial<DrawerCabinetParams>): void => update({ kind, params: { ...params, ...next } })
      const size = (next: Partial<DrawerCabinetParams>): void =>
        update({ kind, params: { ...params, ...next } }, burstKey(next))
      return (
        <>
          <SizeFields params={params} limits={DRAWER_CABINET_LIMITS} onChange={size} />
          <ShallowDrawerFields params={params} onPick={pick} onSize={size} />
          <CarcassMaterial value={params.carcassMaterialId} onChange={pick} />
        </>
      )
    }
    case 'drawer-door-cabinet': {
      const { kind, params } = design
      const pick = (next: Partial<DrawerDoorCabinetParams>): void =>
        update({ kind, params: { ...params, ...next } })
      const size = (next: Partial<DrawerDoorCabinetParams>): void =>
        update({ kind, params: { ...params, ...next } }, burstKey(next))
      return (
        <>
          <SizeFields params={params} limits={DRAWER_DOOR_CABINET_LIMITS} onChange={size} />
          <DimensionField
            labelKey="params.drawerFrontHeight"
            slider={false}
            value={params.drawerFrontHeightMm}
            min={DRAWER_DOOR_CABINET_LIMITS.drawerFrontHeightMm.min}
            max={drawerFrontHeightMaxMm(params)}
            onChange={(drawerFrontHeightMm) => size({ drawerFrontHeightMm })}
          />
          <Shelves value={params.shelfCount} limits={DRAWER_DOOR_CABINET_LIMITS.shelfCount} onChange={pick} />
          <CarcassMaterial value={params.carcassMaterialId} onChange={pick} />
        </>
      )
    }
    case 'sink-cabinet': {
      const { kind, params } = design
      return (
        <>
          <SizeFields
            params={params}
            limits={SINK_CABINET_LIMITS}
            onChange={(next) => update({ kind, params: { ...params, ...next } }, burstKey(next))}
          />
          <CarcassMaterial
            value={params.carcassMaterialId}
            onChange={(next) => update({ kind, params: { ...params, ...next } })}
          />
        </>
      )
    }
    case 'oven-hob-cabinet': {
      const { kind, params } = design
      return (
        <>
          <SizeFields
            params={params}
            limits={OVEN_HOB_CABINET_LIMITS}
            onChange={(next) => update({ kind, params: { ...params, ...next } }, burstKey(next))}
          />
          <CarcassMaterial
            value={params.carcassMaterialId}
            onChange={(next) => update({ kind, params: { ...params, ...next } })}
          />
        </>
      )
    }
    case 'fridge-column': {
      const { kind, params } = design
      return (
        <>
          <SizeFields
            params={params}
            limits={FRIDGE_COLUMN_LIMITS}
            onChange={(next) => update({ kind, params: { ...params, ...next } }, burstKey(next))}
          />
          <CarcassMaterial
            value={params.carcassMaterialId}
            onChange={(next) => update({ kind, params: { ...params, ...next } })}
          />
        </>
      )
    }
    case 'dishwasher-space': {
      const { kind, params } = design
      return (
        <SizeFields
          params={params}
          limits={DISHWASHER_SPACE_LIMITS}
          onChange={(next) => update({ kind, params: { ...params, ...next } }, burstKey(next))}
        />
      )
    }
  }
}

function OwnFront({ placed }: { readonly placed: PlacedCabinet }): ReactElement {
  const t = useT()
  const names = useMaterialNames()
  const priceDb = useAppStore((state) => state.priceDb)
  const setSelectedFront = useAppStore((state) => state.setSelectedFront)
  const options = priceDb?.materials.filter(isFrontBoard) ?? []
  const own = placed.frontMaterialId
  const known = priceDb === null || own === null ? undefined : findMaterial(priceDb, own)
  return (
    <div className="field">
      <label className="field__label" htmlFor="own-front">
        {t('selection.front')}
      </label>
      <select
        id="own-front"
        className="field__select"
        value={own ?? ''}
        onChange={(event) => setSelectedFront(event.target.value === '' ? null : event.target.value)}
      >
        <option value="">{t('selection.frontDefault')}</option>
        {own !== null && options.every((material) => material.id !== own) && (
          <option value={own}>{known === undefined ? own : names.full(known)}</option>
        )}
        {options.map((material) => (
          <option key={material.id} value={material.id}>
            {names.short(material)}
            {names.isExample(material) && ` (${t('finishes.example')})`}
          </option>
        ))}
      </select>
    </div>
  )
}

function DistanceFields(): ReactElement {
  const t = useT()
  const distance = useSelectedWallDistance()
  const setSelectedDistance = useAppStore((state) => state.setSelectedDistance)
  if (distance === null) {
    return <p className="note">{t('selection.freeStanding')}</p>
  }
  const fromLeft = Math.round(distance.fromLeftMm)
  const fromRight = Math.round(distance.fromRightMm)
  const free = fromLeft + fromRight
  return (
    <div className="more-options__distances" role="group" aria-label={t('selection.distance')}>
      <p className="more-options__distance-title">{t('selection.distance')}</p>
      <DimensionField
        labelKey="selection.fromLeft"
        slider={false}
        value={fromLeft}
        min={0}
        max={Math.max(free, 1)}
        onChange={(mm) => setSelectedDistance('left', mm)}
      />
      <DimensionField
        labelKey="selection.fromRight"
        slider={false}
        value={fromRight}
        min={0}
        max={Math.max(free, 1)}
        onChange={(mm) => setSelectedDistance('right', mm)}
      />
    </div>
  )
}

interface MoreOptionsProps {
  readonly placed: PlacedCabinet
  readonly onClose: () => void
}

export function MoreOptions({ placed, onClose }: MoreOptionsProps): ReactElement {
  const t = useT()
  const rotateSelected = useAppStore((state) => state.rotateSelected)
  const design = placed.design
  return (
    <section id="more-options" className="step more-options" aria-labelledby="more-title">
      <div className="more-options__head">
        <h2 id="more-title" className="step__title">
          {t(`kind.${design.kind}`)}
        </h2>
        <button
          type="button"
          className="button button--square"
          title={t('project.dismiss')}
          aria-label={t('project.dismiss')}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      {design.kind !== 'custom-piece' && design.kind !== 'compartment-piece' && <KindFields design={design} />}
      {design.kind !== 'custom-piece' && <OwnFront placed={placed} />}
      <DistanceFields />
      <button type="button" className="button button--wide" onClick={rotateSelected}>
        <RotateIcon />
        {t('toolbar.rotate')}
      </button>
    </section>
  )
}
