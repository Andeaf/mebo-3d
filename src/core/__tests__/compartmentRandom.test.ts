import { describe, expect, it } from 'vitest'
import { checkCompartmentPiece, smallestPieceMm } from '@core/compartment/check'
import { convertToLoosePanels } from '@core/compartment/convert'
import { divide, resizePiece, setContent, setDoors, setHinge, setPartSize, type PieceEdit } from '@core/compartment/edit'
import { generateCompartmentPiece } from '@core/compartment/generate'
import { areaHeight, areaWidth, compartmentAt, layoutPiece } from '@core/compartment/layout'
import { COMPARTMENT_PIECE_LIMITS, compartmentsOf, isSplit, leavesOf, type CompartmentPieceSpec } from '@core/compartment/spec'
import { generateCustomPiece, validateCustomPieceSpec } from '@core/customPiece'
import type { Panel } from '@core/panel'
import type { Box3 } from '@core/units'
import { FRONT, totalOf } from './compartmentFixtures'
import { between, fixedSizes, pick, randomContent, randomSpec, seeded, type Random } from './compartmentRandomSpecs'

const TREES = 6000
const TOUCH_MM = 1e-6
const AXES = ['x', 'y', 'z'] as const

const random = seeded(20261223)
const trees = Array.from({ length: TREES }, () => randomSpec(random))
const legal = trees.filter((spec) => checkCompartmentPiece(spec) === null)

function overlap(a: Box3, b: Box3): boolean {
  return AXES.every(
    (axis) => (a.size[axis] + b.size[axis]) / 2 - Math.abs(a.center[axis] - b.center[axis]) > TOUCH_MM
  )
}

function mayOverlap(a: Panel, b: Panel): boolean {
  const isShell = (panel: Panel): boolean => ['side-left', 'side-right', 'top', 'bottom'].includes(panel.role)
  const isGrooved = (bottom: Panel, part: Panel): boolean =>
    bottom.role === 'drawer-box-bottom' && part.id.startsWith(bottom.id.replace(/bottom$/, ''))
  return (
    (a.role === 'back' && isShell(b)) || (b.role === 'back' && isShell(a)) || isGrooved(a, b) || isGrooved(b, a)
  )
}

function firstFault(spec: CompartmentPieceSpec): string | null {
  const { panels, rails = [] } = generateCompartmentPiece(spec, FRONT)
  if (new Set(panels.map((panel) => panel.id)).size !== panels.length) {
    return 'duplicate panel id'
  }
  const space = { x: spec.widthMm, y: spec.heightMm, z: spec.depthMm + 18 }
  for (const [index, panel] of panels.entries()) {
    for (const axis of AXES) {
      const half = panel.box.size[axis] / 2
      if (panel.box.size[axis] <= 0 || panel.box.center[axis] - half < -TOUCH_MM || panel.box.center[axis] + half > space[axis] + TOUCH_MM) {
        return `${panel.id} lies outside the piece on ${axis}`
      }
    }
    const clash = panels.slice(index + 1).find((other) => overlap(panel.box, other.box) && !mayOverlap(panel, other))
    if (clash !== undefined) {
      return `${panel.id} runs into ${clash.id}`
    }
    if (rails.some((rail) => overlap(rail, panel.box))) {
      return `${panel.id} runs into a rail`
    }
  }
  return null
}

