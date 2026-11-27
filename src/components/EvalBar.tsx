import type { Score } from '../engine/types'
import type { Color } from '../types'
import { formatScore, whiteWinPct } from '../analysis/winProbability'

interface Props {
  score: Score | null
  /** Which side is at the bottom of the board; the bar flips to match. */
  orientation: Color
}

/**
 * Vertical bar showing who's better. The white portion's height is White's
 * win probability, so +1 looks meaningfully different from +0.2, while +8
 * and +15 both look "basically winning". That's the same intuition the
 * classification uses.
 */
export function EvalBar({ score, orientation }: Props) {
  const whitePct = score ? whiteWinPct(score) : 50
  const whiteAtBottom = orientation === 'white'
  const label = score ? formatScore(score).replace(/^[+-]/, '') : ''
  const whiteAhead = whitePct >= 50

  return (
    <div
      className={`relative flex w-6 shrink-0 overflow-hidden rounded bg-zinc-800 ${whiteAtBottom ? 'flex-col-reverse' : 'flex-col'}`}
      title={score ? formatScore(score) : 'Not analyzed'}
    >
      <div className="bg-zinc-100 transition-[height] duration-300 ease-out" style={{ height: `${whitePct}%` }} />
      {score && (
        <span
          className={`absolute left-0 right-0 text-center text-[10px] font-bold ${
            whiteAhead ? 'text-zinc-800' : 'text-zinc-100'
          } ${whiteAhead === whiteAtBottom ? 'bottom-1' : 'top-1'}`}
        >
          {label}
        </span>
      )}
    </div>
  )
}
