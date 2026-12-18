import { useEffect, useRef, useState } from 'react'
import { createEngine, type EngineVariant } from '../engine/engine'
import type { PositionEval } from '../engine/types'

export interface LiveEngineConfig {
  /** False turns live analysis off entirely (no worker is created). */
  enabled: boolean
  variant: EngineVariant
  threads: number
  depth: number
  /** Milliseconds per position; 0 = no time limit (depth only). */
  movetime: number
  /** Number of lines (MultiPV). */
  multipv: number
}

/**
 * On-demand engine evaluations for the position on the board, explore-mode
 * variations and threat checks.
 *
 * Give it the list of positions you care about (`wanted`) and the one that
 * matters most right now (`priority`, the position on the board). It
 * evaluates them one at a time, the priority first, and caches every result,
 * so stepping back and forth never re-runs the engine.
 *
 * It uses its own Stockfish worker, separate from the full-game analysis, so
 * you can explore while the game is still being analyzed. The worker is only
 * created the first time something needs evaluating, and is replaced when the
 * engine build or thread count changes.
 */
export function useLiveEvals(wanted: string[], priority: string | null, config: LiveEngineConfig) {
  const [cache, setCache] = useState<Record<string, PositionEval>>({})
  const engine = useRef<ReturnType<typeof createEngine> | null>(null)
  const engineKey = useRef('')
  const busy = useRef(false)
  const [tick, setTick] = useState(0) // re-run the effect after each evaluation finishes

  const { enabled, variant, threads, depth, movetime, multipv } = config
  // Results depend on every search setting, so they're all part of the cache key.
  const prefix = `${variant}|${threads}|${depth}|${movetime}|${multipv}|`
  const key = (fen: string) => prefix + fen

  useEffect(() => () => engine.current?.dispose(), [])

  const wantedKey = wanted.join('\n')
  useEffect(() => {
    if (!enabled || busy.current) return
    const next = [priority, ...wanted].find((fen): fen is string => !!fen && !(key(fen) in cache))
    if (!next) return

    // (Re)create the worker if the build or thread count changed.
    const wantEngine = `${variant}|${threads}`
    if (engine.current && engineKey.current !== wantEngine) {
      engine.current.dispose()
      engine.current = null
    }
    engine.current ??= createEngine({ variant, threads })
    engineKey.current = wantEngine

    busy.current = true
    const k = key(next)
    engine.current
      .evaluate(next, depth, { movetime: movetime || undefined, multipv })
      .then((result) => setCache((c) => ({ ...c, [k]: result })))
      .catch(() => {
        /* engine disposed (unmount or settings change) */
      })
      .finally(() => {
        busy.current = false
        setTick((t) => t + 1)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedKey, priority, enabled, prefix, cache, tick])

  return (fen: string): PositionEval | undefined => (enabled ? cache[key(fen)] : undefined)
}
