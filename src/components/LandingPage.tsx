import { useState } from 'react'
import type { SearchEntry } from '../storage/searchHistory'

export interface QuickUser {
  name: string
  /** Optional little label shown next to the button. */
  note?: string
}

interface Props {
  quickUsers: QuickUser[]
  history: SearchEntry[]
  onSearch: (username: string) => void
  onClearHistory: () => void
}

const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** The home screen: one-tap quick searches plus this browser's search history. */
export function LandingPage({ quickUsers, history, onSearch, onClearHistory }: Props) {
  const [showHistory, setShowHistory] = useState(false)

  return (
    <div className="flex flex-col gap-6">
      <p className="text-muted">Enter a chess.com username to see recent games, or pick one below.</p>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Quick search</h2>
        <div className="flex flex-wrap gap-3">
          {quickUsers.map((u) => (
            <button
              key={u.name}
              type="button"
              onClick={() => onSearch(u.name)}
              className="flex items-baseline gap-2 rounded-lg border border-border bg-surface px-4 py-3 text-left hover:border-accent"
            >
              <span className="font-semibold">{u.name}</span>
              {u.note && <span className="text-xs text-muted">{u.note}</span>}
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            aria-expanded={showHistory}
            className="text-sm font-semibold uppercase tracking-wide text-muted hover:text-white"
          >
            {showHistory ? '▾' : '▸'} Search history ({history.length})
          </button>
          {showHistory && history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Clear your whole search history?')) onClearHistory()
              }}
              className="text-xs text-muted underline hover:text-white"
            >
              Clear
            </button>
          )}
        </div>
        {showHistory &&
          (history.length === 0 ? (
            <p className="text-sm text-muted">No searches yet.</p>
          ) : (
            <>
              <p className="text-xs text-muted">Saved only in this browser. Nobody else can see it.</p>
              <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-surface">
                {history.map((e) => (
                  <li key={`${e.at}-${e.username}`}>
                    <button
                      type="button"
                      onClick={() => onSearch(e.username)}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-surface-2"
                    >
                      <span>{e.username}</span>
                      <span className="text-xs text-muted">{dateFmt.format(e.at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ))}
      </section>
    </div>
  )
}
