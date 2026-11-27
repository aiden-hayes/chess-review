// Turns a PGN string into the flat structure the review screen works with.
//
// Terminology:
//   - A "ply" is one half-move (White's or Black's). A 40-move game has ~80 plies.
//   - positions[0] is the starting position; positions[i] is the position AFTER
//     moves[i - 1]. So positions.length === moves.length + 1.
// Every other part of the app (engine analysis, classification, the graph)
// indexes by ply using this same convention.

import { Chess } from 'chess.js'
import type { Color } from '../types'

export interface PlyMove {
  /** 1-based ply number: 1 = White's first move. */
  ply: number
  /** Move number as written in PGN ("1." for both 1.e4 and 1...e5). */
  moveNumber: number
  color: Color
  san: string
  /** Long algebraic / UCI notation, e.g. "e2e4", "e7e8q". Matches Stockfish's format. */
  uci: string
  from: string
  to: string
  /** True if this move captured something (used by the "Brilliant" heuristic). */
  isCapture: boolean
  fenBefore: string
  fenAfter: string
}

export interface ParsedGame {
  moves: PlyMove[]
  /** FEN of every position, from the start (index 0) to the final position. */
  positions: string[]
}

export function parseGame(pgn: string): ParsedGame {
  const chess = new Chess()
  // loadPgn understands [SetUp]/[FEN] headers and skips {[%clk ...]} comments.
  chess.loadPgn(pgn)

  const history = chess.history({ verbose: true })
  const moves: PlyMove[] = history.map((m, i) => ({
    ply: i + 1,
    moveNumber: Math.floor(i / 2) + 1,
    color: m.color === 'w' ? 'white' : 'black',
    san: m.san,
    uci: m.lan,
    from: m.from,
    to: m.to,
    isCapture: m.captured !== undefined,
    fenBefore: m.before,
    fenAfter: m.after,
  }))

  // If the game began from a custom FEN, Black might move first; the first
  // move's `before` handles that correctly. Fall back to the start position
  // for a game with zero moves.
  const start = history[0]?.before ?? chess.fen()
  return { moves, positions: [start, ...moves.map((m) => m.fenAfter)] }
}
