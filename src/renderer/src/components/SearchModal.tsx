import { useI18n } from '@renderer/contexts/I18nContext'
import React, { useEffect, useRef, useState } from 'react'
import { SearchResult } from 'src/preload/types/ipc-types'
import { Icon, Spinner } from './ui/Icon'

interface SearchModalProps {
  isOpen: boolean
  onClose: () => void
  onSelectResult: (lectureId: number) => void
}

export const SearchModal: React.FC<SearchModalProps> = ({ isOpen, onClose, onSelectResult }) => {
  const { t } = useI18n()

  const [query, setQuery] = useState<string>('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [isSearching, setIsSearching] = useState<boolean>(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 0)
      window.api.invoke('rebuild-search-index')
    } else {
      setTimeout(() => {
        setQuery('')
        setResults([])
      })
    }
  }, [isOpen])

  useEffect(() => {
    if (!query.trim()) {
      setTimeout(() => {
        setResults([])
      })
      return
    }

    const timer = setTimeout(async (): Promise<void> => {
      setIsSearching(true)
      try {
        const data = await window.api.invoke('search-index', query)
        setResults(data)
      } catch (err) {
        console.error('Search failed', err)
      } finally {
        setIsSearching(false)
      }
    }, 300)

    return () => clearTimeout(timer)
  }, [query])

  if (!isOpen) return null

  const titleMatches = results.filter((r) => r.matchType === 'title')
  const transcriptMatches = results.filter((r) => r.matchType === 'transcript')

  const renderResult = (res: SearchResult): React.JSX.Element => (
    <li key={res.id}>
      <button
        type="button"
        className="result"
        onClick={() => {
          onSelectResult(res.lectureId)
          onClose()
        }}
      >
        <span className="block truncate">{res.lectureTitle}</span>
        <span className="block truncate text-xs text-muted">
          {res.courseTitle}, {res.chapterTitle}
        </span>
        {res.textSnippet && res.textSnippet !== 'Matched in title' && (
          <span className="block mt-1 text-sm text-ink-2 line-clamp-2">“{res.textSnippet}”</span>
        )}
      </button>
    </li>
  )

  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.components.sidebar.search}
        className="dialog dialog--wide palette"
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose()
        }}
      >
        <div className="palette__input">
          <Icon name="search" size={18} className="text-accent" />
          <label htmlFor="search-input" className="visually-hidden">
            {t.components.sidebar.search}
          </label>
          <input
            id="search-input"
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.components.search.placeholder}
          />
          {isSearching && <Spinner />}
          <kbd className="kbd">Esc</kbd>
        </div>

        <div className="max-h-[60dvh] overflow-y-auto pb-2" role="region" aria-live="polite">
          {query.trim() && results.length === 0 && !isSearching && (
            <p className="px-5 py-8 text-muted">{t('components.search.noResults', { query })}</p>
          )}

          {titleMatches.length > 0 && (
            <>
              <h3 className="palette__group">{t.components.search.titleMatches}</h3>
              <ul>{titleMatches.map(renderResult)}</ul>
            </>
          )}

          {transcriptMatches.length > 0 && (
            <>
              <h3 className="palette__group">{t.components.search.transcriptMatches}</h3>
              <ul>{transcriptMatches.map(renderResult)}</ul>
            </>
          )}
        </div>

        <div className="flex justify-between gap-4 px-5 py-3 border-t border-rule text-xs text-muted">
          <span>{t.components.search.customEngine}</span>
        </div>
      </div>
    </div>
  )
}
