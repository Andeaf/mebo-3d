import { memo, useDeferredValue, useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import { MAX_PIECE_NAME_LENGTH } from '@core/customPiece'
import { searchPieces, type SavedPiece } from '@core/savedPieces'
import { useAppStore } from '@state/store'
import { formatShortDate } from '../format'
import { useT } from '../i18n'
import { useDraft } from '../panels/useDraft'
import { ChevronIcon } from '../shell/icons'
import { PieceDrawing } from './PieceDrawing'
import { placeCopy, savedPieces, useSavedPieces } from './savedPieces'

function RenameField({ entry, onDone }: { readonly entry: SavedPiece; readonly onDone: () => void }): ReactElement {
  const t = useT()
  const field = useRef<HTMLInputElement | null>(null)
  const { inputProps } = useDraft(entry.name, (text) => {
    if (text.trim() !== '' && text.trim() !== entry.name) {
      void savedPieces.getState().rename(entry.id, text)
    }
  })
  useEffect(() => field.current?.select(), [])
  return (
    <input
      {...inputProps}
      ref={field}
      autoFocus
      className="field__text"
      type="text"
      maxLength={MAX_PIECE_NAME_LENGTH}
      aria-label={t('savedPieces.newName')}
      onBlur={() => {
        inputProps.onBlur()
        onDone()
      }}
    />
  )
}

const PieceRow = memo(function PieceRow({ entry }: { readonly entry: SavedPiece }): ReactElement {
  const t = useT()
  const language = useAppStore((state) => state.language)
  const [renaming, setRenaming] = useState(false)
  const { name, savedAt, design } = entry
  const { widthMm, heightMm, depthMm } = design.spec
  return (
    <li className="saved-piece" data-piece={entry.id}>
      <button type="button" className="saved-piece__place" onClick={() => placeCopy(entry)}>
        <PieceDrawing entry={entry} />
        <span className="saved-piece__text">
          <strong className="saved-piece__name" title={name}>
            {name}
          </strong>
          <span className="saved-piece__facts">
            {widthMm} × {heightMm} × {depthMm}
          </span>
          <span className="saved-piece__facts">{formatShortDate(savedAt, language)}</span>
        </span>
      </button>
      {renaming ? (
        <RenameField entry={entry} onDone={() => setRenaming(false)} />
      ) : (
        <div className="saved-piece__actions">
          <button
            type="button"
            className="button"
            aria-label={`${t('savedPieces.rename')}: ${name}`}
            onClick={() => setRenaming(true)}
          >
            {t('savedPieces.rename')}
          </button>
          <button
            type="button"
            className="button button--danger"
            aria-label={`${t('savedPieces.remove')}: ${name}`}
            onClick={() => void savedPieces.getState().remove(entry.id)}
          >
            {t('savedPieces.remove')}
          </button>
        </div>
      )}
    </li>
  )
})

interface SearchFieldProps {
  readonly query: string
  readonly onQuery: (query: string) => void
  readonly onClose: () => void
}

function SearchField({ query, onQuery, onClose }: SearchFieldProps): ReactElement {
  const t = useT()
  const typed = useRef(false)
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (query === '') {
        onClose()
      } else {
        onQuery('')
      }
    } else if (typed.current && (event.ctrlKey || event.metaKey) && /^[zy]$/i.test(event.key)) {
      event.stopPropagation()
    }
  }
  return (
    <input
      className="field__text"
      type="search"
      autoFocus
      autoComplete="off"
      spellCheck={false}
      placeholder={t('savedPieces.search')}
      aria-label={t('savedPieces.search')}
      value={query}
      onChange={(event) => {
        typed.current = true
        onQuery(event.target.value)
      }}
      onBlur={() => {
        typed.current = false
      }}
      onKeyDown={onKeyDown}
    />
  )
}

function Pieces({ query }: { readonly query: string }): ReactElement {
  const t = useT()
  const pieces = useSavedPieces((state) => state.pieces)
  const found = searchPieces(pieces, query)
  return found.length === 0 ? (
    <p className="note saved-pieces__none" role="status">
      {t('savedPieces.notFound').replace('{query}', () => query.trim())}
    </p>
  ) : (
    <ul className="saved-pieces">
      {found.map((entry) => (
        <PieceRow key={entry.id} entry={entry} />
      ))}
    </ul>
  )
}

export function SavedPiecesList({ onClose }: { readonly onClose: () => void }): ReactElement {
  const t = useT()
  const [query, setQuery] = useState('')
  const shownQuery = useDeferredValue(query)
  const status = useSavedPieces((state) => state.status)
  const isEmpty = useSavedPieces((state) => state.pieces.length === 0)
  return (
    <section className="step" aria-labelledby="saved-pieces-title">
      <div className="saved-pieces__head">
        <button type="button" className="button starters__back" onClick={onClose}>
          <ChevronIcon to="left" />
          {t('starter.back')}
        </button>
        <h2 id="saved-pieces-title" className="step__title">
          {t('savedPieces.title')}
        </h2>
        {!isEmpty && <SearchField query={query} onQuery={setQuery} onClose={onClose} />}
      </div>
      {status === 'newer' || status === 'failed' ? (
        <p className="error">{t(`savedPieces.${status}`)}</p>
      ) : isEmpty ? (
        status === 'ready' && <p className="note">{t('savedPieces.empty')}</p>
      ) : (
        <>
          {query === '' && <p className="note note--small">{t('savedPieces.hint')}</p>}
          <Pieces query={shownQuery} />
        </>
      )}
    </section>
  )
}
