import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { createDefaultDesign } from '@core/catalog/registry'
import { createEmptyScene, type PlacedCabinet, type RotationDegrees, type SceneDesign } from '@core/scene'
import {
  kitchenSide,
  lookDirection,
  obliqueDirection,
  orthographicFrame,
  perspectiveFrame,
  pieceBounds,
  rightAlongWall,
  sceneBounds,
  showsDepth,
  wallNormal,
  type BoundsMm
} from '../framing'

const cabinet = (id: string, positionX: number, positionZ: number, rotationDeg: RotationDegrees): PlacedCabinet => {
  const design = createDefaultDesign('base-cabinet')
  return {
    id,
    design: { ...design, params: { ...design.params, widthMm: 600, heightMm: 720, depthMm: 560 } } as typeof design,
    positionX,
    positionZ,
    rotationDeg,
    frontMaterialId: null, pieceId: null
  }
}

const sceneOf = (...cabinets: PlacedCabinet[]): SceneDesign => ({
  ...createEmptyScene(),
  room: { ...createEmptyScene().room, widthMm: 4000, lengthMm: 3000 },
  plinth: { heightMm: 100, materialId: 'melamine-white-18' },
  cabinets
})

const BACK_A = cabinet('cab-1', -900, -1220, 0)
const BACK_B = cabinet('cab-2', -300, -1220, 0)
const RIGHT = cabinet('cab-3', 1720, 0, 270)
const LEFT = cabinet('cab-3', -1720, 0, 90)

describe('the side the kitchen is seen from', () => {
  it('faces the fullest wall and looks away from the shorter leg', () => {
    expect(kitchenSide(sceneOf(BACK_A, BACK_B, RIGHT))).toEqual({ wall: 'back', side: -1 })
    expect(kitchenSide(sceneOf(BACK_A, BACK_B, LEFT))).toEqual({ wall: 'back', side: 1 })
    expect(kitchenSide(sceneOf(RIGHT)).wall).toBe('right')
    expect(kitchenSide(sceneOf())).toEqual({ wall: 'back', side: 1 })
  })

  it('stands inside the room, above the kitchen', () => {
    const direction = lookDirection(sceneOf(BACK_A, BACK_B, RIGHT))
    expect(direction.x).toBeLessThan(0)
    expect(direction.y).toBeGreaterThan(0)
    expect(direction.z).toBeGreaterThan(0)
  })

  it('has the right hand of someone facing the wall', () => {
    const { room } = sceneOf()
    expect(rightAlongWall(wallNormal(room, 'back')).toArray()).toEqual([1, 0, 0])
    expect(rightAlongWall(wallNormal(room, 'right')).z).toBe(1)
  })
})

describe('sceneBounds', () => {
  it('runs from the floor to the top above the plinth, with room beside the row', () => {
    expect(sceneBounds(sceneOf(BACK_A, BACK_B))).toEqual({
      minX: -1400,
      maxX: 200,
      minY: 0,
      maxY: 820,
      minZ: -1500,
      maxZ: -940
    })
  })
})

describe('perspectiveFrame', () => {
  it.each([
    [1002, 656],
    [1400, 900],
    [600, 700]
  ])('keeps the kitchen between the buttons and the edges at %d by %d', (width, height) => {
    const bounds: BoundsMm = { minX: -1900, maxX: 1500, minY: 0, maxY: 2200, minZ: -1500, maxZ: -900 }
    const insets = { top: 64, bottom: 100, side: 24 }
    const frame = perspectiveFrame(bounds, new Vector3(0.45, 0.3, 0.85), 40, { width, height }, insets)
    const camera = new PerspectiveCamera(40, width / height, 0.01, 100)
    camera.position.copy(frame.position)
    camera.lookAt(frame.target)
    camera.updateMatrixWorld()
    let widest = 0
    for (const x of [bounds.minX, bounds.maxX]) {
      for (const y of [bounds.minY, bounds.maxY]) {
        for (const z of [bounds.minZ, bounds.maxZ]) {
          const seen = new Vector3(x / 1000, y / 1000, z / 1000).project(camera)
          const pixelX = ((seen.x + 1) / 2) * width
          const pixelY = ((1 - seen.y) / 2) * height
          expect(pixelX).toBeGreaterThan(insets.side - 3)
          expect(pixelX).toBeLessThan(width - insets.side + 3)
          expect(pixelY).toBeGreaterThan(insets.top - 3)
          expect(pixelY).toBeLessThan(height - insets.bottom + 3)
          widest = Math.max(widest, Math.abs(seen.x), Math.abs(seen.y))
        }
      }
    }
    expect(widest).toBeGreaterThan(0.6)
  })
})

