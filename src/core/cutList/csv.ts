import { cellText, type ListCell, type ListTable } from './tables'

const BYTE_ORDER_MARK = '\uFEFF'
const LINE_END = '\r\n'
const RUNS_AS_FORMULA = /^[=+\-@\t\r]/

function csvField(cell: ListCell): string {
  const shown = cellText(cell)
  const safe = typeof cell === 'string' && RUNS_AS_FORMULA.test(shown) ? `'${shown}` : shown
  return /[;"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

function csvLine(cells: readonly ListCell[]): string {
  return cells.map(csvField).join(';')
}

export function cutListCsv(tables: readonly ListTable[], notices: readonly string[]): string {
  const blocks = [
    ...tables.map((table) => [table.columns.map((column) => column.label), ...table.rows]),
    notices.map((notice) => [notice])
  ]
  return (
    BYTE_ORDER_MARK +
    blocks
      .map((block) => block.map((line) => csvLine(line) + LINE_END).join(''))
      .join(LINE_END)
  )
}
