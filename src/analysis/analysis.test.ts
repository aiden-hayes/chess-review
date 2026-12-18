import { describe, expect, it } from 'vitest'
import { parseInfoLine } from '../engine/engine'
import { classifyMove, moveAccuracy } from './classify'
import { materialOffered } from './sacrifice'
import { analyzeMove, keyMoments, markTricky, uciLineToSan } from './review'
import { cpFor, estimateRating } from './rating'
import { materialBalance } from '../chess/material'
import { formatScore, whiteWinPct, winPctFor } from './winProbability'

describe('win probability', () => {
  it('is 50% at equality and symmetric', () => {
    expect(whiteWinPct({ type: 'cp', value: 0 })).toBeCloseTo(50)
    const up = whiteWinPct({ type: 'cp', value: 200 })
    const down = whiteWinPct({ type: 'cp', value: -200 })
    expect(up + down).toBeCloseTo(100)
  })

  it('compresses large advantages (the reason we use win% at all)', () => {
    const drop = (from: number, to: number) =>
      whiteWinPct({ type: 'cp', value: from }) - whiteWinPct({ type: 'cp', value: to })
    // Losing 3 pawns from equal matters far more than losing 3 pawns from +12.
    expect(drop(0, -300)).toBeGreaterThan(20)
    expect(drop(1200, 900)).toBeLessThan(2)
  })

  it('maps mate scores to 0/100', () => {
    expect(whiteWinPct({ type: 'mate', movesToMate: 3, winner: 'white' })).toBe(100)
    expect(winPctFor('white', { type: 'mate', movesToMate: 1, winner: 'black' })).toBe(0)
    expect(winPctFor('black', { type: 'mate', movesToMate: 1, winner: 'black' })).toBe(100)
  })

  it('formats scores', () => {
    expect(formatScore({ type: 'cp', value: 134 })).toBe('+1.3')
    expect(formatScore({ type: 'cp', value: -40 })).toBe('-0.4')
    expect(formatScore({ type: 'mate', movesToMate: 2, winner: 'black' })).toBe('-M2')
    expect(formatScore({ type: 'mate', movesToMate: 0, winner: 'white' })).toBe('1-0')
  })
})

describe('UCI info parsing', () => {
  it('flips scores to White’s point of view when Black is to move', () => {
    const line = 'info depth 16 seldepth 20 multipv 1 score cp 45 nodes 1 nps 1 time 1 pv e7e5 g1f3'
    expect(parseInfoLine(line, 'white')!.score).toEqual({ type: 'cp', value: 45 })
    expect(parseInfoLine(line, 'black')!.score).toEqual({ type: 'cp', value: -45 })
    expect(parseInfoLine(line, 'black')!.pv).toEqual(['e7e5', 'g1f3'])
  })

  it('handles mate scores from both sides', () => {
    expect(parseInfoLine('info depth 5 score mate 2 pv a1a8', 'black')!.score).toEqual({
      type: 'mate', movesToMate: 2, winner: 'black',
    })
    expect(parseInfoLine('info depth 5 score mate -3 pv a1a8', 'black')!.score).toEqual({
      type: 'mate', movesToMate: 3, winner: 'white',
    })
    // "mate 0": the side to move is already checkmated.
    expect(parseInfoLine('info depth 0 score mate 0', 'white')!.score).toEqual({
      type: 'mate', movesToMate: 0, winner: 'black',
    })
  })

  it('ignores bound-only and secondary-line updates', () => {
    expect(parseInfoLine('info depth 10 score cp 20 lowerbound pv e2e4', 'white')).toBeNull()
    expect(parseInfoLine('info depth 10 multipv 2 score cp 20 pv e2e4', 'white')).toBeNull()
    expect(parseInfoLine('info string NNUE enabled', 'white')).toBeNull()
  })
})

