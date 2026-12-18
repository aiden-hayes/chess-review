import type { Color } from '../types'

/**
 * An engine evaluation, ALWAYS from White's point of view (positive = good for White).
 * Stockfish reports scores from the side-to-move's point of view; the engine
 * wrapper flips them so the rest of the app never has to think about that.
 */
export type Score =
  | { type: 'cp'; value: number } // centipawns: 100 ≈ one pawn
  | { type: 'mate'; movesToMate: number; winner: Color } // movesToMate 0 = already checkmated

export interface PositionEval {
  score: Score
  /** Engine's best move in UCI ("e2e4"), or null if the game is over. */
  bestMove: string | null
  /** Principal variation: the engine's expected line, in UCI, starting with bestMove. */
  pv: string[]
  depth: number
  /** With MultiPV: the top lines, best first (lines[0] matches score/pv). */
  lines?: EngineLine[]
}

/** One engine line: its score (White's POV) and moves in UCI. */
export interface EngineLine {
  score: Score
  pv: string[]
}

/**
 * The minimal interface we need from "something that runs Stockfish": send it
 * a UCI command, get output lines back. In the browser this is a Web Worker;
 * in a Node test script it can be the `stockfish` npm package directly.
 */
export interface EngineTransport {
  send(command: string): void
  onLine(listener: (line: string) => void): void
  /** Optional: called if the engine crashes or its script fails to load. */
  onError?(listener: (err: Error) => void): void
  terminate(): void
}
