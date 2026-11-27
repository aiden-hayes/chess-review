import { ACCURACY_FORMULA, BEST_MOVE_TOLERANCE, BRILLIANT, CLASSIFICATION_THRESHOLDS } from './config'
import type { Classification } from './types'

/**
 * Label a move from how much win% the mover gave away.
 *
 * Working in win% instead of centipawns is what keeps this fair:
 *   - Equal position, you drop 300cp (50% → ~25%): drop ≈ 25 → Blunder.
 *   - You're +12 and drop 300cp to +9 (~97.5% → ~96%): drop ≈ 1.5 → Excellent.
 * Same centipawn loss, very different real impact.
 */
export function classifyMove(params: {
  winDrop: number
  playedEngineMove: boolean
  /** Whether the move qualifies as a sacrifice (see brilliant.ts). */
  isSacrifice: boolean
  winPctBefore: number
  winPctAfter: number
}): Classification {
  const { winDrop, playedEngineMove, isSacrifice, winPctBefore, winPctAfter } = params
  const t = CLASSIFICATION_THRESHOLDS

  const isBest = playedEngineMove || winDrop <= BEST_MOVE_TOLERANCE
  if (isBest) {
    const brilliant =
      isSacrifice && winPctAfter >= BRILLIANT.minWinPctAfter && winPctBefore < BRILLIANT.maxWinPctBefore
    return brilliant ? 'brilliant' : 'best'
  }
  if (winDrop <= t.excellent) return 'excellent'
  if (winDrop <= t.good) return 'good'
  if (winDrop <= t.inaccuracy) return 'inaccuracy'
  if (winDrop <= t.mistake) return 'mistake'
  return 'blunder'
}

/**
 * Per-move accuracy (0–100) from the win% drop, using Lichess's curve.
 * It's exponential, so small slips cost little and big blunders cost a lot.
 */
export function moveAccuracy(winDrop: number): number {
  const { a, b, c } = ACCURACY_FORMULA
  const acc = a * Math.exp(-b * winDrop) - c
  return Math.max(0, Math.min(100, acc))
}
