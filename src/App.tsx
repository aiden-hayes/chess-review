import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { GameList } from './components/GameList'
import { useGames } from './hooks/useGames'
import { listAnalyzedGameIds } from './storage/cache'
import type { GameSummary } from './types'

// The review screen pulls in the board and chart libraries. Loading it lazily
// keeps the initial page (the game list) small and fast.
const ReviewScreen = lazy(() => import('./components/ReviewScreen').then((m) => ({ default: m.ReviewScreen })))

const LAST_USER_KEY = 'chess-review:last-username'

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

  // Refresh the "already analyzed" markers whenever we're showing the list.
  useEffect(() => {
    if (!selected) listAnalyzedGameIds().then(setAnalyzedIds)
  }, [selected, state.status])

  // Auto-load the last username on first visit.
  useEffect(() => {
    if (username) load(username)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!username.trim()) return
    try {
      localStorage.setItem(LAST_USER_KEY, username.trim())
    } catch {
      /* storage unavailable; not important */
    }
    setSelected(null)
    load(username)
  }

  return (
    <div className="mx-auto flex min-h-full max-w-6xl flex-col gap-6 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <button onClick={() => setSelected(null)} className="text-xl font-bold tracking-tight">
          ♞ Chess Review
        </button>
        <form onSubmit={submit} className="flex gap-2">
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="chess.com username"
            aria-label="chess.com username"
            className="w-56 rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
          />
          <button
            type="submit"
            disabled={state.status === 'loading'}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-black disabled:opacity-60"
          >
            {state.status === 'loading' ? 'Loading…' : 'Load games'}
          </button>
        </form>
      </header>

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
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-muted">
                    {state.games.length} recent games
                    {state.skippedVariants > 0 && ` · ${state.skippedVariants} variant games hidden`}
                  </p>
                  <GameList games={state.games} analyzedIds={analyzedIds} onSelect={setSelected} />
                </div>
              ))}
          </>
        )}
      </main>
    </div>
  )
}
