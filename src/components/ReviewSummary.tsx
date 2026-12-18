import { CLASSIFICATIONS, type GameReview } from '../analysis/types'
import type { Color, GameSummary } from '../types'
import { ClassificationBadge } from './ClassificationBadge'
import { CLASSIFICATION_INFO } from './classificationInfo'

const missed = (review: GameReview, color: Color) => review.moves.filter((m) => m.color === color && m.missedWin).length

/**
 * Compact accuracy + game rating for both players, kept near the top of the
 * side panel so it's visible next to the board without scrolling.
 */
export function AccuracyCard({ review, game }: { review: GameReview; game: GameSummary }) {
  const side = (color: Color) => (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1">
      <span className="w-full truncate text-center text-xs text-muted" title={game[color].username}>
        {game[color].username}
      </span>
      <span
        className={`w-20 rounded py-1 text-center text-lg font-bold tabular-nums ${
          color === 'white' ? 'bg-zinc-100 text-zinc-900' : 'bg-zinc-700'
        }`}
      >
        {review.accuracy[color].toFixed(1)}
      </span>
      <span className="text-xs text-muted" title="Estimated rating for how this player played this game">
        Game rating <span className="font-semibold text-white tabular-nums">{review.gameRating[color] ?? '—'}</span>
      </span>
    </div>
  )
  return (
    <div className="flex items-center gap-3">
      {side('white')}
      <span className="shrink-0 text-sm font-semibold text-muted">Accuracy</span>
      {side('black')}
    </div>
  )
}

/** Accuracy for both players plus a count of each move type. */
export function ReviewSummary({ review, game }: { review: GameReview; game: GameSummary }) {
  return (
    <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-1.5 text-sm">
      <span />
      <span className="w-16 truncate text-center text-xs text-muted" title={game.white.username}>
        {game.white.username}
      </span>
      <span className="w-16 truncate text-center text-xs text-muted" title={game.black.username}>
        {game.black.username}
      </span>

      <span className="font-semibold">Accuracy</span>
      <span className="rounded bg-zinc-100 py-1 text-center font-bold text-zinc-900">
        {review.accuracy.white.toFixed(1)}
      </span>
      <span className="rounded bg-zinc-700 py-1 text-center font-bold">{review.accuracy.black.toFixed(1)}</span>

      {/* Estimated rating for how each side played this game (see analysis/rating.ts). */}
      <span className="font-semibold" title="Estimated from average centipawn loss in this game">
        Game Rating
      </span>
      <span className="text-center font-bold tabular-nums">{review.gameRating.white ?? '—'}</span>
      <span className="text-center font-bold tabular-nums">{review.gameRating.black ?? '—'}</span>
      <span className="col-span-3 -mt-1 mb-1 text-xs text-muted">
        How strong the moves were, as a rating. One game is a small sample, so it varies a lot.
      </span>

      {CLASSIFICATIONS.map((c) => (
        <div key={c} className="contents">
          <span className="flex items-center gap-2">
            <ClassificationBadge value={c} />
            <span style={{ color: CLASSIFICATION_INFO[c].color }}>{CLASSIFICATION_INFO[c].label}</span>
          </span>
          <span className="text-center tabular-nums">{review.counts.white[c]}</span>
          <span className="text-center tabular-nums">{review.counts.black[c]}</span>
        </div>
      ))}

      <span className="mt-1 font-semibold text-blunder" title="Moves where a winning position slipped away">
        Missed wins
      </span>
      <span className="mt-1 text-center tabular-nums">{missed(review, 'white')}</span>
      <span className="mt-1 text-center tabular-nums">{missed(review, 'black')}</span>
    </div>
  )
}
