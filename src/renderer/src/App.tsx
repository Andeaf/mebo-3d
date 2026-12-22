import { useEffect, type ReactElement } from 'react'
import { isCustomPieceDesign, type CabinetDesign } from '@core/catalog/registry'
import type { CustomPieceDesign } from '@core/customPiece'
import type { PlacedCabinet } from '@core/scene'
import { useSelectedCabinet } from '@state/selectors'
import { useAppStore, type WorkflowStep } from '@state/store'
import { Catalogue } from './catalogue/Catalogue'
import { materialRepository } from './materialRepository'
import { PricePanel } from './panels/PricePanel'
import { PieceEditor } from './piece/PieceEditor'
import { PiecePricePanel } from './piece/PiecePricePanel'
import { ProjectBridge } from './project/ProjectBridge'
import { PieceBar } from './selection/PieceBar'
import { SelectionBar } from './selection/SelectionBar'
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

type PlacedPiece = PlacedCabinet & { readonly design: CustomPieceDesign }

function holdsPiece(placed: PlacedCabinet): placed is PlacedPiece {
  const design: CabinetDesign = placed.design
  return isCustomPieceDesign(design)
}

function useOpenPiece(): PlacedPiece | null {
  const editingPieceId = useAppStore((state) => state.editor.editingPieceId)
  const selected = useSelectedCabinet()
  return selected !== null && selected.id === editingPieceId && holdsPiece(selected) ? selected : null
}

function PieceColumn({ piece }: { readonly piece: PlacedPiece }): ReactElement {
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
  const Step = STEP_COLUMNS[step]
  return (
    <aside className="column">
      <Step />
    </aside>
  )
}

function Workspace(): ReactElement {
  const step = useAppStore((state) => state.step)
  const piece = useOpenPiece()
  const onPrice = step === 'price'
  return (
    <div className="workspace">
      {piece === null ? <StepColumn step={step} /> : <PieceColumn piece={piece} />}
      <main className={onPrice ? 'stage stage--price' : 'stage'}>
        <div className="viewport-area" inert={onPrice}>
          <div className="viewport-layer">
            <Viewport />
          </div>
          {piece === null ? <SelectionBar /> : <PieceBar spec={piece.design.spec} />}
        </div>
        <Notices />
        {onPrice && <PricePanel />}
      </main>
    </div>
  )
}

export default function App(): ReactElement {
  const loadMaterials = useAppStore((state) => state.loadMaterials)

  useEffect(() => {
    void loadMaterials(materialRepository)
  }, [loadMaterials])

  return (
    <SceneQuoteProvider>
      <div className="app">
        <ProjectBridge />
        <Header />
        <Workspace />
      </div>
    </SceneQuoteProvider>
  )
}
