import type { GameSummary } from '../types'

const outcomeStyles = {
  win: 'bg-best/15 text-best',
  loss: 'bg-blunder/15 text-blunder',
  draw: 'bg-surface-2 text-muted',
} as const

const dateFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

interface Props {
  games: GameSummary[]
  /** Ids of games that already have a cached analysis, so we can mark them. */
  analyzedIds?: Set<string>
  onSelect: (game: GameSummary) => void
}

/** A table-like list of games. Each row is a button that opens the review. */
export function GameList({ games, analyzedIds, onSelect }: Props) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
      {games.map((g) => {
        const me = g[g.userColor]
        const opp = g[g.userColor === 'white' ? 'black' : 'white']
        return (
          <li key={g.id}>
            <button
              onClick={() => onSelect(g)}
              className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-3 px-3 py-3 text-left transition hover:bg-surface-2 active:bg-surface-2 sm:gap-4 sm:px-4 sm:grid-cols-[auto_1fr_auto_auto_auto]"
            >
              {/* Small square showing which color the user played */}
              <span
                title={`You played ${g.userColor}`}
                className={`size-4 rounded-sm border border-border ${g.userColor === 'white' ? 'bg-zinc-100' : 'bg-zinc-800'}`}
              />

              <span className="min-w-0">
                <span className="block truncate font-medium">
                  vs {opp.username} <span className="text-muted">({opp.rating})</span>
                </span>
                <span className="block truncate text-xs text-muted">
                  You {me.rating} · {g.opening ?? 'Unknown opening'}
                </span>
                {/* Phones: time control and date move here (their columns are hidden). */}
                <span className="block truncate text-xs text-muted sm:hidden">
                  {g.timeControl} <span className="capitalize">{g.timeClass}</span> · {dateFmt.format(g.endTime)}
                </span>
              </span>

              <span className="hidden text-sm text-muted sm:block">
                {g.timeControl} <span className="capitalize">{g.timeClass}</span>
              </span>
              <span className="hidden text-sm text-muted sm:block">{dateFmt.format(g.endTime)}</span>

              <span className="flex items-center gap-2">
                {analyzedIds?.has(g.id) && (
                  <span title="Already analyzed" className="text-xs text-accent">●</span>
                )}
                <span className={`w-12 rounded px-2 py-0.5 text-center text-xs font-semibold capitalize ${outcomeStyles[g.userOutcome]}`}>
                  {g.userOutcome}
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
