// Shared types used across the app.
//
// Keeping these in one place matters for the "later" features: the Claude
// explanation feature and the multi-game stats feature will both consume
// `GameSummary` + `GameAnalysis` without needing to know anything about the
// UI or the engine.

export type Color = 'white' | 'black'

/** How the game ended from one player's point of view. */
export type Outcome = 'win' | 'loss' | 'draw'

export interface PlayerInfo {
  username: string
  rating: number
  /** chess.com's raw result code, e.g. "win", "resigned", "timeout", "agreed". */
  result: string
}

/** One finished game, normalized from the chess.com API shape. */
export interface GameSummary {
  /** chess.com game URL. Unique, so it doubles as our id and cache key. */
  id: string
  pgn: string
  /** "bullet" | "blitz" | "rapid" | "daily" */
  timeClass: string
  /** Human-friendly time control, e.g. "3|2" or "10 min". */
  timeControl: string
  endTime: Date
  rated: boolean
  white: PlayerInfo
  black: PlayerInfo
  /** Which side the searched-for user played. */
  userColor: Color
  userOutcome: Outcome
  /** Opening name parsed from the ECOUrl PGN header, if present. */
  opening: string | null
}
