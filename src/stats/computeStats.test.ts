import { describe, expect, it } from 'vitest'
import type { GameReview } from '../analysis/types'
import type { GameSummary } from '../types'
import { computeStats } from './computeStats'

const player = { username: 'x', rating: 1000, result: 'win' }
function game(id: string, outcome: GameSummary['userOutcome'], day: number, opening = 'Italian Game'): GameSummary {
  return {
    id, pgn: '', timeClass: 'blitz', timeControl: '3|2', endTime: new Date(2026, 0, day), rated: true,
    white: player, black: player, userColor: 'white', userOutcome: outcome, opening,
  }
}
function review(accuracy: number, blunders: number): GameReview {
  const counts = { brilliant: 0, tricky: 0, best: 10, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: blunders }
  return {
    depth: 16, evals: [], moves: [], acpl: { white: 30, black: 30 },
    accuracy: { white: accuracy, black: 50 }, counts: { white: counts, black: counts },
    gameRating: { white: 1200, black: 1000 },
  }
}

describe('computeStats', () => {
  it('uses all games for results and only analyzed ones for accuracy', () => {
    const s = computeStats([
      { game: game('a', 'win', 1), review: review(80, 1) },
      { game: game('b', 'loss', 2), review: review(60, 3) },
      { game: game('c', 'draw', 3, 'Sicilian Defense'), review: null },
    ])
    expect(s.record).toEqual({ wins: 1, losses: 1, draws: 1 })
    expect(s.analyzed).toBe(2)
    expect(s.avgAccuracy).toBe(70)
    expect(s.blundersPerGame).toBe(2)
    expect(s.avgGameRating).toBe(1200)
    expect(s.timeline.map((p) => p.id)).toEqual(['a', 'b'])
    expect(s.timeline[1].trend).toBe(70)
    expect(s.openings[0]).toMatchObject({ key: 'Italian Game', games: 2, scorePct: 50, avgAccuracy: 70 })
    expect(s.openings[1]).toMatchObject({ key: 'Sicilian Defense', avgAccuracy: null })
  })
})
