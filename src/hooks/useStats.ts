import { useCallback, useEffect, useState } from 'react'
import { buildReview } from '../analysis/review'
import { parseGame } from '../chess/parseGame'
import { computeStats, type GameWithReview, type Stats } from '../stats/computeStats'
import { loadAllAnalyses } from '../storage/cache'
import type { GameSummary } from '../types'

/**
 * Builds the stats for a list of games from whatever analyses are cached.
 * `refresh()` re-reads the cache (e.g. after another game finishes analyzing).
 */
export function useStats(games: GameSummary[]): { stats: Stats | null; items: GameWithReview[]; refresh: () => void } {
  const [items, setItems] = useState<GameWithReview[]>([])
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let cancelled = false
    loadAllAnalyses().then((analyses) => {
      if (cancelled) return
      setItems(
        games.map((game) => {
          const raw = analyses.get(game.id)
          if (!raw) return { game, review: null }
          try {
            const parsed = parseGame(game.pgn)
            // A stale/odd cache entry that doesn't match the game: treat as not analyzed.
            if (raw.evals.length !== parsed.positions.length) return { game, review: null }
            return { game, review: buildReview(parsed, raw) }
          } catch {
            return { game, review: null }
          }
        }),
      )
    })
    return () => {
      cancelled = true
    }
  }, [games, version])

  const refresh = useCallback(() => setVersion((v) => v + 1), [])
  return { stats: items.length ? computeStats(items) : null, items, refresh }
}