describe('random compartment pieces', () => {
  it('are plentiful and varied', () => {
    expect(legal.length).toBeGreaterThan(2000)
    const leaves = legal.flatMap((spec) => leavesOf(spec.root))
    for (const type of ['empty', 'shelves', 'drawers', 'rail'] as const) {
      expect(leaves.filter((leaf) => leaf.content.type === type).length, type).toBeGreaterThan(300)
    }
    expect(legal.filter((spec) => layoutPiece(spec).doors.some((door) => door.group.to > door.group.from)).length).toBeGreaterThan(200)
    expect(legal.filter((spec) => generateCompartmentPiece(spec, FRONT).panels.some((panel) => panel.noHandle)).length).toBeGreaterThan(100)
  })

  it('never put two panels in one place, nor one outside the piece', () => {
    expect(legal.flatMap((spec) => firstFault(spec) ?? [])).toEqual([])
  })

  it('give every point to the compartment it lies in', () => {
    for (const spec of legal.slice(0, 400)) {
      for (const { node, area } of layoutPiece(spec).compartments) {
        if (!isSplit(node)) {
          const point = {
            x: area.left + random() * areaWidth(area),
            y: area.bottom + random() * areaHeight(area)
          }
          expect(compartmentAt(spec, point)).toBe(node.id)
        }
      }
    }
  })

  it('stay the same furniture as loose panels', () => {
    let converted = 0
    for (const spec of legal) {
      const result = convertToLoosePanels(spec, FRONT)
      if (!result.ok) {
        continue
      }
      converted += 1
      expect(validateCustomPieceSpec(result.spec)).toEqual([])
      const before = generateCompartmentPiece(spec, FRONT)
      const after = generateCustomPiece(result.spec)
      expect(after.panels).toHaveLength(before.panels.length)
      expect(totalOf(after)).toBeCloseTo(totalOf(before), 6)
    }
    expect(converted).toBeGreaterThan(1500)
  })
})

describe('refusals', () => {
  it('name a smallest size that then works, and one millimetre less does not', () => {
    let seen = 0
    let solved = 0
    for (const spec of trees) {
      const problem = checkCompartmentPiece(spec)
      if (problem?.code !== 'too-small' || problem.pieceMinMm === null) {
        continue
      }
      seen += 1
      const field = problem.axis === 'width' ? 'widthMm' : 'heightMm'
      const about = (sizeMm: number): string | null => {
        const found = checkCompartmentPiece(resizePiece(spec, { [field]: sizeMm }))
        if (found === null || found.code === 'drawer-depth') {
          return null
        }
        const width = found.code === 'door-wide' || found.code === 'door-narrow'
        const axis = width ? 'width' : 'axis' in found ? found.axis : null
        return axis === problem.axis ? found.code : null
      }
      expect(about(problem.pieceMinMm)).toBeNull()
      if (checkCompartmentPiece(resizePiece(spec, { [field]: problem.pieceMinMm })) === null) {
        solved += 1
        expect(about(problem.pieceMinMm - 1)).not.toBeNull()
      }
    }
    expect(seen).toBeGreaterThan(300)
    expect(solved).toBeGreaterThan(100)
  })

  it('agree with the smallest size of the piece after a real resize', () => {
    let tested = 0
    for (const spec of legal.slice(0, 700)) {
      for (const field of ['widthMm', 'heightMm'] as const) {
        const minMm = smallestPieceMm(spec, field)
        const isTooSmall = (sizeMm: number): boolean => {
          const found = checkCompartmentPiece(resizePiece(spec, { [field]: sizeMm }))
          return (
            found !== null &&
            ((found.code === 'too-small' && found.axis === (field === 'widthMm' ? 'width' : 'height')) ||
              (field === 'widthMm' && found.code === 'door-narrow'))
          )
        }
        expect(isTooSmall(minMm)).toBe(false)
        if (minMm > COMPARTMENT_PIECE_LIMITS[field].min) {
          tested += 1
          expect(isTooSmall(minMm - 1)).toBe(true)
        }
      }
    }
    expect(tested).toBeGreaterThan(400)
  })

  it('answer any typed number, and a raised limit is then accepted', () => {
    for (const spec of legal.slice(0, 500)) {
      for (const field of ['widthMm', 'heightMm', 'depthMm'] as const) {
        for (const typed of [-500, 0, 20, 99]) {
          const found = checkCompartmentPiece(resizePiece(spec, { [field]: typed }))
          expect(found).not.toBeNull()
          if (found?.code === 'limit' && found.minMm > COMPARTMENT_PIECE_LIMITS[field].min) {
            expect(checkCompartmentPiece(resizePiece(spec, { [field]: found.minMm }))?.code).not.toBe('door-narrow')
          }
        }
      }
    }
  })

  it('name a smallest depth that then works', () => {
    let seen = 0
    for (const spec of legal) {
      const problem = checkCompartmentPiece({ ...spec, depthMm: 150 })
      if (problem === null) {
        continue
      }
      seen += 1
      expect(problem.code).toBe('drawer-depth')
      if (problem.code === 'drawer-depth') {
        expect(checkCompartmentPiece({ ...spec, depthMm: problem.minMm })).toBeNull()
        expect(checkCompartmentPiece({ ...spec, depthMm: problem.minMm - 1 })).toEqual(problem)
        expect(firstFault({ ...spec, depthMm: problem.minMm })).toBeNull()
      }
    }
    expect(seen).toBeGreaterThan(300)
  })
})

