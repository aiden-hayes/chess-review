import { useCallback, useEffect, useRef, useState } from 'react'
import { analyzePositions } from '../analysis/analyzeGame'
import { parseGame } from '../chess/parseGame'
import { createEngine, Engine, EngineDisposedError } from '../engine/engine'
import { getSettings } from '../settings/settings'
import { saveAnalysis } from '../storage/cache'
import type { GameSummary } from '../types'

export type BatchState =
  | { status: 'idle' }
  | { status: 'running'; gameIndex: number; gameCount: number; positionsDone: number; positionsTotal: number }
  | { status: 'error'; message: string }

/**
 * Analyzes several games one after another with a single engine, saving each
 * to the cache as soon as it's done (so stopping halfway keeps the finished ones).
 * Leaving the page stops it.
 */
export function useBatchAnalysis(onGameDone: () => void) {
  const [state, setState] = useState<BatchState>({ status: 'idle' })
  const engineRef = useRef<Engine | null>(null)
  const onDoneRef = useRef(onGameDone)
  useEffect(() => {
    onDoneRef.current = onGameDone
  }, [onGameDone])

  const stop = useCallback(() => {
    engineRef.current?.dispose()
    engineRef.current = null
    setState({ status: 'idle' })
  }, [])

  // Stop the engine if the component using this goes away.
  useEffect(() => () => engineRef.current?.dispose(), [])

  const start = useCallback(async (games: GameSummary[], depth: number) => {
    if (engineRef.current || games.length === 0) return
    const engine = createEngine({ variant: 'lite', threads: getSettings().threads })
    engineRef.current = engine
    try {
      for (let i = 0; i < games.length; i++) {
        const { positions } = parseGame(games[i].pgn)
        const raw = await analyzePositions(engine, positions, depth, (done, total) => {
          if (engineRef.current === engine) {
            setState({ status: 'running', gameIndex: i, gameCount: games.length, positionsDone: done, positionsTotal: total })
          }
        })
        if (engineRef.current !== engine) return
        await saveAnalysis(games[i].id, raw)
        onDoneRef.current()
      }
      engine.dispose()
      engineRef.current = null
      setState({ status: 'idle' })
    } catch (err) {
      if (err instanceof EngineDisposedError) return // stopped on purpose
      console.error(err)
      engineRef.current = null
      setState({ status: 'error', message: 'The engine failed while analyzing. Try again.' })
    }
  }, [])

  return { state, start, stop }
}
