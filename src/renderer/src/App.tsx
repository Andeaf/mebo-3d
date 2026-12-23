import { useEffect, useState, type ReactElement } from 'react'
import type { CompartmentPieceDesign } from '@core/compartment/spec'
import { isCompartmentPieceDesign, isCustomPieceDesign, type CabinetDesign } from '@core/design'
import type { CustomPieceDesign } from '@core/customPiece'
import type { PlacedCabinet } from '@core/scene'
import { useSelectedCabinet } from '@state/selectors'
import { useAppStore, type WorkflowStep } from '@state/store'
import { Catalogue } from './catalogue/Catalogue'
import { CompartmentEditor } from './compartment/CompartmentEditor'
import { FrontPicture } from './compartment/FrontPicture'
import { PieceToolbar } from './compartment/PieceToolbar'
import { Starters } from './compartment/Starters'
import { PriceStage } from './cutlist/PriceStage'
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
import { companySettings } from './settings/companySettings'
import { CompanySettingsScreen } from './settings/CompanySettingsScreen'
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

function PanelPieceColumn({
  piece,
  design
}: {
  readonly piece: PlacedCabinet
  readonly design: CustomPieceDesign
}): ReactElement {
  return (
    <aside className="column column--piece">
      <div className="column__scroll">
        <PieceEditor key={piece.id} placed={piece} spec={design.spec} />
      </div>
      <PiecePricePanel design={design} />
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
  readonly covered: boolean
}

function Workspace({ more, setMore, covered }: WorkspaceProps): ReactElement {
  const step = useAppStore((state) => state.step)
  const selected = useSelectedCabinet()
  const piece = useOpenPiece()
  const pieceView = useAppStore((state) => state.pieceView)
  const onPrice = step === 'price'
  const design = piece?.design ?? null
  const divided = design !== null && isCompartmentPieceDesign(design) ? design : null
  const drawn = divided !== null && pieceView === 'front'
  const canShowMore = selected !== null && piece === null && !onPrice
  useEffect(() => {
    if (more && !canShowMore) {
      setMore(false)
    }
  }, [more, canShowMore, setMore])
  const stageClass = onPrice
    ? 'stage stage--price'
    : divided === null
      ? 'stage'
      : drawn
        ? 'stage stage--piece stage--drawn'
        : 'stage stage--piece'
  return (
    <div className="workspace" inert={covered}>
      {piece !== null && design !== null && isCustomPieceDesign(design) ? (
        <PanelPieceColumn piece={piece} design={design} />
      ) : divided !== null ? null : more && canShowMore ? (
        <aside className="column">
          <MoreOptions key={selected.id} placed={selected} onClose={() => setMore(false)} />
        </aside>
      ) : (
        <StepColumn step={step} />
      )}
      <main className={stageClass}>
        {piece !== null && divided !== null && <PieceToolbar spec={divided.spec} />}
        <div key="viewport" className="viewport-area" inert={onPrice || drawn}>
          <div className="viewport-layer">
            <Viewport />
          </div>
          {piece === null ? (
            <SelectionBar more={more} setMore={setMore} />
          ) : (
            design !== null && isCustomPieceDesign(design) && <PieceBar spec={design.spec} />
          )}
        </div>
        {piece !== null && divided !== null && drawn && <FrontPicture placed={piece} spec={divided.spec} />}
        <Notices />
        {onPrice && <PriceStage />}
      </main>
      {piece !== null && divided !== null && (
        <aside className="column column--parts">
          <CompartmentEditor key={piece.id} placed={piece} spec={divided.spec} />
        </aside>
      )}
    </div>
  )
}

export default function App(): ReactElement {
  const loadMaterials = useAppStore((state) => state.loadMaterials)
  const settingsOpen = useAppStore((state) => state.settingsOpen)
  const [more, setMore] = useState(false)

  useEffect(() => {
    void loadMaterials(materialRepository)
  }, [loadMaterials])

  useEffect(() => {
    void companySettings.getState().read()
  }, [])

  return (
    <SceneQuoteProvider>
      <div className="app">
        <ProjectBridge />
        <Header onStep={() => setMore(false)} />
        <Workspace more={more} setMore={setMore} covered={settingsOpen} />
        {settingsOpen && <CompanySettingsScreen />}
      </div>
    </SceneQuoteProvider>
  )
}
