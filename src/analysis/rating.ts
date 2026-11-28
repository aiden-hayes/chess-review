// "Game rating": an estimate of the Elo a player performed at in one game,
// judged only by the quality of their moves (not the result, not their real rating).
//
// chess.com doesn't publish how its version works, so this is our own model:
//
//   1. Measure play quality with ACPL (average centipawn loss): on average,
//      how many hundredths of a pawn each move gave away compared to the
//      engine's best. Strong players lose little per move; beginners lose a lot.
//   2. Map ACPL to a rating with an exponential curve:
//
//          rating = A · e^(−B · ACPL)
//
//      Lower ACPL → exponentially higher rating. With the defaults in
//      config.ts: ACPL 20 ≈ 2400, 40 ≈ 1500, 60 ≈ 925, 100 ≈ 375.
//      (config.ts explains how the constants were calibrated.)
//
// Why ACPL and not accuracy? Rating studies are almost all done in ACPL, so
// the curve is better grounded. Evals are capped at ±1000cp (and mates count
// as ±1000) so one huge swing in a lost position can't dominate.
//
// A single game is a small sample. In testing, one game's ACPL barely
// predicted a player's real rating (players are inconsistent game to game),
// so treat the number as "you played like a ~X in this game", not a
// measurement. Games with very few moves get no rating.

import type { Score } from '../engine/types'
import type { Color } from '../types'
import { GAME_RATING } from './config'
import type { MoveAnalysis } from './types'

/** Centipawns from `color`'s point of view, capped, with mate as ±cap. */
export function cpFor(color: Color, score: Score): number {
  const cap = GAME_RATING.cpCap
  const white = score.type === 'mate' ? (score.winner === 'white' ? cap : -cap) : Math.max(-cap, Math.min(cap, score.value))
  return color === 'white' ? white : -white
}

export function countMoves(moves: MoveAnalysis[], color: Color): number {
  return moves.filter((m) => m.color === color).length
}

export function averageCpLoss(moves: MoveAnalysis[], color: Color): number {
  const mine = moves.filter((m) => m.color === color)
  if (mine.length === 0) return 0
  return mine.reduce((sum, m) => sum + m.cpLoss, 0) / mine.length
}

/** ACPL → estimated rating, rounded to the nearest `roundTo`. Null if the game was too short to judge. */
export function estimateRating(acpl: number, movesPlayed: number): number | null {
  if (movesPlayed < GAME_RATING.minMoves) return null
  const { a, b, min, max, roundTo } = GAME_RATING
  const raw = a * Math.exp(-b * acpl)
  return Math.round(Math.max(min, Math.min(max, raw)) / roundTo) * roundTo
}
