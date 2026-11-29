import type { Color } from '../types'

/** Piece letters in the order chess.com lists captured pieces: pawns first, queen last. */
export const CAPTURE_ORDER = ['p', 'n', 'b', 'r', 'q'] as const
export type CapturablePiece = (typeof CAPTURE_ORDER)[number]

export const PIECE_VALUES: Record<CapturablePiece, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }

const START_COUNT: Record<CapturablePiece, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 }

export interface MaterialSide {
  /** Opponent pieces this side has captured, in display order (e.g. ['p','p','n']). */
  captured: CapturablePiece[]
  /** How many points this side is ahead (0 if level or behind). */
  advantage: number
}

/** Counts each piece type for one color from the board part of a FEN. */
function countPieces(fen: string, color: Color): Record<CapturablePiece, number> {
  const counts: Record<CapturablePiece, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 }
  const board = fen.split(' ')[0]
  for (const ch of board) {
    const lower = ch.toLowerCase() as CapturablePiece
    if (!(lower in counts)) continue
    const isWhite = ch !== lower
    if (isWhite === (color === 'white')) counts[lower]++
  }
  return counts
}

/**
 * Which pieces have been taken from `color`, worked out from what's left on the board.
 * A promotion leaves a pawn "missing" but adds an extra piece, so each piece above
 * its starting count cancels one missing pawn (it was promoted, not captured).
 */
function piecesLost(fen: string, color: Color): CapturablePiece[] {
  const counts = countPieces(fen, color)
  let promoted = 0
  for (const p of CAPTURE_ORDER) if (p !== 'p') promoted += Math.max(0, counts[p] - START_COUNT[p])

  const lost: CapturablePiece[] = []
  for (const p of CAPTURE_ORDER) {
    let missing = Math.max(0, START_COUNT[p] - counts[p])
    if (p === 'p') missing = Math.max(0, missing - promoted)
    for (let i = 0; i < missing; i++) lost.push(p)
  }
  return lost
}

function points(fen: string, color: Color): number {
  const counts = countPieces(fen, color)
  return CAPTURE_ORDER.reduce((sum, p) => sum + counts[p] * PIECE_VALUES[p], 0)
}

/** Captured pieces and material lead for both players, like the strip under chess.com player names. */
export function materialBalance(fen: string): Record<Color, MaterialSide> {
  const diff = points(fen, 'white') - points(fen, 'black')
  return {
    white: { captured: piecesLost(fen, 'black'), advantage: Math.max(0, diff) },
    black: { captured: piecesLost(fen, 'white'), advantage: Math.max(0, -diff) },
  }
}
