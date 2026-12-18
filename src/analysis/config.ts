// ─────────────────────────────────────────────────────────────────────────────
//  All tunable numbers for analysis live here.
// ─────────────────────────────────────────────────────────────────────────────

/** Default search depth. Higher = stronger but slower (each +1 roughly 1.5x time). */
export const DEFAULT_DEPTH = 16
export const DEPTH_OPTIONS = [10, 12, 14, 16, 18, 20] as const

/**
 * Win-probability curve. Converts centipawns to an expected score (0–100%) with
 * a logistic function:  win% = 50 + 50 * (2 / (1 + e^(-k * cp)) - 1)
 * k = 0.00368208 is the constant Lichess fitted from real games. With it,
 * +100cp (one pawn up) ≈ 59% and +300cp ≈ 75%.
 */
export const WIN_PROB_K = 0.00368208

/**
 * Centipawn values outside this range are clamped before conversion. Past
 * ±1000 the curve is already ~97.5%/2.5%, so this mostly affects display.
 */
export const CP_CLAMP = 1000

/**
 * Move classification thresholds: the maximum drop in the MOVER's win%
 * (0–100 scale) allowed for each label. A move gets the first label whose
 * threshold its drop doesn't exceed. Anything above `mistake` is a blunder.
 *
 * These match the "expected points" bands chess.com describes for its own
 * Game Review (0.02 / 0.05 / 0.10 / 0.20 expected points = 2 / 5 / 10 / 20 win%).
 *
 * Example: before your move you were at 70%; after it, 55%.
 * Drop = 15 → "Mistake" (more than 10, at most 20).
 */
export const CLASSIFICATION_THRESHOLDS = {
  excellent: 2,
  good: 5,
  inaccuracy: 10,
  mistake: 20,
  // > mistake → blunder
} as const

/**
 * A move is "Best" if it IS the engine's top move, or if it lost at most this
 * much win%. Engines often rate two moves as equal, and evaluations jitter a
 * little between searches, so without this tolerance an equally good move
 * would show up as merely "Excellent".
 */
export const BEST_MOVE_TOLERANCE = 1

/**
 * "Brilliant" heuristic (chess.com doesn't publish its exact rule). A move is
 * Brilliant when ALL of these hold:
 *   - it's classified Best (no meaningful win% loss),
 *   - it's a real sacrifice: the mover gives up at least this much material
 *     in the position right after the move (see analysis/sacrifice.ts),
 *   - afterward the mover is not losing (win% at least `minWinPctAfter`),
 *   - before the move the mover wasn't already completely winning (win% below
 *     `maxWinPctBefore`). Sacrificing when you're up a queen isn't brilliant.
 */
export const BRILLIANT = {
  minSacrificePoints: 2, // e.g. a knight for a pawn (3 - 1) or more
  minWinPctAfter: 50,
  maxWinPctBefore: 90,
} as const

/**
 * Per-move accuracy formula (from Lichess):
 *   accuracy = 103.1668 * e^(-0.04354 * winDrop) - 3.1669   (clamped to 0–100)
 * A 0-point drop is 100%, a 10-point drop ≈ 64%, a 20-point drop ≈ 40%.
 */
export const ACCURACY_FORMULA = { a: 103.1668, b: 0.04354, c: 3.1669 } as const

/**
 * How per-move accuracies combine into a game score (see gameAccuracy in
 * review.ts). Window size scales with game length: about 1/10 of the moves,
 * between minWindow and maxWindow plies.
 */
export const ACCURACY_WEIGHTING = {
  weights: { min: 0.5, max: 12, minWindow: 2, maxWindow: 8 },
  /** Lowest per-move accuracy used in the harmonic mean. */
  harmonicFloor: 10,
} as const

/**
 * Game rating estimate (see rating.ts): rating = a · e^(−b · ACPL),
 * clamped to [min, max] and rounded. Games where a side made fewer than
 * `minMoves` moves get no rating (too little evidence).
 *
 * Calibration: the often-quoted fit 3100·e^(−0.01·ACPL) comes from stronger,
 * mostly slower games and overrated chess.com players at ~700 by ~700 points.
 * These constants keep ACPL 20 ≈ 2400 at the top and were solved so that,
 * over 26 players from real 300–1000 rated chess.com games, the average
 * estimate equals the average actual rating. Resulting curve:
 *   ACPL 20 → 2400, 30 → 1900, 40 → 1500, 50 → 1175, 60 → 925, 80 → 575, 100 → 375
 */
export const GAME_RATING = {
  a: 3848,
  b: 0.0236,
  cpCap: 1000,
  min: 100,
  max: 3200,
  roundTo: 25,
  minMoves: 8,
} as const

/**
 * "Missed win": you were clearly winning before the move and not after it.
 * In win% terms (from the mover's side): 75% is about +3 pawns, 60% about +1.
 * Throwing away a forced mate always counts, whatever the numbers say.
 */
export const MISSED_WIN = {
  wasWinningAtLeast: 75,
  nowAtMost: 60,
} as const

/**
 * "Tricky" (our own rule; chess.com doesn't publish one). A move sets a trap
 * that the opponent fell into. A move is Tricky when ALL of these hold:
 *   - it's a good move itself: Best or Excellent (gave away at most
 *     CLASSIFICATION_THRESHOLDS.excellent win%), and not already Brilliant,
 *   - the opponent's reply was a capture, the natural-looking "take the bait"
 *     move, and that capture cost them at least `minReplyDrop` win%
 *     (10 = a Mistake or worse), so a safe reply existed and they missed it,
 *   - before the move the mover wasn't already completely winning
 *     (win% below `maxWinPctBefore`), where every reply loses anyway.
 */
export const TRICKY = {
  minReplyDrop: 10,
  maxWinPctBefore: 90,
} as const

/** How many "key moments" to list per game (the biggest swings). */
export const KEY_MOMENTS_MAX = 6