function randomEdit(from: Random, spec: CompartmentPieceSpec): PieceEdit {
  const nodes = compartmentsOf(spec.root)
  const splits = nodes.filter(isSplit)
  const siblings = splits.length === 0 ? [] : pick(from, splits).parts.map((part) => part.content.id)
  const start = between(from, 0, Math.max(0, siblings.length - 1))
  const ids = pick(from, [
    [pick(from, nodes).id],
    [pick(from, leavesOf(spec.root)).id],
    siblings.length === 0 ? [spec.root.id] : siblings,
    siblings.length === 0 ? [spec.root.id] : siblings.slice(start, start + 2)
  ])
  const keep = (next: CompartmentPieceSpec): PieceEdit => ({ spec: next, selectedIds: ids })
  switch (between(from, 0, 5)) {
    case 0:
      return divide(spec, ids, between(from, 1, 5), pick(from, ['columns', 'rows']))
    case 1:
      return keep(setContent(spec, ids, () => randomContent(from, 600)))
    case 2:
      return keep(setDoors(spec, ids, pick(from, [0, 1, 2]), from() < 0.5))
    case 3:
      return keep(setPartSize(spec, ids[0], from() < 0.3 ? 'equal' : between(from, 50, 900)))
    case 4:
      return keep(setHinge(spec, ids, pick(from, ['left', 'right'])))
    default:
      return keep(
        resizePiece(spec, {
          [pick(from, ['widthMm', 'heightMm', 'depthMm'] as const)]: between(from, 200, 2500)
        })
      )
  }
}

describe('edits', () => {
  it('give a piece that can be built, or one refusal with a reason', () => {
    const from = seeded(7)
    const refusals = new Map<string, number>()
    let accepted = 0
    for (const start of legal.slice(0, 700)) {
      let spec = start
      for (let step = 0; step < 6; step += 1) {
        const edit = randomEdit(from, spec)
        const problem = checkCompartmentPiece(edit.spec)
        const known = compartmentsOf(edit.spec.root).map((node) => node.id)
        expect(edit.selectedIds.every((id) => known.includes(id))).toBe(true)
        if (problem === null) {
          accepted += 1
          expect(firstFault(edit.spec)).toBeNull()
          spec = edit.spec
        } else {
          refusals.set(problem.code, (refusals.get(problem.code) ?? 0) + 1)
          if (problem.code === 'structure') {
            expect(problem.detail).toMatch(/more than (40 compartments|6 levels)/)
          }
        }
      }
    }
    expect(accepted).toBeGreaterThan(1500)
    expect([...refusals.keys()]).toEqual(expect.arrayContaining(['too-small', 'door-narrow', 'drawer-front', 'drawer-depth']))
  })

  it('a resize keeps the fixed parts and shares the rest equally', () => {
    const from = seeded(11)
    for (const spec of legal) {
      const next = resizePiece(spec, { widthMm: between(from, 200, 4000), heightMm: between(from, 200, 3000) })
      expect(fixedSizes(next.root)).toEqual(fixedSizes(spec.root))
      if (checkCompartmentPiece(next) !== null) {
        continue
      }
      const boxes = new Map(layoutPiece(next).compartments.map((box) => [box.node.id, box.area]))
      for (const split of compartmentsOf(next.root).filter(isSplit)) {
        const sizes = split.parts.map((part) => {
          const area = boxes.get(part.content.id)
          return area === undefined ? 0 : split.direction === 'columns' ? areaWidth(area) : areaHeight(area)
        })
        const equal = sizes.filter((_, index) => split.parts[index].size === 'equal')
        split.parts.forEach((part, index) => {
          expect(sizes[index]).toBeCloseTo(part.size === 'equal' ? equal[0] : part.size, 6)
        })
      }
    }
  })
})