describe('classification', () => {
  const base = { playedEngineMove: false, isSacrifice: false, winPctBefore: 50, winPctAfter: 50 }
  it('uses the win% drop thresholds', () => {
    expect(classifyMove({ ...base, winDrop: 0.5 })).toBe('best')
    expect(classifyMove({ ...base, winDrop: 1.5 })).toBe('excellent')
    expect(classifyMove({ ...base, winDrop: 4 })).toBe('good')
    expect(classifyMove({ ...base, winDrop: 8 })).toBe('inaccuracy')
    expect(classifyMove({ ...base, winDrop: 15 })).toBe('mistake')
    expect(classifyMove({ ...base, winDrop: 35 })).toBe('blunder')
  })

  it('the engine’s own move is always at least Best', () => {
    expect(classifyMove({ ...base, winDrop: 3, playedEngineMove: true })).toBe('best')
  })

  it('a sound sacrifice from a non-winning position is Brilliant', () => {
    const sac = { ...base, winDrop: 0, playedEngineMove: true, isSacrifice: true }
    expect(classifyMove({ ...sac, winPctBefore: 55, winPctAfter: 60 })).toBe('brilliant')
    expect(classifyMove({ ...sac, winPctBefore: 95, winPctAfter: 96 })).toBe('best') // already winning
    expect(classifyMove({ ...sac, winPctBefore: 40, winPctAfter: 40 })).toBe('best') // still worse after
  })

  it('accuracy is 100 for a perfect move and falls off with the drop', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 0)
    expect(moveAccuracy(10)).toBeGreaterThan(60)
    expect(moveAccuracy(10)).toBeLessThan(68)
    expect(moveAccuracy(100)).toBe(0)
  })
})

describe('sacrifice detection', () => {
  it('Bxh7+ (bishop for a pawn, takeable by the king) offers 2 points', () => {
    // Classic Greek gift setup: White bishop on d3, Black king on g8, h7 pawn undefended except by the king.
    const before = 'rnbq1rk1/pppp1ppp/4pn2/8/1b1P4/2NBP3/PPP2PPP/R1BQK1NR w KQ - 0 1'
    const after = 'rnbq1rk1/pppp1ppB/4pn2/8/1b1P4/2N1P3/PPP2PPP/R1BQK1NR b KQ - 0 1'
    // Bishop on h7 is attacked by the king AND the f6 knight, defended by nothing.
    expect(materialOffered(before, after, 'd3h7')).toBe(2)
  })

  it('a normal recapture is not a sacrifice', () => {
    // 1.e4 d5 2.exd5: pawn takes pawn; the d5 pawn is attacked by the queen but that's a trade.
    const before = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
    const after = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2'
    expect(materialOffered(before, after, 'e4d5')).toBeLessThan(2)
  })
})

describe('uciLineToSan', () => {
  it('converts an engine line to readable moves', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    expect(uciLineToSan(start, ['e2e4', 'e7e5', 'g1f3'])).toEqual(['e4', 'e5', 'Nf3'])
  })
})

describe('game rating', () => {
  it('maps lower average centipawn loss to a higher rating', () => {
    expect(estimateRating(20, 30)).toBe(2400)
    expect(estimateRating(40, 30)!).toBeGreaterThan(estimateRating(60, 30)!)
    expect(estimateRating(500, 30)).toBe(100) // clamped at the floor
  })

  it('gives no rating for very short games', () => {
    expect(estimateRating(30, 5)).toBeNull()
  })

  it('caps evals and treats mate as ±1000 from the mover’s view', () => {
    expect(cpFor('white', { type: 'cp', value: 5000 })).toBe(1000)
    expect(cpFor('black', { type: 'cp', value: 250 })).toBe(-250)
    expect(cpFor('black', { type: 'mate', movesToMate: 2, winner: 'black' })).toBe(1000)
  })

  it('analyzeMove grades a hanging-queen move as a blunder with its cp loss', () => {
    const before = { score: { type: 'cp' as const, value: 30 }, bestMove: 'g1f3', pv: ['g1f3'], depth: 10 }
    const after = { score: { type: 'cp' as const, value: -870 }, bestMove: null, pv: [], depth: 10 }
    const m = analyzeMove(
      {
        ply: 1, color: 'white', san: 'Qh5', uci: 'd1h5',
        fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        fenAfter: 'rnbqkbnr/pppppppp/8/7Q/8/8/PPPPPPPP/RNB1KBNR b KQkq - 0 1',
      },
      before,
      after,
    )
    expect(m.classification).toBe('blunder')
    expect(m.cpLoss).toBe(900)
    expect(m.bestMoveSan).toBe('Nf3')
  })
})

