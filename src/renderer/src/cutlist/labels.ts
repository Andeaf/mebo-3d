import { CUT_PARTS, type CutPart } from '@core/cutList/cutList'
import type { CutListLabels } from '@core/cutList/tables'
import type { Translate } from '../i18n'

export function cutListLabels(t: Translate): CutListLabels {
  return {
    partsPerCabinet: t('cutlist.partsPerCabinet'),
    partsCombined: t('cutlist.partsCombined'),
    worktops: t('cutlist.worktops'),
    hardware: t('cutlist.hardware'),
    cabinet: t('cutlist.column.cabinet'),
    part: t('cutlist.column.part'),
    quantity: t('cutlist.column.quantity'),
    length: t('cutlist.column.length'),
    width: t('cutlist.column.width'),
    depth: t('cutlist.column.depth'),
    thickness: t('cutlist.column.thickness'),
    material: t('cutlist.column.material'),
    edgeBand: t('cutlist.column.edgeBand'),
    name: t('cutlist.column.name'),
    unit: t('cutlist.column.unit'),
    cutLength: t('cutlist.column.cutLength'),
    alongLength: t('cutlist.edge.length'),
    alongWidth: t('cutlist.edge.width'),
    parts: Object.fromEntries(CUT_PARTS.map((part) => [part, t(`cutlist.part.${part}`)])) as Record<
      CutPart,
      string
    >,
    units: { m2: t('unit.m2'), m: t('unit.m'), piece: t('unit.piece') },
    kindName: (kind) => t(`kind.${kind}`)
  }
}

export function cutListNotices(t: Translate): readonly string[] {
  return [t('cutlist.unconfirmed'), t('cutlist.noticeSizes'), t('cutlist.noticeBands')]
}
