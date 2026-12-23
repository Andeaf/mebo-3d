import { useState, type ReactElement } from 'react'
import { DRAWER_MIN_CARCASS_DEPTH_MM } from '@core/catalog/drawer'
import {
  addDrawer,
  addPresetPanel,
  canAddDrawer,
  customPieceEnvelopeLimits,
  drawerNumberOf,
  panelBoxSize,
  removeDrawer,
  removePanel,
  resizeEnvelope,
  withMountingHeight,
  CUSTOM_DRAWER_LIMITS,
  CUSTOM_PIECE_KIND,
  CUSTOM_PIECE_LIMITS,
  DEFAULT_WALL_MOUNTING_HEIGHT_MM,
  MAX_DRAWERS_PER_PIECE,
  MAX_PANELS_PER_PIECE,
  MAX_PIECE_NAME_LENGTH,
  PANEL_PRESETS,
  type CustomPieceSpec
} from '@core/customPiece'
import { commitPieceEdit, fitInteriorPanels, interiorFitPending } from '@core/customPieceFit'
import type { PlacedCabinet } from '@core/scene'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { ChevronIcon } from '../shell/icons'
import { DimensionField } from '../panels/DimensionField'
import { Segmented } from '../panels/Segmented'
import { TextField } from '../panels/TextField'
import { DrawerFields } from './DrawerFields'
import { HardwareFields } from './HardwareFields'
import { PanelFields } from './PanelFields'

interface PieceEditorProps {
  readonly placed: PlacedCabinet
  readonly spec: CustomPieceSpec
}

/**
 * The left column while a custom piece is open. Order (Phase 12): the selected
 * element's own section FIRST, titled with its name, so the size a user
 * reaches for with "Lade 2" selected is the drawer's; then the piece's
 * outer size and placement under a collapsible "Buitenmaten" heading —
 * collapsed while an element is selected, open while none is; then the
 * presets, "+ Lade", the panel and drawer lists and the hardware. Every
 * change becomes a new spec handed to the store, which clamps it and
 * re-places the piece like any other design edit.
 */
