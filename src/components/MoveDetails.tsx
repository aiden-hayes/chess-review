import type { MoveAnalysis } from '../analysis/types'
import { formatScore } from '../analysis/winProbability'
import type { PositionEval } from '../engine/types'
import { ClassificationBadge } from './ClassificationBadge'
import { CLASSIFICATION_INFO } from './classificationInfo'

/**
 * Explains the move that was just played: its label, the eval, and (for
 * anything less than Best) what the engine wanted instead.
 */
export function MoveDetails({
  move,
  evalAfter,
  timeSpent,
}: {
  move: MoveAnalysis | null
  evalAfter: PositionEval | null
  /** Time the player took for this move, already formatted ("12s"), if known and enabled. */
  timeSpent?: string
}) {
  if (!move) return <p className="text-sm text-muted">Starting position. Use ← → to step through the game.</p>

  const info = CLASSIFICATION_INFO[move.classification]
  const isBestish = move.classification === 'best' || move.classification === 'brilliant' || move.classification === 'tricky'
  const moveLabel = `${Math.ceil(move.ply / 2)}${move.color === 'white' ? '.' : '...'} ${move.san}`

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <ClassificationBadge value={move.classification} size="md" />
        <span className="font-semibold">
          {moveLabel} <span style={{ color: info.color }}>is {verdict(info.label)}</span>
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2 font-mono text-sm text-muted">
          {timeSpent && <span title="Time spent on this move">⏱ {timeSpent}</span>}
          {evalAfter && <span>{formatScore(evalAfter.score)}</span>}
        </span>
      </div>
      {move.missedWin && (
        <p className="rounded-md border border-blunder/40 bg-blunder/10 px-2.5 py-1.5 text-sm">
          <span className="font-semibold text-blunder">
            {move.missedMateIn ? `Missed mate in ${move.missedMateIn}!` : 'Missed win!'}
          </span>{' '}
          <span className="text-zinc-300">
            {move.missedMateIn
              ? `${move.bestMoveSan ?? 'The best move'} started a forced checkmate.`
              : `You were winning (${formatScore(move.scoreBefore)} for ${move.color === 'white' ? 'White' : 'Black'}) and this let it slip.`}
          </span>
        </p>
      )}
      {move.classification === 'tricky' && (
        <p className="text-sm text-muted">
          A good move that set a trap: taking the bait in reply loses, and the opponent took it.
        </p>
      )}
      {!isBestish && move.bestMoveSan && (
        <div className="text-sm">
          <p>
            <span className="text-muted">Best was </span>
            <span className="font-semibold text-best">{move.bestMoveSan}</span>
            <span className="text-muted"> · you lost {move.winDrop.toFixed(1)}% win chance</span>
          </p>
          <p className="mt-1 font-mono text-xs text-muted">Top line: {move.bestLineSan.join(' ')}</p>
        </div>
      )}
    </div>
  )
}

/** "Best"/"Good" read as adjectives; the three error types are nouns ("a mistake"). */
function verdict(label: string): string {
  const lower = label.toLowerCase()
  if (lower === 'inaccuracy') return 'an inaccuracy'
  if (lower === 'mistake' || lower === 'blunder') return `a ${lower}`
  return lower
}
