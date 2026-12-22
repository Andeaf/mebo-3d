import { CUSTOM_PIECE_DEFAULT_MATERIALS } from '../customPiece'
import { defaultContent, divide, setContent, setDoors } from './edit'
import {
  emptyLeaf,
  DEFAULT_HANGING_HEIGHT_MM,
  type CompartmentPieceSpec,
  type ContentType
} from './spec'

export type PieceStarter = 'wardrobe' | 'tv-bench' | 'bookcase' | 'empty'
export const PIECE_STARTERS: readonly PieceStarter[] = ['wardrobe', 'tv-bench', 'bookcase', 'empty']

function box(name: string, widthMm: number, heightMm: number, depthMm: number): CompartmentPieceSpec {
  return {
    name,
    widthMm,
    heightMm,
    depthMm,
    mountingHeightMm: 0,
    onPlinth: false,
    carcassMaterialId: CUSTOM_PIECE_DEFAULT_MATERIALS.board,
    backMaterialId: CUSTOM_PIECE_DEFAULT_MATERIALS.back,
    edgeBandMaterialId: CUSTOM_PIECE_DEFAULT_MATERIALS.edgeBand,
    frontGrain: 'vertical',
    root: emptyLeaf('c-1')
  }
}

function filled(spec: CompartmentPieceSpec, id: string, type: ContentType): CompartmentPieceSpec {
  return setContent(spec, [id], () => defaultContent(spec, id, type))
}

export function createStarterSpec(starter: PieceStarter, name = ''): CompartmentPieceSpec {
  switch (starter) {
    case 'empty':
      return box(name, 1200, 2100, 600)
    case 'bookcase':
      return filled(box(name, 900, 2000, 300), 'c-1', 'shelves')
    case 'tv-bench': {
      const bench: CompartmentPieceSpec = {
        ...box(name, 1800, 400, 400),
        mountingHeightMm: DEFAULT_HANGING_HEIGHT_MM,
        frontGrain: 'horizontal'
      }
      const { spec, selectedIds } = divide(bench, ['c-1'], 3, 'columns')
      return selectedIds.reduce((next, id) => filled(next, id, 'drawers'), spec)
    }
    case 'wardrobe': {
      const { spec, selectedIds } = divide(box(name, 1800, 2400, 600), ['c-1'], 3, 'columns')
      const contents: readonly ContentType[] = ['shelves', 'rail', 'drawers']
      return selectedIds.reduce(
        (next, id, index) => filled(next, id, contents[index]),
        setDoors(spec, selectedIds, 1)
      )
    }
  }
}
