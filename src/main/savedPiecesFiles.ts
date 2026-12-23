export interface SavedPiecesFileNames {
  readonly pieces: string
  readonly damaged: (number: number) => string
}

export function savedPiecesFileNames(packaged: boolean): SavedPiecesFileNames {
  const name = packaged ? 'saved-pieces' : 'saved-pieces-dev'
  return {
    pieces: `${name}.json`,
    damaged: (number) => (number === 1 ? `${name}-damaged.json` : `${name}-damaged-${number}.json`)
  }
}
