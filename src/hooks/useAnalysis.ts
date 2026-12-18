import { useEffect, useState } from 'react'
import { analyzePositions, type RawAnalysis } from '../analysis/analyzeGame'
import { createEngine, Engine, EngineDisposedError } from '../engine/engine'
import { getSettings } from '../settings/settings'
import { loadAnalysis, saveAnalysis } from '../storage/cache'

export type AnalysisState =
  | { status: 'loading' } // checking the cache
  | { status: 'running'; done: number; total: number }
  | { status: 'done'; raw: RawAnalysis; fromCache: boolean }
  | { status: 'error'; message: string }

/**
 * Gets the engine analysis for a game: from the IndexedDB cache if we've
 * analyzed it at this depth before, otherwise by running Stockfish (and then
 * caching the result).
 *
 * Changing `depth` or `runId` restarts; unmounting (leaving the review screen)
 * kills the worker so it doesn't keep burning CPU in the background.
 */
export function useAnalysis(gameId: string, positions: string[], depth: number, runId = 0): AnalysisState {
  const [state, setState] = useState<AnalysisState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    let engine: Engine | null = null

    async function run() {
      setState({ status: 'loading' })
      const cached = await loadAnalysis(gameId, depth)
      if (cancelled) return
      if (cached && cached.evals.length === positions.length) {
        setState({ status: 'done', raw: cached, fromCache: true })
        return
      }

      setState({ status: 'running', done: 0, total: positions.length })
      engine = createEngine({ variant: 'lite', threads: getSettings().threads })
      const raw = await analyzePositions(engine, positions, depth, (done, total) => {
        if (!cancelled) setState({ status: 'running', done, total })
      })
      if (cancelled) return
      await saveAnalysis(gameId, raw)
      setState({ status: 'done', raw, fromCache: false })
    }

    run().catch((err) => {
      if (cancelled || err instanceof EngineDisposedError) return
      console.error(err)
      setState({ status: 'error', message: 'The engine failed to run. Try reloading the page.' })
    })

    return () => {
      cancelled = true
      engine?.dispose()
    }
  }, [gameId, positions, depth, runId])

  return state
}
