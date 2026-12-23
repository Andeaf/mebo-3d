const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

const pad = (value: number, length: number): string => String(value).padStart(length, '0')

export function dayOf(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`
}

function utcDate(day: string): Date | null {
  const match = DAY.exec(day)
  if (match === null) {
    return null
  }
  const [year, month, date] = match.slice(1).map(Number)
  const utc = new Date(Date.UTC(year, month - 1, date))
  return year >= 1900 && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === date ? utc : null
}

export function isDay(day: string): boolean {
  return utcDate(day) !== null
}

export function addDays(day: string, days: number): string {
  const start = utcDate(day)
  if (start === null) {
    throw new Error(`not a day: ${day}`)
  }
  const end = new Date(start.getTime() + days * 86_400_000)
  return `${pad(end.getUTCFullYear(), 4)}-${pad(end.getUTCMonth() + 1, 2)}-${pad(end.getUTCDate(), 2)}`
}

export function dayFromText(text: string): string | null {
  const parts = text.trim().split(/[-/. ]+/)
  if (parts.length !== 3) {
    return null
  }
  const [year, month, date] = parts[0].length === 4 ? parts : [parts[2], parts[1], parts[0]]
  const full = year.length === 2 ? `20${year}` : year
  const day = `${full}-${month.padStart(2, '0')}-${date.padStart(2, '0')}`
  return isDay(day) ? day : null
}

export function dayAsText(day: string): string {
  const [year, month, date] = day.split('-')
  return `${date}-${month}-${year}`
}
