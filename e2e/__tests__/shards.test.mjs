import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadScenarios, PARTS, problemsOf } from '../shards.mjs'

describe('the parts of the real-app test', () => {
  it('runs every scenario in exactly one part', async () => {
    const { scenarios, partOf } = await loadScenarios()
    const run = PARTS.flatMap((_part, index) => partOf(index + 1))
    expect([...run].sort()).toEqual(Object.keys(scenarios).sort())
  })

  it('has one job in the workflow for every part', () => {
    const workflow = readFileSync('.github/workflows/ci.yml', 'utf-8')
    const parts = /part: \[([\d, ]+)\]/.exec(workflow)?.[1].split(',').map(Number)
    expect(parts).toEqual(PARTS.map((_part, index) => index + 1))
    expect(workflow).toContain('node e2e/run.mjs --part=${{ matrix.part }}')
  })

  it('names what is missing, unknown or double', () => {
    expect(problemsOf([['a', 'b'], ['b', 'x']], { a: ['one'], b: ['two'], c: ['one'] })).toEqual([
      'c is in no part',
      'x does not exist',
      'b is in more than one part',
      'scenario one exists in more than one file'
    ])
  })
})
