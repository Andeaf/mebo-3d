import { createDefaultDesign } from '@core/catalog/registry'
import { createEmptyScene, type SceneDesign } from '@core/scene'
import { useAppStore } from '@state/store'

export function startWithBaseCabinet(): void {
  const scene: SceneDesign = {
    ...createEmptyScene(),
    plinth: { heightMm: 0, materialId: 'melamine-white-18' },
    cabinets: [
      {
        id: 'cab-1',
        design: createDefaultDesign('base-cabinet'),
        positionX: 0,
        positionZ: -1220,
        rotationDeg: 0,
        frontMaterialId: null, pieceId: null
      }
    ]
  }
  useAppStore.setState(useAppStore.getInitialState(), true)
  useAppStore.setState({
    scene,
    savedScene: scene,
    selectedCabinetId: 'cab-1',
    nextCabinetNumber: 2
  })
}
