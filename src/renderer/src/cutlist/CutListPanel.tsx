import { useMemo, type ReactElement } from 'react'
import { buildCutList } from '@core/cutList/cutList'
import { cellText, cutListTables, startsGroup, type CutListView, type ListTable } from '@core/cutList/tables'
import { buildForPlaced } from '@state/selectors'
import { useAppStore } from '@state/store'
import { useT } from '../i18n'
import { Segmented } from '../panels/Segmented'
import { cutListLabels, cutListNotices } from './labels'

function ListTableView({ table }: { readonly table: ListTable }): ReactElement {
  const cellClass = (column: number): string | undefined =>
    table.columns[column].numeric ? 'cutlist__number' : undefined
  return (
    <>
      <h3 className="cutlist__title">{table.title}</h3>
      <table className={`cutlist__table cutlist__table--${table.id}`}>
        <thead>
          <tr>
            {table.columns.map((column, index) => (
              <th key={column.label} scope="col" className={cellClass(index)}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index} className={startsGroup(table, index) ? 'cutlist__next' : undefined}>
              {row.map((cell, column) => (
                <td key={table.columns[column].label} className={cellClass(column)}>
                  {cell === null ? '–' : cellText(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

interface CutListPanelProps {
  readonly view: CutListView
  readonly setView: (view: CutListView) => void
}

export function CutListPanel({ view, setView }: CutListPanelProps): ReactElement {
  const t = useT()
  const scene = useAppStore((state) => state.scene)
  const priceDb = useAppStore((state) => state.priceDb)
  const list = useMemo(
    () => (priceDb === null ? null : buildCutList(scene, priceDb, (placed) => buildForPlaced(scene, placed))),
    [scene, priceDb]
  )
  const tables = useMemo(
    () => (list === null ? [] : cutListTables(list, view, cutListLabels(t))),
    [list, view, t]
  )

  if (list === null || tables.length === 0) {
    return (
      <section className="cutlist" aria-label={t('cutlist.title')}>
        <p className="note">{t(list === null ? 'cutlist.noMaterials' : 'cutlist.empty')}</p>
      </section>
    )
  }
  return (
    <section className="cutlist" aria-label={t('cutlist.title')}>
      <div className="cutlist__head">
        <div className="cutlist__notices">
          {cutListNotices(t).map((notice) => (
            <p key={notice}>{notice}</p>
          ))}
        </div>
        <Segmented
          label={t('cutlist.view')}
          options={[
            { value: 'per-cabinet', label: t('cutlist.perCabinet') },
            { value: 'combined', label: t('cutlist.combined') }
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      {tables.map((table) => (
        <ListTableView key={table.id} table={table} />
      ))}
    </section>
  )
}
