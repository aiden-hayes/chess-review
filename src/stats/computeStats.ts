// Stats across many games, for the Stats page.
//
// Pure functions: give them the games and whatever reviews exist, and they
// return plain numbers ready to display. Results (wins/losses) use every loaded
// game; anything that needs the engine (accuracy, blunders...) uses only the
// games that have been analyzed.

import { CLASSIFICATIONS, type Classification, type GameReview } from '../analysis/types'
import type { Color, GameSummary, Outcome } from '../types'

export interface GameWithReview {
  game: GameSummary
  review: GameReview | null
}

export interface Record3 {
  wins: number
  losses: number
  draws: number
}

export interface TimelinePoint {
  id: string
  date: Date
  accuracy: number
  /** Rolling average of the last few games' accuracy, to show the trend. */
  trend: number
  gameRating: number | null
  outcome: Outcome
  opponent: string
}

export interface GroupStats extends Record3 {
  key: string
  games: number
  /** Points scored per game, as a percentage (win = 1, draw = 0.5). */
  scorePct: number
  /** Your average accuracy in the analyzed games of this group (null if none analyzed). */
  avgAccuracy: number | null
  analyzed: number
}

export interface OpeningStats extends GroupStats {
  color: Color
}

export interface Stats {
  games: number
  analyzed: number
  record: Record3
  avgAccuracy: number | null
  avgGameRating: number | null
  blundersPerGame: number | null
  mistakesPerGame: number | null
  missedWins: number
  missedWinsPerGame: number | null
  /** Your move-type counts over all analyzed games. */
  moveTypes: Record<Classification, number>
  timeline: TimelinePoint[]
  byTimeClass: GroupStats[]
  openings: OpeningStats[]
}

/** How many games the accuracy trend line averages over. */
const TREND_WINDOW = 5
/** How many openings to list. */
const TOP_OPENINGS = 10

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

function tally(items: GameWithReview[]): Record3 {
  const r = { wins: 0, losses: 0, draws: 0 }
  for (const { game } of items) {
    if (game.userOutcome === 'win') r.wins++
    else if (game.userOutcome === 'loss') r.losses++
    else r.draws++
  }
  return r
}

function group(key: string, items: GameWithReview[]): GroupStats {
  const record = tally(items)
  const accs = items.filter((i) => i.review).map((i) => i.review!.accuracy[i.game.userColor])
  return {
    key,
    games: items.length,
    ...record,
    scorePct: items.length ? ((record.wins + record.draws / 2) / items.length) * 100 : 0,
    avgAccuracy: mean(accs),
    analyzed: accs.length,
  }
}

function groupBy<T>(items: T[], keyOf: (t: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const item of items) {
    const k = keyOf(item)
    out.set(k, [...(out.get(k) ?? []), item])
  }
  return out
}

export function computeStats(items: GameWithReview[]): Stats {
  const analyzed = items.filter((i): i is { game: GameSummary; review: GameReview } => i.review !== null)
  const mine = (i: (typeof analyzed)[number]) => i.review.moves.filter((m) => m.color === i.game.userColor)

  const moveTypes = Object.fromEntries(CLASSIFICATIONS.map((c) => [c, 0])) as Record<Classification, number>
  let missedWins = 0
  for (const i of analyzed) {
    for (const m of mine(i)) {
      moveTypes[m.classification]++
      if (m.missedWin) missedWins++
    }
  }
  const perGame = (n: number) => (analyzed.length ? n / analyzed.length : null)

  // Oldest first, so the chart reads left to right.
  const chronological = [...analyzed].sort((a, b) => a.game.endTime.getTime() - b.game.endTime.getTime())
  const timeline = chronological.map((i, idx) => {
    const recent = chronological.slice(Math.max(0, idx - TREND_WINDOW + 1), idx + 1)
    const opp: Color = i.game.userColor === 'white' ? 'black' : 'white'
    return {
      id: i.game.id,
      date: i.game.endTime,
      accuracy: i.review.accuracy[i.game.userColor],
      trend: mean(recent.map((r) => r.review.accuracy[r.game.userColor]))!,
      gameRating: i.review.gameRating[i.game.userColor],
      outcome: i.game.userOutcome,
      opponent: i.game[opp].username,
    }
  })

  const byTimeClass = [...groupBy(items, (i) => i.game.timeClass)]
    .map(([k, list]) => group(k, list))
    .sort((a, b) => b.games - a.games)

  const openings = [...groupBy(items, (i) => `${i.game.userColor}|${i.game.opening ?? 'Unknown opening'}`)]
    .map(([k, list]) => {
      const [color, name] = [k.slice(0, k.indexOf('|')) as Color, k.slice(k.indexOf('|') + 1)]
      return { ...group(name, list), color }
    })
    .sort((a, b) => b.games - a.games || b.scorePct - a.scorePct)
    .slice(0, TOP_OPENINGS)

  const ratings = analyzed.map((i) => i.review.gameRating[i.game.userColor]).filter((r): r is number => r !== null)

  return {
    games: items.length,
    analyzed: analyzed.length,
    record: tally(items),
    avgAccuracy: mean(analyzed.map((i) => i.review.accuracy[i.game.userColor])),
    avgGameRating: ratings.length ? Math.round(mean(ratings)! / 25) * 25 : null,
    blundersPerGame: perGame(analyzed.reduce((s, i) => s + i.review.counts[i.game.userColor].blunder, 0)),
    mistakesPerGame: perGame(analyzed.reduce((s, i) => s + i.review.counts[i.game.userColor].mistake, 0)),
    missedWins,
    missedWinsPerGame: perGame(missedWins),
    moveTypes,
    timeline,
    byTimeClass,
    openings,
  }
}
