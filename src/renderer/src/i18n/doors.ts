export const doorsNl = {
  'door.opens': 'Deur draait open naar'
} as const

export const doorsEn: Record<keyof typeof doorsNl, string> = {
  'door.opens': 'Door opens to the'
}

export const doorsRo: Record<keyof typeof doorsNl, string> = {
  'door.opens': 'Ușa se deschide spre'
}
