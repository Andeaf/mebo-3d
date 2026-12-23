export const FULL_BASIS_POINTS = 10_000
const LEAST_DIFFERENCE = 1e-6

export function centsOf(eur: number): number {
  return Math.round(Number(eur.toFixed(2)) * 100)
}

export function share(cents: number, basisPoints: number): number {
  return Math.floor((cents * basisPoints + FULL_BASIS_POINTS / 2) / FULL_BASIS_POINTS)
}

export function withMarkup(cents: number, basisPoints: number): number {
  return cents + share(cents, basisPoints)
}

export function divide(total: number, exact: readonly number[]): readonly number[] {
  const floors = exact.map((value) => Math.floor(value + LEAST_DIFFERENCE))
  const left = total - floors.reduce((sum, value) => sum + value, 0)
  const rest = exact.map((value, index) => ({ index, part: value - floors[index] }))
  const step = left < 0 ? -1 : 1
  rest.sort((a, b) => {
    const difference = step * (b.part - a.part)
    return Math.abs(difference) > LEAST_DIFFERENCE ? difference : a.index - b.index
  })
  const parts = [...floors]
  const candidates = rest.filter(({ index }) => step > 0 || floors[index] > 0)
  for (let given = 0; given < Math.abs(left) && candidates.length > 0; given += 1) {
    parts[candidates[given % candidates.length].index] += step
  }
  return parts
}

export function divideInProportion(total: number, weights: readonly number[]): readonly number[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  return divide(
    total,
    weights.map((weight) => (sum === 0 ? total / weights.length : (total * weight) / sum))
  )
}

export function roundToStep(cents: number, step: number): number {
  return Math.max(step, Math.floor((cents + step / 2) / step) * step)
}
