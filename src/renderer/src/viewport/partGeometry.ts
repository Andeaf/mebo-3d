import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import type { Vec3 } from '@core/units'
import type { Part, PartMotion } from './cabinetParts'

const LINE_SHADE = 0.62
const AXES = ['x', 'y', 'z'] as const
type Axis = (typeof AXES)[number]

const FACES: readonly { readonly axis: Axis; readonly sign: 1 | -1; readonly u: Axis; readonly v: Axis }[] = [
  { axis: 'x', sign: 1, u: 'y', v: 'z' },
  { axis: 'x', sign: -1, u: 'z', v: 'y' },
  { axis: 'y', sign: 1, u: 'z', v: 'x' },
  { axis: 'y', sign: -1, u: 'x', v: 'z' },
  { axis: 'z', sign: 1, u: 'x', v: 'y' },
  { axis: 'z', sign: -1, u: 'y', v: 'x' }
]

const QUAD = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1]
] as const

function turned(point: Vec3, angleRad: number): Vec3 {
  const cos = Math.cos(angleRad)
  const sin = Math.sin(angleRad)
  return { x: point.x * cos + point.z * sin, y: point.y, z: point.z * cos - point.x * sin }
}

export function movedPoint(point: Vec3, motion: PartMotion | null): Vec3 {
  if (motion === null) {
    return point
  }
  if (motion.kind === 'slide') {
    return { ...point, z: point.z + motion.distanceMm }
  }
  const around = turned(
    { x: point.x - motion.pivotX, y: point.y, z: point.z - motion.pivotZ },
    motion.angleRad
  )
  return { x: around.x + motion.pivotX, y: around.y, z: around.z + motion.pivotZ }
}

function movedNormal(normal: Vec3, motion: PartMotion | null): Vec3 {
  return motion?.kind === 'turn' ? turned(normal, motion.angleRad) : normal
}

function corner(part: Part, signs: Vec3): Vec3 {
  const { center, size } = part.box
  return movedPoint(
    {
      x: center.x + (signs.x * size.x) / 2,
      y: center.y + (signs.y * size.y) / 2,
      z: center.z + (signs.z * size.z) / 2
    },
    part.motion
  )
}

function vector(entries: Partial<Record<Axis, number>>): Vec3 {
  return { x: entries.x ?? 0, y: entries.y ?? 0, z: entries.z ?? 0 }
}

export function solidGeometry(parts: readonly Part[], originMm: Vec3): BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const grains: number[] = []
  const surfaces: number[] = []
  const indices: number[] = []
  const color = new Color()
  for (const part of parts) {
    const { finish, box, grain } = part
    color.set(finish.color)
    const shift = (box.center.x * 0.37 + box.center.y * 0.21 + box.center.z * 0.13) / 100
    for (const { axis, sign, u, v } of FACES) {
      const first = positions.length / 3
      const normal = movedNormal(vector({ [axis]: sign }), part.motion)
      const along = v === grain ? v : u
      const other = along === u ? v : u
      for (const [a, b] of QUAD) {
        const signs = vector({ [axis]: sign, [u]: a, [v]: b })
        const point = corner(part, signs)
        positions.push(
          (point.x - originMm.x) / 1000,
          (point.y - originMm.y) / 1000,
          (point.z - originMm.z) / 1000
        )
        normals.push(normal.x, normal.y, normal.z)
        colors.push(color.r, color.g, color.b)
        grains.push(
          (signs[along] * box.size[along]) / 2000 + shift,
          (signs[other] * box.size[other]) / 2000 + shift * 1.7
        )
        surfaces.push(finish.wood ? 1 : 0, finish.metalness, finish.roughness)
      }
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('grain', new Float32BufferAttribute(grains, 2))
  geometry.setAttribute('surface', new Float32BufferAttribute(surfaces, 3))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

const EDGE_SIGNS: readonly (readonly [Vec3, Vec3])[] = AXES.flatMap((axis) => {
  const [first, second] = AXES.filter((other) => other !== axis)
  return QUAD.map(
    ([a, b]) =>
      [
        vector({ [axis]: -1, [first]: a, [second]: b }),
        vector({ [axis]: 1, [first]: a, [second]: b })
      ] as const
  )
})

export function lineGeometry(parts: readonly Part[], originMm: Vec3): BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const color = new Color()
  for (const part of parts) {
    if (!part.outlined) {
      continue
    }
    color.set(part.finish.color).multiplyScalar(LINE_SHADE)
    for (const ends of EDGE_SIGNS) {
      for (const signs of ends) {
        const point = corner(part, signs)
        positions.push(
          (point.x - originMm.x) / 1000,
          (point.y - originMm.y) / 1000,
          (point.z - originMm.z) / 1000
        )
        colors.push(color.r, color.g, color.b)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeBoundingSphere()
  return geometry
}
