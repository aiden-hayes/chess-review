import { CLASSIFICATIONS, type GameReview } from '../analysis/types'
import type { GameSummary } from '../types'
import { ClassificationBadge } from './ClassificationBadge'
import { CLASSIFICATION_INFO } from './classificationInfo'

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
    </div>
  )
}
