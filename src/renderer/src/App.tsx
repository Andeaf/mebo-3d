import { useEffect, useState, type ReactElement } from 'react'
import type { CompartmentPieceDesign } from '@core/compartment/spec'
import { isCompartmentPieceDesign, isCustomPieceDesign, type CabinetDesign } from '@core/design'
import type { CustomPieceDesign } from '@core/customPiece'
import type { PlacedCabinet } from '@core/scene'
import { useSelectedCabinet } from '@state/selectors'
import { useAppStore, type WorkflowStep } from '@state/store'
import { Catalogue } from './catalogue/Catalogue'
import { CompartmentEditor } from './compartment/CompartmentEditor'
import { Starters } from './compartment/Starters'
import { PriceStage, type PriceTab } from './cutlist/PriceStage'
import { materialRepository } from './materialRepository'
import { PieceEditor } from './piece/PieceEditor'
import { PiecePricePanel } from './piece/PiecePricePanel'
import { ProjectBridge } from './project/ProjectBridge'
import { PieceBar } from './selection/PieceBar'
import { SelectionBar } from './selection/SelectionBar'
import { MoreOptions } from './selection/MoreOptions'
import { Header } from './shell/Header'
import { Notices } from './shell/Notices'
import { SceneQuoteProvider } from './shell/SceneQuoteContext'
import { FinishesStep } from './steps/FinishesStep'
import { PriceStep } from './steps/PriceStep'
import { RoomStep } from './steps/RoomStep'
import { Viewport } from './viewport/Viewport'

const STEP_COLUMNS: Readonly<Record<WorkflowStep, () => ReactElement>> = {
  room: RoomStep,
  cabinets: Catalogue,
  finishes: FinishesStep,
  price: PriceStep
}

type PlacedPiece = PlacedCabinet & { readonly design: CustomPieceDesign | CompartmentPieceDesign }

function holdsPiece(placed: PlacedCabinet): placed is PlacedPiece {
  const design: CabinetDesign = placed.design
  return isCustomPieceDesign(design) || isCompartmentPieceDesign(design)
}

function useOpenPiece(): PlacedPiece | null {
  const editingPieceId = useAppStore((state) => state.editor.editingPieceId)
  const selected = useSelectedCabinet()
  return selected !== null && selected.id === editingPieceId && holdsPiece(selected) ? selected : null
}

function PieceColumn({ piece }: { readonly piece: PlacedPiece }): ReactElement {
  if (isCompartmentPieceDesign(piece.design)) {
    return (
      <aside className="column">
        <CompartmentEditor key={piece.id} spec={piece.design.spec} />
      </aside>
    )
  }
  return (
    <aside className="column column--piece">
      <div className="column__scroll">
        <PieceEditor key={piece.id} placed={piece} spec={piece.design.spec} />
      </div>
      <PiecePricePanel design={piece.design} />
    </aside>
  )
}

function StepColumn({ step }: { readonly step: WorkflowStep }): ReactElement {
  const startersOpen = useAppStore((state) => state.startersOpen)
  const Step = startersOpen && step === 'cabinets' ? Starters : STEP_COLUMNS[step]
  return (
    <aside className="column">
      <Step />
    </aside>
  )
}

interface WorkspaceProps {
  readonly more: boolean
  readonly setMore: (open: boolean) => void
}

function Workspace({ more, setMore }: WorkspaceProps): ReactElement {
  const step = useAppStore((state) => state.step)
  const [priceTab, setPriceTab] = useState<PriceTab>('price')
  const selected = useSelectedCabinet()
  const piece = useOpenPiece()
  const onPrice = step === 'price'
  const canShowMore = selected !== null && piece === null && !onPrice
  useEffect(() => {
    if (more && !canShowMore) {
      setMore(false)
    }
  }, [more, canShowMore, setMore])
  return (
    <div className="workspace">
      {piece !== null ? (
        <PieceColumn piece={piece} />
      ) : more && canShowMore ? (
        <aside className="column">
          <MoreOptions key={selected.id} placed={selected} onClose={() => setMore(false)} />
        </aside>
      ) : (
        <StepColumn step={step} />
      )}
      <main className={onPrice ? 'stage stage--price' : 'stage'}>
        <div className="viewport-area" inert={onPrice}>
          <div className="viewport-layer">
            <Viewport />
          </div>
          {piece === null ? (
            <SelectionBar more={more} setMore={setMore} />
          ) : (
            isCustomPieceDesign(piece.design) && <PieceBar spec={piece.design.spec} />
          )}
        </div>
        <Notices />
        {onPrice && <PriceStage tab={priceTab} setTab={setPriceTab} />}
      </main>
    </div>
  )
}

export default function App(): ReactElement {
  const loadMaterials = useAppStore((state) => state.loadMaterials)
  const [more, setMore] = useState(false)

  useEffect(() => {
    void loadMaterials(materialRepository)
  }, [loadMaterials])

  return (
    <SceneQuoteProvider>
      <div className="app">
        <ProjectBridge />
        <Header onStep={() => setMore(false)} />
        <Workspace more={more} setMore={setMore} />
      </div>
    </SceneQuoteProvider>
  )
}
