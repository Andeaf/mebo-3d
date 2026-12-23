export const doorsNl = {
  'door.opens': 'Draait open naar',
  'door.opens.left': 'Links',
  'door.opens.right': 'Rechts',
  'door.opensTo.left': 'Draait open naar links',
  'door.opensTo.right': 'Draait open naar rechts',
  'pieceView.front': 'Tekening van voren',
  'pieceView.3d': 'Ruimtelijk beeld'
} as const

export const doorsEn: Record<keyof typeof doorsNl, string> = {
  'door.opens': 'Opens to the',
  'door.opens.left': 'Left',
  'door.opens.right': 'Right',
  'door.opensTo.left': 'Opens to the left',
  'door.opensTo.right': 'Opens to the right',
  'pieceView.front': 'Drawing from the front',
  'pieceView.3d': 'View in the room'
}

export const doorsRo: Record<keyof typeof doorsNl, string> = {
  'door.opens': 'Se deschide spre',
  'door.opens.left': 'Stânga',
  'door.opens.right': 'Dreapta',
  'door.opensTo.left': 'Se deschide spre stânga',
  'door.opensTo.right': 'Se deschide spre dreapta',
  'pieceView.front': 'Desen din față',
  'pieceView.3d': 'Vedere în spațiu'
}
