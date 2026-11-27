// Runs Stockfish over every position of a game.
//
// We evaluate each POSITION once (not each move). A move's quality is then
// worked out by comparing the evaluation of the position before it with the
// position after it. That's n+1 engine calls for n moves, and the "before"
// evaluation also gives us the best move to suggest.

import type { Engine } from '../engine/engine'
import type { PositionEval } from '../engine/types'

export interface RawAnalysis {
  depth: number
  /** One evaluation per position; index matches ParsedGame.positions. */
  evals: PositionEval[]
}

export async function analyzePositions(
  engine: Engine,
  positions: string[],
  depth: number,
  onProgress?: (done: number, total: number) => void,
): Promise<RawAnalysis> {
  await engine.newGame()
  const evals: PositionEval[] = []
  onProgress?.(0, positions.length)
  for (const fen of positions) {
    // Checkmate/stalemate positions need no special case: Stockfish answers
    // "score mate 0" / "score cp 0" with "bestmove (none)", which the engine
    // wrapper already turns into a score with bestMove = null.
    evals.push(await engine.evaluate(fen, depth))
    onProgress?.(evals.length, positions.length)
  }
  return { depth, evals }
}
