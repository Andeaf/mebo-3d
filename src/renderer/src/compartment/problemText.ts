import type { PieceProblem } from '@core/compartment/check'
import type { ConversionProblem } from '@core/compartment/convert'
import type { Translate } from '../i18n'

function mm(value: number): string {
  return String(Math.round(value * 10) / 10)
}

function filled(text: string, values: Readonly<Record<string, string>>): string {
  return Object.entries(values).reduce((result, [key, value]) => result.replaceAll(`{${key}}`, value), text)
}

export function problemText(t: Translate, problem: PieceProblem | ConversionProblem): string {
  switch (problem.code) {
    case 'limit':
      return filled(t(`problem.limit.${problem.field}`), { min: mm(problem.minMm), max: mm(problem.maxMm) })
    case 'too-small': {
      const content = filled(t(`problem.content.${problem.content}`), { count: String(problem.count ?? 0) })
      const own = filled(t(`problem.${problem.axis}`), {
        content,
        needed: mm(Math.ceil(problem.neededMm)),
        has: mm(problem.hasMm)
      })
      if (problem.pieceMinMm === null) {
        return own
      }
      const piece = filled(t(`problem.piece.${problem.axis}`), { piece: mm(problem.pieceMinMm) })
      return problem.content === 'empty' ? piece : `${own} ${piece}`
    }
    case 'drawer-depth':
      return filled(t(problem.inner ? 'problem.innerDrawerDepth' : 'problem.drawerDepth'), {
        min: mm(problem.minMm)
      })
    case 'drawer-front':
      return filled(t(`problem.drawerFront.${problem.axis}`), { max: mm(problem.maxMm), has: mm(problem.hasMm) })
    case 'door-wide':
      return filled(t('problem.doorWide'), { max: mm(problem.maxMm), has: mm(problem.hasMm) })
    case 'door-narrow':
      return filled(t('problem.doorNarrow'), { min: mm(problem.minMm), has: mm(problem.hasMm) })
    case 'panels':
    case 'drawers':
      return filled(t(`problem.${problem.code}`), { max: String(problem.max), has: String(problem.has) })
    case 'structure':
      return t('problem.structure')
  }
}
