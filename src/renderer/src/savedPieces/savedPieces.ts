import { useStore } from 'zustand'
import { isPieceDesign } from '@core/design'
import { PIECE_STARTERS } from '@core/compartment/starters'
import { copyOfSavedPiece, type SavedPiece } from '@core/savedPieces'
import { findPlacedCabinet } from '@core/scene'
import { createSavedPiecesState, type SavedPiecesState } from '@state/savedPieces'
import { useAppStore } from '@state/store'
import { dictionaries, translateNow } from '../i18n'
import { commitPendingField } from '../panels/pendingField'

export const savedPieces = createSavedPiecesState({
  read: () => window.api.readSavedPieces(),
  change: (change) => window.api.changeSavedPieces(change)
})

export function useSavedPieces<T>(select: (state: SavedPiecesState) => T): T {
  return useStore(savedPieces, select)
}

const STARTER_NAMES = Object.values(dictionaries).flatMap((words) =>
  PIECE_STARTERS.map((starter) => words[`starter.${starter}`])
)

export function finishPiece(): void {
  const { editor, exitPieceEditor } = useAppStore.getState()
  if (editor.editingPieceId === null) {
    exitPieceEditor()
    return
  }
  commitPendingField()
  const placed = findPlacedCabinet(useAppStore.getState().scene, editor.editingPieceId)
  exitPieceEditor()
  if (placed === undefined || placed.pieceId === null || !isPieceDesign(placed.design)) {
    return
  }
  const { pieceId, design, frontMaterialId } = placed
  void savedPieces.getState().finish({
    id: pieceId,
    design,
    frontMaterialId,
    kindName: translateNow(`kind.${design.kind}`),
    starterNames: STARTER_NAMES
  })
}

export function placeCopy(entry: SavedPiece): void {
  const before = useAppStore.getState()
  before.addPieceCopy(copyOfSavedPiece(entry))
  const { scene, selectedCabinetId, nextCabinetNumber } = useAppStore.getState()
  const placed = selectedCabinetId === null ? undefined : findPlacedCabinet(scene, selectedCabinetId)
  if (placed !== undefined && nextCabinetNumber !== before.nextCabinetNumber) {
    savedPieces.getState().copyPlaced(placed)
  }
}
