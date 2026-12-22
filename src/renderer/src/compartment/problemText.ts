import type { PieceNotice } from '@state/store'
import type { Translate } from '../i18n'

export function shownMm(t: Translate, mm: number): string {
  return String(Math.round(mm * 10) / 10).replace('.', t('compartment.decimalMark'))
}

export function filled(text: string, values: Readonly<Record<string, string>>): string {
  return Object.entries(values).reduce((result, [key, value]) => result.replaceAll(`{${key}}`, value), text)
}

export function problemText(t: Translate, problem: PieceNotice): string {
  switch (problem.code) {
    case 'doors-doubled':
      return filled(t('problem.doorsDoubled'), { max: shownMm(t, problem.maxMm), count: String(problem.count) })
    case 'limit':
      return filled(t(`problem.limit.${problem.field}`), { min: shownMm(t, problem.minMm), max: shownMm(t, problem.maxMm) })
    case 'too-small': {
      const content = filled(t(`problem.content.${problem.content}`), { count: String(problem.count ?? 0) })
      const own = filled(t(`problem.${problem.axis}`), {
        content,
        needed: shownMm(t, Math.ceil(problem.neededMm)),
        has: shownMm(t, problem.hasMm)
      })
      if (problem.pieceMinMm === null) {
        return own
      }
      const piece = filled(t(`problem.piece.${problem.axis}`), { piece: shownMm(t, problem.pieceMinMm) })
      return problem.content === 'empty' ? piece : `${own} ${piece}`
    }
    case 'drawer-depth':
      return filled(t(problem.inner ? 'problem.innerDrawerDepth' : 'problem.drawerDepth'), {
        min: shownMm(t, problem.minMm)
      })
    case 'drawer-front':
      return filled(t(`problem.drawerFront.${problem.axis}`), { max: shownMm(t, problem.maxMm), has: shownMm(t, problem.hasMm) })
    case 'door-wide':
      return filled(t(problem.leaves === 2 ? 'problem.doorsWide' : 'problem.doorWide'), { max: shownMm(t, problem.maxMm), has: shownMm(t, problem.hasMm) })
    case 'door-narrow':
      return filled(t('problem.doorNarrow'), { min: shownMm(t, problem.minMm), has: shownMm(t, problem.hasMm) })
    case 'panels':
    case 'drawers':
      return filled(t(`problem.${problem.code}`), { max: String(problem.max), has: String(problem.has) })
    case 'structure':
      return t('problem.structure')
  }
}
