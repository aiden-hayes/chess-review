import type { PositionEval } from '../engine/types'
import type { Color } from '../types'

export const CLASSIFICATIONS = [
  'brilliant',
  'tricky',
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'blunder',
] as const
export type Classification = (typeof CLASSIFICATIONS)[number]

/** Everything we know about one move after analysis. */
export interface MoveAnalysis {
  ply: number
  color: Color
  san: string
  uci: string
  /** Mover's win% (0–100) before and after the move. */
  winPctBefore: number
  winPctAfter: number
  /** How much win% the move gave away (never negative). */
  winDrop: number
  /** Centipawns the move gave away (evals capped at ±1000, mate = ±1000). Used for the game rating. */
  cpLoss: number
  /** Per-move accuracy, 0–100. */
  accuracy: number
  classification: Classification
  /** True if the played move is exactly the engine's top choice. */
  playedEngineMove: boolean
  /** Engine's best move in the position BEFORE this move (UCI and SAN). */
  bestMoveUci: string | null
  bestMoveSan: string | null
  /** Engine's top line from the position before this move, in SAN. */
  bestLineSan: string[]
  /** You were winning before this move and not after it (see MISSED_WIN in config.ts). */
  missedWin: boolean
  /** If you had a forced mate before this move and it's gone now: how many moves it was. */
  missedMateIn: number | null
  /** How winning you were before the move, for the "you were +4.2" message. */
  scoreBefore: PositionEval['score']
}

/**
 * The full review of one game. This is the object later features consume:
 * the Claude "explain my mistakes" feature can pick the worst moves from
 * `moves`, and cross-game stats can aggregate `accuracy`/`counts`.
 */
export interface GameReview {
  depth: number
  /** One per position (index = ply). evals[0] is the starting position. */
  evals: PositionEval[]
  /** One per move (moves[0] is ply 1). */
  moves: MoveAnalysis[]
  accuracy: Record<Color, number>
  counts: Record<Color, Record<Classification, number>>
  /** Average centipawn loss per move. */
  acpl: Record<Color, number>
  /** Estimated rating for how each side played this game (null if too few moves). */
  gameRating: Record<Color, number | null>
}