describe('orthographicFrame', () => {
  it('fits the tighter side and moves the wall clear of the buttons', () => {
    const size = { width: 1000, height: 600 }
    const up = new Vector3(0, 1, 0)
    const centre = new Vector3(0, 1.25, 0)
    const even = orthographicFrame(4000, 2500, centre, up, size, { top: 100, bottom: 100, side: 50 })
    expect(even.pixelsPerMeter).toBe(160)
    expect(even.target.y).toBe(1.25)
    const uneven = orthographicFrame(4000, 2500, centre, up, size, { top: 100, bottom: 40, side: 50 })
    expect(uneven.pixelsPerMeter).toBe(184)
    expect(uneven.target.y).toBeCloseTo(1.25 + 30 / 184, 6)
    const wide = orthographicFrame(9000, 2500, centre, up, size, { top: 100, bottom: 100, side: 50 })
    expect(wide.pixelsPerMeter).toBe(100)
  })
})

describe('the direction a piece is seen from', () => {
  const turnedTo = (rotationDeg: RotationDegrees): Vector3 =>
    new Vector3(Math.sin((rotationDeg * Math.PI) / 180), 0, Math.cos((rotationDeg * Math.PI) / 180))

  it.each([0, 90, 180, 270] as const)('is oblique to a piece turned by %d degrees, from its front', (rotationDeg) => {
    const piece = cabinet('cab-1', 0, 0, rotationDeg)
    const front = turnedTo(rotationDeg)
    expect(showsDepth(piece, front)).toBe(false)
    expect(showsDepth(piece, new Vector3(0.05, 1, 0.05))).toBe(false)
    for (const from of [front, front.clone().negate(), new Vector3(1, 0.4, 1), new Vector3(-1, 0.4, 0.2)]) {
      const direction = obliqueDirection(sceneOf(piece), piece, from)
      expect(direction.dot(front)).toBeGreaterThan(0.8)
      expect(direction.y).toBeGreaterThan(0.2)
      expect(showsDepth(piece, direction)).toBe(true)
    }
  })

  it('stays on the side it was on, unless a neighbour hides that side', () => {
    const fromRight = new Vector3(0.6, 0.3, 1)
    expect(obliqueDirection(sceneOf(BACK_A), BACK_A, fromRight).x).toBeGreaterThan(0)
    expect(obliqueDirection(sceneOf(BACK_A, BACK_B), BACK_A, fromRight).x).toBeLessThan(0)
    expect(obliqueDirection(sceneOf(BACK_A, BACK_B), BACK_B, fromRight).x).toBeGreaterThan(0)
  })

  it.each([
    [300, 400, 250],
    [1800, 2700, 900],
    [3600, 400, 400],
    [400, 2400, 1000]
  ])('shows all of a piece of %d x %d x %d, and its depth', (widthMm, heightMm, depthMm) => {
    const size = { width: 714, height: 513 }
    const insets = { top: 100, bottom: 40, side: 60 }
    const base = cabinet('cab-1', 0, 0, 90)
    const { kind, params } = createDefaultDesign('base-cabinet')
    const piece = { ...base, design: { kind, params: { ...params, widthMm, heightMm, depthMm } } } as PlacedCabinet
    const bounds = pieceBounds(piece, 0)
    expect([bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, bounds.maxZ - bounds.minZ]).toEqual([depthMm, heightMm, widthMm])
    const frame = perspectiveFrame(bounds, obliqueDirection(sceneOf(piece), piece, new Vector3(1, 0, 0)), 36, size, insets)
    const camera = new PerspectiveCamera(36, size.width / size.height, 0.01, 100)
    camera.position.copy(frame.position)
    camera.lookAt(frame.target)
    camera.updateMatrixWorld()
    const pixel = (x: number, y: number, z: number): [number, number] => {
      const seen = new Vector3(x / 1000, y / 1000, z / 1000).project(camera)
      return [((seen.x + 1) / 2) * size.width, ((1 - seen.y) / 2) * size.height]
    }
    for (const z of [bounds.minZ, bounds.maxZ]) {
      for (const y of [bounds.minY, bounds.maxY]) {
        for (const x of [bounds.minX, bounds.maxX]) {
          const [across, down] = pixel(x, y, z)
          expect(across).toBeGreaterThan(insets.side - 3)
          expect(across).toBeLessThan(size.width - insets.side + 3)
          expect(down).toBeGreaterThan(insets.top - 3)
          expect(down).toBeLessThan(size.height - insets.bottom + 3)
        }
        const [front] = pixel(bounds.maxX, y, z)
        const [back] = pixel(bounds.minX, y, z)
        expect(Math.abs(front - back)).toBeGreaterThan(8)
      }
    }
  })
})
