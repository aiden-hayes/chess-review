import type { Score } from '../engine/types'
import type { Color } from '../types'
import { CP_CLAMP, WIN_PROB_K } from './config'

/**
 * Probability (0–100) that WHITE wins, from an engine score.
 *
 * Why win% instead of raw centipawns? Centipawns aren't linear in how much
 * they matter. Going from +0.0 to +3.0 changes the game a lot; going from
 * +12.0 to +9.0 changes almost nothing, since you're winning either way. The
 * logistic curve squashes large advantages, so a 300cp drop in an already-won
 * position barely registers, but the same drop in an equal position is big.
 *
 * Mate scores: "mate in N" is as good as it gets, so it maps to 100% (or 0%).
 * We don't scale by N, since mate in 2 and mate in 8 are both forced wins.
 */
export function whiteWinPct(score: Score): number {
  if (score.type === 'mate') return score.winner === 'white' ? 100 : 0
  const cp = Math.max(-CP_CLAMP, Math.min(CP_CLAMP, score.value))
  return 50 + 50 * (2 / (1 + Math.exp(-WIN_PROB_K * cp)) - 1)
}

/** Same thing from either side's point of view. */
export function winPctFor(color: Color, score: Score): number {
  const w = whiteWinPct(score)
  return color === 'white' ? w : 100 - w
}

/** Short label for display: "+1.3", "-0.4", "M3", "-M2", "#" (checkmate). */
export function formatScore(score: Score): string {
  if (score.type === 'mate') {
    if (score.movesToMate === 0) return score.winner === 'white' ? '1-0' : '0-1'
    return `${score.winner === 'white' ? '' : '-'}M${score.movesToMate}`
  }
  const pawns = score.value / 100
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`
}
