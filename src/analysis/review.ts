// Turns raw engine evaluations into a full game review.
//
// This is a pure function (no engine, no I/O), so it runs instantly. We cache
// only the raw evaluations and rebuild the review on load, which means you can
// tweak the thresholds in config.ts and see the effect on every cached game
// without re-running Stockfish.

import { Chess } from 'chess.js'
import type { ParsedGame, PlyMove } from '../chess/parseGame'
import type { PositionEval } from '../engine/types'
import type { Color } from '../types'
import type { RawAnalysis } from './analyzeGame'
import { classifyMove, moveAccuracy } from './classify'
import { ACCURACY_WEIGHTING, KEY_MOMENTS_MAX, MISSED_WIN, TRICKY } from './config'
import { averageCpLoss, countMoves, cpFor, estimateRating } from './rating'
import { isSacrifice } from './sacrifice'
import { CLASSIFICATIONS, type Classification, type GameReview, type MoveAnalysis } from './types'
import { whiteWinPct, winPctFor } from './winProbability'

/** Max number of moves to show in the "best line". */
const BEST_LINE_LENGTH = 6

export function buildReview(game: ParsedGame, raw: RawAnalysis): GameReview {
  const moves = markTricky(game.moves.map((move, i) => analyzeMove(move, raw.evals[i], raw.evals[i + 1])))

  const acpl = { white: averageCpLoss(moves, 'white'), black: averageCpLoss(moves, 'black') }
  return {
    depth: raw.depth,
    evals: raw.evals,
    moves,
    accuracy: {
      white: gameAccuracy({ evals: raw.evals, moves }, 'white'),
      black: gameAccuracy({ evals: raw.evals, moves }, 'black'),
    },
    counts: { white: countClassifications(moves, 'white'), black: countClassifications(moves, 'black') },
    acpl,
    gameRating: {
      white: estimateRating(acpl.white, countMoves(moves, 'white')),
      black: estimateRating(acpl.black, countMoves(moves, 'black')),
    },
  }
}

/** The bits of a move that analysis needs (a PlyMove has them, so does an explored move). */
export type MoveInput = Pick<PlyMove, 'ply' | 'color' | 'san' | 'uci' | 'fenBefore' | 'fenAfter'>

/**
 * Analyze one move from the evaluations of the positions before and after it.
 * Used for every game move, and for moves you try yourself in explore mode.
 */
export function analyzeMove(move: MoveInput, before: PositionEval, after: PositionEval): MoveAnalysis {
  // Everything from the mover's point of view: they want their win% to stay high.
  const winPctBefore = winPctFor(move.color, before.score)
  const winPctAfter = winPctFor(move.color, after.score)
  const winDrop = Math.max(0, winPctBefore - winPctAfter)

  const playedEngineMove = before.bestMove === move.uci
  const classification = classifyMove({
    winDrop,
    playedEngineMove,
    isSacrifice: isSacrifice(move.fenBefore, move.fenAfter, move.uci),
    winPctBefore,
    winPctAfter,
  })

  const bestLineSan = uciLineToSan(move.fenBefore, before.pv.slice(0, BEST_LINE_LENGTH))

  // Did a forced mate disappear? (Still mating, just slower, doesn't count.)
  const hadMate = before.score.type === 'mate' && before.score.winner === move.color && before.score.movesToMate > 0
  const stillMate = after.score.type === 'mate' && after.score.winner === move.color
  const missedMateIn = hadMate && !stillMate && before.score.type === 'mate' ? before.score.movesToMate : null
  const missedWin =
    missedMateIn !== null ||
    (winPctBefore >= MISSED_WIN.wasWinningAtLeast && winPctAfter <= MISSED_WIN.nowAtMost)

  return {
    ply: move.ply,
    color: move.color,
    san: move.san,
    uci: move.uci,
    winPctBefore,
    winPctAfter,
    winDrop,
    cpLoss: Math.max(0, cpFor(move.color, before.score) - cpFor(move.color, after.score)),
    accuracy: moveAccuracy(winDrop),
    classification,
    playedEngineMove,
    bestMoveUci: before.bestMove,
    bestMoveSan: bestLineSan[0] ?? null,
    bestLineSan,
    missedWin,
    missedMateIn,
    scoreBefore: before.score,
  }
}

