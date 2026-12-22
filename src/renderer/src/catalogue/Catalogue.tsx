import type { ReactElement } from 'react'
import type { CabinetKind } from '@core/catalog/registry'
import type { DesignKind } from '@core/design'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { KindDrawing } from './KindDrawing'

const TILES: readonly CabinetKind[] = [
  'base-cabinet',
  'drawer-cabinet',
  'drawer-door-cabinet',
  'sink-cabinet',
  'oven-hob-cabinet',
  'dishwasher-space',
  'fridge-column',
  'tall-cabinet',
  'wall-cabinet'
]

function Tile({ kind, onClick }: { readonly kind: DesignKind; readonly onClick: () => void }): ReactElement {
  const t = useT()
  return (
    <button type="button" className="tile" onClick={onClick}>
      <KindDrawing kind={kind} />
      <span className="tile__label">{t(`kind.${kind}`)}</span>
    </button>
  )
}

export function Catalogue(): ReactElement {
  const t = useT()
  const addCabinet = useAppStore((state) => state.addCabinet)
  const addCustomPiece = useAppStore((state) => state.addCustomPiece)
  return (
    <section className="step step--catalogue" aria-labelledby="catalogue-title">
      <h2 id="catalogue-title" className="step__title">
        {t('catalogue.title')}
      </h2>
      <div className="catalogue">
        {TILES.map((kind) => (
          <Tile key={kind} kind={kind} onClick={() => addCabinet(kind)} />
        ))}
        <Tile kind="custom-piece" onClick={() => addCustomPiece(t('piece.defaultName'))} />
      </div>
    </section>
  )
}