export function PieceEditor({ placed, spec }: PieceEditorProps): ReactElement {
  const t = useT()
  const updateSelectedDesign = useAppStore((state) => state.updateSelectedDesign)
  const resizeSelectedWidth = useAppStore((state) => state.resizeSelectedWidth)
  const selectElement = useAppStore((state) => state.selectElement)
  const selectedElementId = useAppStore((state) => state.editor.selectedElementId)
  const limits = CUSTOM_PIECE_LIMITS
  // While the piece holds drawers the envelope keeps room for them (the sliders stop).
  const envelope = customPieceEnvelopeLimits(spec)

  // The optional key names the field a slider is dragging so the burst is
  // one undo entry; discrete actions (a preset, a toggle) pass none. Every
  // edit passes through commitPieceEdit: a shell change re-fits the
  // interior panels attached to the face that moved (Phase 12).
  const onSpec = (next: CustomPieceSpec, coalesceKey?: string): void =>
    updateSelectedDesign({ kind: CUSTOM_PIECE_KIND, spec: commitPieceEdit(spec, next) }, coalesceKey)

  const addPreset = (preset: (typeof PANEL_PRESETS)[number]): void => {
    const change = addPresetPanel(spec, preset, selectedElementId)
    if (change !== null) {
      onSpec(change.spec)
      selectElement(change.panelId)
    }
  }

  const addOneDrawer = (): void => {
    const change = addDrawer(spec)
    if (change !== null) {
      onSpec(change.spec)
      selectElement(change.drawerId)
    }
  }

  const selectedPanel = spec.panels.find((panel) => panel.id === selectedElementId)
  const selectedDrawer = spec.drawers.find((drawer) => drawer.id === selectedElementId)
  const onWall = spec.mountingHeightMm > 0
  const atLimit = spec.panels.length >= MAX_PANELS_PER_PIECE
  const drawersAtLimit = spec.drawers.length >= MAX_DRAWERS_PER_PIECE
  const rowClass = (id: string): string =>
    id === selectedElementId ? 'panel-list__row panel-list__row--active' : 'panel-list__row'

  // "Buitenmaten" opens while nothing is selected and folds away while an
  // element is; a manual toggle holds until the selection state flips.
  const hasElement = selectedPanel !== undefined || selectedDrawer !== undefined
  const [envelopeFold, setEnvelopeFold] = useState({ open: !hasElement, forElement: hasElement })
  if (envelopeFold.forElement !== hasElement) {
    setEnvelopeFold({ open: !hasElement, forElement: hasElement })
  }
  const envelopeOpen = envelopeFold.open

  return (
    <section className="piece">
      <h2 className="piece__title">
        {t('piece.title')} <span className="field__value">#{placed.id.replace('cab-', '')}</span>
      </h2>

      <TextField
        id="piece-name"
        labelKey="piece.name"
        placeholderKey="piece.namePlaceholder"
        value={spec.name}
        maxLength={MAX_PIECE_NAME_LENGTH}
        onChange={(name) => onSpec({ ...spec, name })}
      />

      {selectedPanel !== undefined ? (
        <PanelFields key={selectedPanel.id} spec={spec} panel={selectedPanel} onSpec={onSpec} />
      ) : selectedDrawer !== undefined ? (
        <DrawerFields key={selectedDrawer.id} spec={spec} drawer={selectedDrawer} onSpec={onSpec} />
      ) : (
        spec.panels.length + spec.drawers.length > 0 && (
          <p className="field__hint">{t('panel.noSelection')}</p>
        )
      )}

      <button
        type="button"
        className="piece__fold"
        aria-expanded={envelopeOpen}
        onClick={() => setEnvelopeFold({ open: !envelopeOpen, forElement: hasElement })}
      >
        <span className="piece__fold-title">
          {t('piece.envelope')}
          {!envelopeOpen && (
            <span className="piece__fold-value">
              {spec.widthMm} × {spec.heightMm} × {spec.depthMm} {t('unit.mm')}
            </span>
          )}
        </span>
        <ChevronIcon to={envelopeOpen ? 'up' : 'down'} />
      </button>
      {envelopeOpen && (
        <div>
          <DimensionField
            labelKey="params.width"
            value={spec.widthMm}
            min={envelope.widthMm.min}
            max={envelope.widthMm.max}
            onChange={(widthMm) => resizeSelectedWidth(widthMm, 'widthMm')}
          />
          <DimensionField
            labelKey="params.height"
            value={spec.heightMm}
            min={envelope.heightMm.min}
            max={envelope.heightMm.max}
            onChange={(heightMm) => onSpec(resizeEnvelope(spec, { heightMm }), 'heightMm')}
          />
          <DimensionField
            labelKey="params.depth"
            value={spec.depthMm}
            min={envelope.depthMm.min}
            max={envelope.depthMm.max}
            onChange={(depthMm) => onSpec(resizeEnvelope(spec, { depthMm }), 'depthMm')}
          />

          <div className="field">
            <div className="field__head">
              <span className="field__label">{t('piece.mounting')}</span>
            </div>
            <Segmented
              label={t('piece.mounting')}
              options={[
                { value: 'floor', label: t('piece.mounting.floor') },
                { value: 'wall', label: t('piece.mounting.wall') }
              ]}
              value={onWall ? 'wall' : 'floor'}
              onChange={(mounting) => {
                if (mounting === 'floor') {
                  onSpec({ ...spec, mountingHeightMm: 0 })
                } else if (!onWall) {
                  onSpec({ ...spec, mountingHeightMm: DEFAULT_WALL_MOUNTING_HEIGHT_MM })
                }
              }}
            />
          </div>
          {!onWall && (
            <label className="checkbox">
              <input
                type="checkbox"
                checked={spec.onPlinth}
                onChange={(event) => onSpec({ ...spec, onPlinth: event.target.checked })}
              />
              {t('piece.onPlinth')}
            </label>
          )}
          {onWall && (
            <DimensionField
              labelKey="params.mountingHeight"
              value={spec.mountingHeightMm}
              min={1}
              max={limits.mountingHeightMm.max}
              onChange={(mountingHeightMm) => onSpec(withMountingHeight(spec, mountingHeightMm), 'mountingHeightMm')}
            />
          )}
        </div>
      )}

      <div className="field">
        <div className="field__head">
          <span className="field__label">{t('piece.addPanel')}</span>
        </div>
        <div className="button-row">
          {PANEL_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className="button"
              disabled={atLimit}
              onClick={() => addPreset(preset)}
            >
              + {t(`preset.${preset}`)}
            </button>
          ))}
        </div>
        {atLimit && <p className="field__hint">{t('piece.panelLimit')}</p>}
      </div>

      {/* Re-fits every shelf and divider to the current shell: one undo entry, only cuts (Phase 12). */}
      <div className="field">
        <div className="button-row">
          <button
            type="button"
            className="button"
            disabled={!interiorFitPending(spec)}
            onClick={() => onSpec(fitInteriorPanels(spec, null))}
          >
            {t('piece.fitInterior')}
          </button>
        </div>
        <p className="field__hint">{t('piece.fitInteriorHint')}</p>
      </div>

      <div className="field">
        <div className="field__head">
          <span className="field__label">{t('piece.addDrawer')}</span>
        </div>
        <div className="button-row">
          <button type="button" className="button" disabled={!canAddDrawer(spec)} onClick={addOneDrawer}>
            + {t('drawer.name')}
          </button>
        </div>
        {drawersAtLimit ? (
          <p className="field__hint">{t('piece.drawerLimit')}</p>
        ) : (
          !canAddDrawer(spec) && (
            <p className="field__hint">
              {t('piece.drawerNeedsRoom')} {CUSTOM_DRAWER_LIMITS.widthMm.min} × {DRAWER_MIN_CARCASS_DEPTH_MM}{' '}
              {t('unit.mm')}
            </p>
          )
        )}
      </div>

      <h3 className="piece__subtitle">
        {t('piece.panels')} ({spec.panels.length})
      </h3>
      {spec.panels.length === 0 ? (
        <p className="note">{t('piece.noPanels')}</p>
      ) : (
        <div className="panel-list">
          {spec.panels.map((panel) => {
            const size = panelBoxSize(panel)
            return (
              <div key={panel.id} className={rowClass(panel.id)}>
                <button
                  type="button"
                  className="panel-list__select"
                  onClick={() => selectElement(panel.id === selectedElementId ? null : panel.id)}
                >
                  <span className="panel-list__role">{t(`role.${panel.role}`)}</span>
                  <span className="panel-list__dims">
                    {size.x} × {size.y} × {size.z}
                  </span>
                </button>
                {/* Removes without selecting first; one undo entry (no key). */}
                <button
                  type="button"
                  className="panel-list__delete"
                  title={t('panel.delete')}
                  aria-label={t('panel.delete')}
                  onClick={() => onSpec(removePanel(spec, panel.id))}
                >
                  ✕
                </button>
              </div>
            )
          })}
        </div>
      )}

      {spec.drawers.length > 0 && (
        <>
          <h3 className="piece__subtitle">
            {t('piece.drawers')} ({spec.drawers.length})
          </h3>
          <div className="panel-list">
            {spec.drawers.map((drawer) => (
              <div key={drawer.id} className={rowClass(drawer.id)}>
                <button
                  type="button"
                  className="panel-list__select"
                  onClick={() => selectElement(drawer.id === selectedElementId ? null : drawer.id)}
                >
                  <span className="panel-list__role">
                    {t('drawer.name')} {drawerNumberOf(drawer.id)}
                  </span>
                  <span className="panel-list__dims">
                    {drawer.widthMm} × {drawer.heightMm}
                  </span>
                </button>
                <button
                  type="button"
                  className="panel-list__delete"
                  title={t('panel.delete')}
                  aria-label={t('panel.delete')}
                  onClick={() => onSpec(removeDrawer(spec, drawer.id))}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <p className="field__hint">{t('drawer.hardwareHint')}</p>
        </>
      )}

      {spec.panels.some((panel) => panel.hardware.length > 0) && (
        <p className="field__hint">{t('hardware.panelHint')}</p>
      )}
      <HardwareFields
        hardware={spec.hardware}
        onChange={(hardware, coalesceKey) => onSpec({ ...spec, hardware }, coalesceKey)}
      />
    </section>
  )
}
