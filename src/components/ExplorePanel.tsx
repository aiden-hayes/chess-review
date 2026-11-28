import type { MoveAnalysis } from '../analysis/types'
import { formatScore } from '../analysis/winProbability'
import type { PositionEval } from '../engine/types'
import type { Color } from '../types'
import { ClassificationBadge } from './ClassificationBadge'
import { CLASSIFICATION_INFO } from './classificationInfo'

export interface ExploreLineMove {
  ply: number
  color: Color
  san: string
}

interface Props {
  /** Label of the game position you branched from, e.g. "9... Nf5" or "Start". */
  branchLabel: string
  line: ExploreLineMove[]
  /** Analysis of your latest explored move, once both evals are in. */
  lastMove: MoveAnalysis | null
  /** Engine eval of the position on the board (null while thinking). */
  current: PositionEval | null
  bestNowSan: string[]
  onExit: () => void
}

/** Shown instead of the normal move feedback while you're trying your own moves. */
export function ExplorePanel({ branchLabel, line, lastMove, current, bestNowSan, onExit }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-accent">Exploring from {branchLabel}</span>
        <button onClick={onExit} className="rounded-md bg-surface-2 px-2.5 py-1 text-xs hover:bg-border">
          Back to game
        </button>
      </div>

      {/* Your variation so far */}
      <p className="flex flex-wrap gap-x-1.5 font-mono text-sm">
        {line.map((m, i) => (
          <span key={m.ply} className={i === line.length - 1 ? 'text-white' : 'text-zinc-400'}>
            {(m.color === 'white' || i === 0) && (
              <span className="text-muted">
                {Math.ceil(m.ply / 2)}
                {m.color === 'white' ? '.' : '...'}
              </span>
            )}
            {m.san}
          </span>
        ))}
      </p>

      {lastMove ? (
        <div className="flex items-center gap-2 text-sm">
          <ClassificationBadge value={lastMove.classification} size="md" />
          <span>
            {lastMove.san}{' '}
            <span style={{ color: CLASSIFICATION_INFO[lastMove.classification].color }}>
              {CLASSIFICATION_INFO[lastMove.classification].label}
            </span>
            {!lastMove.playedEngineMove && lastMove.bestMoveSan && lastMove.classification !== 'best' && (
              <span className="text-muted"> · best was {lastMove.bestMoveSan}</span>
            )}
          </span>
          {current && <span className="ml-auto font-mono text-muted">{formatScore(current.score)}</span>}
        </div>
      ) : (
        <p className="text-sm text-muted">Thinking…</p>
      )}

      {current && bestNowSan.length > 0 && (
        <p className="text-sm">
          <span className="text-muted">Best now: </span>
          <span className="font-semibold text-best">{bestNowSan[0]}</span>
          {bestNowSan.length > 1 && (
            <span className="ml-2 font-mono text-xs text-muted">then {bestNowSan.slice(1).join(' ')}</span>
          )}
        </p>
      )}
      <p className="text-xs text-muted">▶ (or →) or any move in the list returns to the game. ◀ takes back your last move.</p>
    </div>
  )
}
