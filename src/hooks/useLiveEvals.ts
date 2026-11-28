import { useEffect, useRef, useState } from 'react'
import { Engine } from '../engine/engine'
import type { PositionEval } from '../engine/types'

/**
 * On-demand engine evaluations for explore mode.
 *
 * Give it the list of positions you care about (`wanted`) and the one that
 * matters most right now (`priority`, the position on the board). It
 * evaluates them one at a time, the priority first, and caches every result,
 * so stepping back and forth through a variation never re-runs the engine.
 *
 * It uses its own Stockfish worker, separate from the full-game analysis, so
 * you can explore while the game is still being analyzed. The worker is only
 * created the first time something needs evaluating.
 */
export function useLiveEvals(wanted: string[], priority: string | null, depth: number) {
  const [cache, setCache] = useState<Record<string, PositionEval>>({})
  const engine = useRef<Engine | null>(null)
  const busy = useRef(false)
  const [, setTick] = useState(0) // re-run the effect after each evaluation finishes

  // Results depend on depth, so it's part of the cache key.
  const key = (fen: string) => `${depth}|${fen}`

  useEffect(() => () => engine.current?.dispose(), [])

  const wantedKey = wanted.join('\n')
  useEffect(() => {
    if (busy.current) return
    const next = [priority, ...wanted].find((fen): fen is string => !!fen && !(key(fen) in cache))
    if (!next) return

    busy.current = true
    engine.current ??= new Engine()
    engine.current
      .evaluate(next, depth)
      .then((result) => setCache((c) => ({ ...c, [`${depth}|${next}`]: result })))
      .catch(() => {
        /* engine disposed on unmount */
      })
      .finally(() => {
        busy.current = false
        setTick((t) => t + 1)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedKey, priority, depth, cache])

  return (fen: string): PositionEval | undefined => cache[key(fen)]
}
