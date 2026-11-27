// Sacrifice detection for the "Brilliant" heuristic.
//
// A real sacrifice check would need a full search, but a simple static check
// catches the typical cases (Bxh7+, leaving a queen en prise, a hanging rook
// that the opponent can't safely take):
//
//   After the move, look at every one of the mover's pieces that the opponent
//   attacks. If it's undefended, the opponent can win the whole piece. If it's
//   defended but attacked by a cheaper piece, they win the difference
//   (e.g. a pawn attacking a defended knight wins 3 - 1 = 2).
//   The biggest such loss, minus whatever the move itself captured, is the
//   material the mover is "offering".
//
// The engine has already said the move is best, so if the mover is offering
// material and is still fine, that's a sacrifice that works.

import { Chess, type PieceSymbol, type Square } from 'chess.js'
import { BRILLIANT } from './config'

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

export function capturedValue(fenBefore: string, uci: string): number {
  const piece = new Chess(fenBefore).get(uci.slice(2, 4) as Square)
  // En passant captures a pawn on a different square than `to`. It's rare
  // enough to just count it as 1 when the target square is empty and a pawn moved diagonally.
  if (!piece) {
    const mover = new Chess(fenBefore).get(uci.slice(0, 2) as Square)
    return mover?.type === 'p' && uci[0] !== uci[2] ? 1 : 0
  }
  return VALUE[piece.type]
}

/** Material (in pawns) the mover is leaving for the taking after their move. */
export function materialOffered(fenBefore: string, fenAfter: string, uci: string): number {
  const board = new Chess(fenAfter)
  // After the move it's the opponent's turn, so the mover is the other color.
  const mover = board.turn() === 'w' ? 'b' : 'w'
  const opponent = board.turn()

  let worstLoss = 0
  for (const row of board.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== mover || cell.type === 'k') continue
      const attackers = board.attackers(cell.square, opponent)
      if (attackers.length === 0) continue

      const defended = board.attackers(cell.square, mover).length > 0
      const cheapestAttacker = Math.min(
        // A king can only capture an undefended piece.
        ...attackers.map((sq) => (board.get(sq)!.type === 'k' ? (defended ? Infinity : 0) : VALUE[board.get(sq)!.type])),
      )
      const loss = defended ? VALUE[cell.type] - cheapestAttacker : VALUE[cell.type]
      worstLoss = Math.max(worstLoss, loss)
    }
  }
  return worstLoss - capturedValue(fenBefore, uci)
}

export function isSacrifice(fenBefore: string, fenAfter: string, uci: string): boolean {
  return materialOffered(fenBefore, fenAfter, uci) >= BRILLIANT.minSacrificePoints
}
