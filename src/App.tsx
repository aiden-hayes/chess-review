import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { GameList } from './components/GameList'
import { useGames } from './hooks/useGames'
import { listAnalyzedGameIds } from './storage/cache'
import type { GameSummary } from './types'

// The review screen pulls in the board and chart libraries. Loading it lazily
// keeps the initial page (the game list) small and fast.
const ReviewScreen = lazy(() => import('./components/ReviewScreen').then((m) => ({ default: m.ReviewScreen })))

const StatsScreen = lazy(() => import('./components/StatsScreen').then((m) => ({ default: m.StatsScreen })))

const LAST_USER_KEY = 'chess-review:last-username'

// One-tap shortcuts shown under the search box, so common accounts don't need typing.
const QUICK_USERS = ['jimmy-426', 'sexychesser4']

function readLastUser(): string {
  try {
    return localStorage.getItem(LAST_USER_KEY) ?? ''
  } catch {
    return ''
  }
}

export default function App() {
  const [username, setUsername] = useState(readLastUser)
  const { state, load } = useGames()
  const [selected, setSelected] = useState<GameSummary | null>(null)
  const [analyzedIds, setAnalyzedIds] = useState<Set<string>>(new Set())
  const [view, setView] = useState<'games' | 'stats'>('games')

  // Refresh the "already analyzed" markers whenever we're showing the list.
  useEffect(() => {
    if (!selected) listAnalyzedGameIds().then(setAnalyzedIds)
  }, [selected, state.status])

  // Auto-load the last username on first visit.
  useEffect(() => {
    if (username) load(username)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function loadUser(name: string) {
    const trimmed = name.trim()
    if (!trimmed) return
    try {
      localStorage.setItem(LAST_USER_KEY, trimmed)
    } catch {
      /* storage unavailable; not important */
    }
    setUsername(trimmed)
    setSelected(null)
    load(trimmed)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    loadUser(username)
  }

  return (
    <div className="mx-auto flex min-h-full max-w-6xl flex-col gap-4 px-3 py-4 sm:gap-6 sm:px-4 sm:py-6">
      <header className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <button onClick={() => setSelected(null)} className="text-xl font-bold tracking-tight">
          ♞ Chess Review
        </button>
        {/* On phones the search form takes the full width, and is hidden while
            reviewing a game so the board gets the screen. */}
        <form onSubmit={submit} className={`flex w-full gap-2 sm:w-auto ${selected ? 'max-sm:hidden' : ''}`}>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="chess.com username"
            aria-label="chess.com username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            // 16px text on phones: iOS Safari zooms the page when focusing smaller inputs.
            className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-base outline-none focus:border-accent sm:w-56 sm:flex-none sm:text-sm"
          />
          <button
            type="submit"
            disabled={state.status === 'loading'}
            className="shrink-0 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-black disabled:opacity-60"
          >
            {state.status === 'loading' ? 'Loading…' : 'Load games'}
          </button>
        </form>
      </header>

      {!selected && (
        <div className="-mt-1 flex flex-wrap items-center gap-2 sm:-mt-2 sm:justify-end">
          <span className="text-xs text-muted">Quick search:</span>
          {QUICK_USERS.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => loadUser(name)}
              disabled={state.status === 'loading'}
              className={`rounded-full border px-3 py-1 text-xs disabled:opacity-60 ${
                'username' in state && state.username.toLowerCase() === name
                  ? 'border-accent text-accent'
                  : 'border-border text-muted hover:border-accent hover:text-white'
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      <main className="flex-1">
        {selected ? (
          <Suspense fallback={<p className="text-muted">Loading review…</p>}>
            <ReviewScreen key={selected.id} game={selected} onBack={() => setSelected(null)} />
          </Suspense>
        ) : (
          <>
            {state.status === 'idle' && (
              <p className="text-muted">Enter a chess.com username to see recent games.</p>
            )}
            {state.status === 'loading' && <p className="text-muted">Fetching games for {state.username}…</p>}
            {state.status === 'error' && (
              <p className="rounded-lg border border-blunder/40 bg-blunder/10 px-4 py-3 text-blunder">{state.message}</p>
            )}
            {state.status === 'done' &&
              (state.games.length === 0 ? (
                <p className="text-muted">
                  No standard chess games found for {state.username}
                  {state.skippedVariants > 0 && ` (skipped ${state.skippedVariants} variant games)`}.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm text-muted">
                      {state.games.length} recent games
                      {state.skippedVariants > 0 && ` · ${state.skippedVariants} variant games hidden`}
                    </p>
                    <div role="tablist" className="flex shrink-0 rounded-lg bg-surface p-0.5 text-sm">
                      {(['games', 'stats'] as const).map((v) => (
                        <button
                          key={v}
                          role="tab"
                          aria-selected={view === v}
                          onClick={() => setView(v)}
                          className={`rounded-md px-3 py-1 capitalize ${view === v ? 'bg-surface-2 font-semibold text-white' : 'text-muted hover:text-white'}`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                  {view === 'games' ? (
                    <GameList games={state.games} analyzedIds={analyzedIds} onSelect={setSelected} />
                  ) : (
                    <Suspense fallback={<p className="text-muted">Loading stats…</p>}>
                      <StatsScreen username={state.username} games={state.games} onOpenGame={setSelected} />
                    </Suspense>
                  )}
                </div>
              ))}
          </>
        )}
      </main>

      <footer className="pb-2 text-center text-xs leading-relaxed text-muted">
        Analysis by{' '}
        <a className="underline" href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noreferrer">
          Stockfish
        </a>{' '}
        (
        <a className="underline" href="/engine/COPYING.txt" target="_blank" rel="noreferrer">
          GPL-3.0
        </a>
        ), running on your device. Not affiliated with chess.com.
      </footer>
    </div>
  )
}
