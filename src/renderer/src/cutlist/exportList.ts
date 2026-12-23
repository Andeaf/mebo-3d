import { cutListCsv } from '@core/cutList/csv'
import { buildCutList } from '@core/cutList/cutList'
import { cutListHtml } from '@core/cutList/html'
import { cutListTables, type CutListView } from '@core/cutList/tables'
import { buildForPlaced } from '@state/selectors'
import { useAppStore } from '@state/store'
import type { ExportRequest, ExportResult } from '../../../preload/api'
import { formatDate } from '../format'
import { translateNow, type TranslationKey } from '../i18n'
import { commitPendingField } from '../panels/pendingField'
import { cutListLabels, cutListNotices } from './labels'

export type ExportKind = 'pdf' | 'print' | 'csv'

const FAILURE_KEYS: Readonly<Record<'write' | 'render' | 'open', TranslationKey>> = {
  write: 'cutlist.error.io',
  render: 'cutlist.error.render',
  open: 'cutlist.error.open'
}

function requestFor(kind: ExportKind, view: CutListView): ExportRequest | null {
  const { scene, priceDb, project, language } = useAppStore.getState()
  if (priceDb === null || scene.cabinets.length === 0) {
    return null
  }
  const t = translateNow
  const projectName = project.name ?? t('project.untitled')
  const title = t('cutlist.title')
  const notices = cutListNotices(t)
  const list = buildCutList(scene, priceDb, (placed) => buildForPlaced(scene, placed))
  const tables = cutListTables(list, kind === 'csv' ? 'per-cabinet' : view, cutListLabels(t))
  return {
    suggestedName: `${projectName} - ${title}`,
    filterName: t(kind === 'csv' ? 'cutlist.csvFilter' : 'cutlist.pdfFilter'),
    content:
      kind === 'csv'
        ? cutListCsv(tables, notices)
        : cutListHtml({
            language,
            title,
            warning: t('cutlist.unconfirmed'),
            projectName,
            date: formatDate(new Date(), language),
            pageOf: t('cutlist.page'),
            notices,
            tables
          })
  }
}

function send(kind: ExportKind, request: ExportRequest): Promise<ExportResult> {
  switch (kind) {
    case 'pdf':
      return window.api.savePdf(request)
    case 'print':
      return window.api.printPdf(request)
    case 'csv':
      return window.api.saveCsv(request)
  }
}

export function failureText(result: Extract<ExportResult, { status: 'failed' }>): string {
  return result.reason === 'locked'
    ? translateNow('cutlist.error.locked').replace('{file}', () => result.fileName)
    : `${translateNow(FAILURE_KEYS[result.reason])} ${result.message}`
}

export async function exportCutList(kind: ExportKind, view: CutListView): Promise<ExportResult> {
  commitPendingField()
  const { flowBusy, setFlowBusy, setProjectError } = useAppStore.getState()
  const request = requestFor(kind, view)
  if (flowBusy || request === null) {
    return { status: 'cancelled' }
  }
  setFlowBusy(true)
  try {
    const result = await send(kind, request)
    if (result.status !== 'cancelled') {
      setProjectError(result.status === 'failed' ? failureText(result) : null)
    }
    return result
  } catch (error) {
    setProjectError(`${translateNow('cutlist.error.io')} ${error instanceof Error ? error.message : String(error)}`)
    return { status: 'cancelled' }
  } finally {
    setFlowBusy(false)
  }
}