/**
 * Relabel good moves that set a trap the opponent fell into as 'tricky'
 * (rule and numbers: TRICKY in config.ts). It needs the opponent's reply,
 * so it runs over the whole game after each move is analyzed on its own.
 */
export function markTricky(moves: MoveAnalysis[]): MoveAnalysis[] {
  return moves.map((m, i) => {
    const reply = moves[i + 1]
    if (!reply) return m
    const goodMove = m.classification === 'best' || m.classification === 'excellent'
    const tookBait = reply.san.includes('x') && reply.winDrop >= TRICKY.minReplyDrop
    return goodMove && tookBait && m.winPctBefore < TRICKY.maxWinPctBefore ? { ...m, classification: 'tricky' } : m
  })
}

/**
 * The moments that decided the game: blunders, mistakes, missed wins and
 * brilliant moves, biggest swings first, capped at KEY_MOMENTS_MAX and then
 * put back in game order.
 */
export function keyMoments(moves: MoveAnalysis[]): MoveAnalysis[] {
  const interesting = moves.filter(
    (m) =>
      m.missedWin ||
      m.classification === 'blunder' ||
      m.classification === 'mistake' ||
      m.classification === 'brilliant' ||
      m.classification === 'tricky',
  )
  // Brilliant and tricky moves don't lose anything, so rank them by how big the moment felt instead.
  const weight = (m: MoveAnalysis) =>
    m.classification === 'brilliant' ? 25 : m.classification === 'tricky' ? 15 : m.winDrop + (m.missedWin ? 10 : 0)
  return [...interesting]
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, KEY_MOMENTS_MAX)
    .sort((a, b) => a.ply - b.ply)
}

/** Convert an engine line like ["g1f3", "b8c6"] into SAN like ["Nf3", "Nc6"]. */
export function uciLineToSan(fen: string, uciMoves: string[]): string[] {
  const chess = new Chess(fen)
  const san: string[] = []
  for (const uci of uciMoves) {
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      san.push(m.san)
    } catch {
      break // shouldn't happen, but never let a bad engine line crash the review
    }
  }
  return san
}

/**
 * Game accuracy, Lichess-style. A plain average of per-move accuracies is too
 * generous: once a game is decided, every move is "100%" and those dilute the
 * moves that mattered. So we blend two averages:
 *
 *  1. A volatility-weighted mean. Each move is weighted by how much White's
 *     win% was swinging around it (standard deviation over a sliding window).
 *     Calm, decided stretches get little weight; sharp moments get a lot.
 *  2. A harmonic mean, which is dominated by the lowest values, so a couple
 *     of blunders pull it down a lot.
 *
 * The final score is the average of the two.
 */
function gameAccuracy(review: { evals: RawAnalysis['evals']; moves: MoveAnalysis[] }, color: Color): number {
  const { weights } = ACCURACY_WEIGHTING
  const whitePcts = review.evals.map((e) => whiteWinPct(e.score))
  const n = review.moves.length
  const windowSize = Math.max(weights.minWindow, Math.min(weights.maxWindow, Math.floor(n / 10)))

  // One window per move. Early moves don't have enough history, so they
  // reuse the first full window (that's what Lichess does too).
  const moveWeights = review.moves.map((_, i) => {
    const start = Math.max(0, i + 2 - windowSize)
    const window = whitePcts.slice(start, start + windowSize)
    return Math.max(weights.min, Math.min(weights.max, stdDev(window)))
  })

  const mine = review.moves.map((m, i) => ({ m, w: moveWeights[i] })).filter(({ m }) => m.color === color)
  if (mine.length === 0) return 0

  const weighted = mine.reduce((s, { m, w }) => s + m.accuracy * w, 0) / mine.reduce((s, { w }) => s + w, 0)
  // Floor each value so a single 0% move doesn't make the harmonic mean 0.
  const harmonic = mine.length / mine.reduce((s, { m }) => s + 1 / Math.max(m.accuracy, ACCURACY_WEIGHTING.harmonicFloor), 0)
  return (weighted + harmonic) / 2
}

function stdDev(xs: number[]): number {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length
  return Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length)
}

function countClassifications(moves: MoveAnalysis[], color: Color): Record<Classification, number> {
  const counts = Object.fromEntries(CLASSIFICATIONS.map((c) => [c, 0])) as Record<Classification, number>
  for (const m of moves) if (m.color === color) counts[m.classification]++
  return counts
}
