import {
  emptyLeaf,
  isSplit,
  type Compartment,
  type CompartmentPieceSpec,
  type DoorGroup,
  type LeafContent
} from '@core/compartment/spec'
import { createStarterSpec } from '@core/compartment/starters'

export type Random = () => number

export function seeded(seed: number): Random {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

export const between = (random: Random, min: number, max: number): number =>
  min + Math.floor(random() * (max - min + 1))

export function pick<T>(random: Random, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)]
}

export function randomContent(random: Random, heightMm: number): LeafContent {
  const type = pick(random, ['empty', 'shelves', 'drawers', 'rail'] as const)
  switch (type) {
    case 'shelves':
      return { type, count: between(random, 1, Math.min(12, Math.max(1, Math.floor(heightMm / 100)))) }
    case 'drawers':
      return { type, count: between(random, Math.max(1, Math.ceil(heightMm / 600)), Math.min(8, Math.max(2, Math.floor(heightMm / 190)))) }
    default:
      return { type }
  }
}

function randomDoors(random: Random, partWidths: readonly number[], along: boolean): readonly DoorGroup[] {
  const groups: DoorGroup[] = []
  let from = 0
  while (from < partWidths.length) {
    const to = Math.min(partWidths.length - 1, from + between(random, 0, 1))
    const wide = along ? partWidths.slice(from, to + 1).reduce((sum, width) => sum + width, 0) : partWidths[0]
    if (random() < 0.5) {
      groups.push({ from, to, leaves: wide > 560 ? 2 : pick(random, [1, 1, 2]), hinge: pick(random, ['left', 'right']) })
    }
    from = to + 1
  }
  return groups
}

export function randomSpec(random: Random): CompartmentPieceSpec {
  const widthMm = between(random, 200, 4000)
  const heightMm = between(random, 200, 3000)
  let number = 0
  const nextId = (): string => `c-${(number += 1)}`

  const node = (width: number, height: number, level: number, covered: boolean): Compartment => {
    const id = nextId()
    const columns = random() < 0.6
    const extent = columns ? width : height
    const most = Math.min(5, Math.floor((extent + 18) / 200))
    if (level < 3 && most >= 2 && random() < 0.75) {
      const count = between(random, 2, most)
      const free = extent - (count - 1) * 18
      const fixedAt = random() < 0.4 ? between(random, 0, count - 1) : -1
      const fixedMm = between(random, 100, Math.max(100, Math.floor(free / count) + 40)) + pick(random, [0, 0, 0.5])
      const equalMm = fixedAt < 0 ? free / count : (free - fixedMm) / (count - 1)
      const sizes = Array.from({ length: count }, (_, index) => (index === fixedAt ? fixedMm : equalMm))
      const doors = covered || random() < 0.6 ? [] : randomDoors(random, columns ? sizes : sizes.map(() => width), columns)
      return {
        id,
        direction: columns ? 'columns' : 'rows',
        doors,
        parts: sizes.map((size, index) => ({
          size: index === fixedAt ? size : 'equal',
          content: node(
            columns ? size : width,
            columns ? height : size,
            level + 1,
            covered || doors.some((group) => group.from <= index && index <= group.to)
          )
        }))
      }
    }
    return {
      ...emptyLeaf(id),
      content: randomContent(random, height),
      doors: covered || random() < 0.5 ? [] : randomDoors(random, [width], true)
    }
  }

  return {
    ...createStarterSpec('empty'),
    widthMm,
    heightMm,
    depthMm: pick(random, [270, 300, 308, 400, 560, 600, 1000]),
    mountingHeightMm: pick(random, [0, 300]),
    frontGrain: pick(random, ['vertical', 'horizontal']),
    root: node(widthMm - 36, heightMm - 36, 0, false)
  }
}

export function fixedSizes(node: Compartment): readonly (readonly [string, number])[] {
  return isSplit(node)
    ? node.parts.flatMap((part) => [
        ...(part.size === 'equal' ? [] : [[part.content.id, part.size] as const]),
        ...fixedSizes(part.content)
      ])
    : []
}