describe('material balance', () => {
  it('is empty at the start', () => {
    const m = materialBalance('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
    expect(m.white).toEqual({ captured: [], advantage: 0 })
    expect(m.black).toEqual({ captured: [], advantage: 0 })
  })

  it('lists captured pieces and the lead', () => {
    // White has taken a knight and a pawn; Black has taken a pawn.
    const m = materialBalance('r1bqkbnr/ppp1pppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1')
    expect(m.white).toEqual({ captured: ['p', 'n'], advantage: 3 })
    expect(m.black).toEqual({ captured: ['p'], advantage: 0 })
  })

  it('does not count a promoted pawn as captured', () => {
    // White promoted (two queens, 7 pawns); nothing was captured from White.
    const m = materialBalance('4k3/8/8/8/8/8/PPPPPPPQ/RNBQKBNR w - - 0 1')
    expect(m.black.captured).toEqual([])
    expect(m.white.captured).toEqual(['p', 'p', 'p', 'p', 'p', 'p', 'p', 'p', 'n', 'n', 'b', 'b', 'r', 'r', 'q'])
  })
})

describe('missed wins and key moments', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  const after = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
  const move = { ply: 1, color: 'white' as const, san: 'e4', uci: 'e2e4', fenBefore: start, fenAfter: after }
  const ev = (score: Parameters<typeof whiteWinPct>[0]) => ({ score, bestMove: 'd2d4', pv: ['d2d4'], depth: 10 })

  it('flags going from clearly winning to roughly equal', () => {
    const m = analyzeMove(move, ev({ type: 'cp', value: 500 }), ev({ type: 'cp', value: 50 }))
    expect(m.missedWin).toBe(true)
    expect(m.missedMateIn).toBeNull()
  })

  it('does not flag staying winning', () => {
    expect(analyzeMove(move, ev({ type: 'cp', value: 900 }), ev({ type: 'cp', value: 600 })).missedWin).toBe(false)
  })

  it('flags a forced mate that disappears, but not a slower mate', () => {
    const mate3 = ev({ type: 'mate', movesToMate: 3, winner: 'white' })
    const lost = analyzeMove(move, mate3, ev({ type: 'cp', value: 2000 }))
    expect(lost.missedMateIn).toBe(3)
    expect(lost.missedWin).toBe(true)
    const slower = analyzeMove(move, mate3, ev({ type: 'mate', movesToMate: 5, winner: 'white' }))
    expect(slower.missedWin).toBe(false)
  })

  it('key moments are the biggest swings, in game order', () => {
    const mk = (ply: number, winDrop: number, classification: 'blunder' | 'mistake' | 'good') =>
      ({ ply, winDrop, classification, missedWin: false }) as Parameters<typeof keyMoments>[0][number]
    const ks = keyMoments([mk(1, 2, 'good'), mk(2, 40, 'blunder'), mk(3, 15, 'mistake')])
    expect(ks.map((m) => m.ply)).toEqual([2, 3])
  })
})

describe('multipv parsing', () => {
  it('returns secondary lines when asked', () => {
    const l = parseInfoLine('info depth 12 multipv 2 score cp -15 pv d2d4 d7d5', 'white', true)!
    expect(l.multipv).toBe(2)
    expect(l.score).toEqual({ type: 'cp', value: -15 })
    expect(l.pv).toEqual(['d2d4', 'd7d5'])
  })
})

describe('tricky moves', () => {
  const base = { ply: 1, color: 'white' as const, uci: 'e2e4', winPctAfter: 55, accuracy: 100, playedEngineMove: true,
    bestMoveUci: null, bestMoveSan: null, bestLineSan: [], missedWin: false, missedMateIn: null, cpLoss: 0,
    scoreBefore: { type: 'cp' as const, value: 0 } }
  const mine = { ...base, san: 'Nd5', winPctBefore: 55, winDrop: 0, classification: 'best' as const }
  const reply = (san: string, winDrop: number) =>
    ({ ...base, ply: 2, color: 'black' as const, san, winPctBefore: 45, winDrop, classification: 'mistake' as const })

  it('marks a good move whose bait the opponent captured badly', () => {
    expect(markTricky([mine, reply('Nxd5', 15)])[0].classification).toBe('tricky')
  })
  it('needs the reply to be a capture that actually cost them', () => {
    expect(markTricky([mine, reply('Nf6', 15)])[0].classification).toBe('best')
    expect(markTricky([mine, reply('Nxd5', 3)])[0].classification).toBe('best')
  })
  it('skips moves when already completely winning', () => {
    expect(markTricky([{ ...mine, winPctBefore: 95 }, reply('Nxd5', 15)])[0].classification).toBe('best')
  })
})
