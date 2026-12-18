import { useCallback, useRef, useState } from 'react'
import { fetchRecentGames, PlayerNotFoundError, RateLimitError } from '../api/chesscom'
import type { GameSummary } from '../types'

type State =
  | { status: 'idle' }
  | { status: 'loading'; username: string }
  | { status: 'error'; message: string }
  | { status: 'done'; username: string; games: GameSummary[]; skippedVariants: number }

/**
 * Loads a user's recent games. Starting a new search aborts the previous one,
 * so double-clicking "Load" never fires parallel requests at chess.com.
 */
export function useGames() {
  const [state, setState] = useState<State>({ status: 'idle' })
  const inFlight = useRef<AbortController | null>(null)

  const load = useCallback(async (username: string) => {
    inFlight.current?.abort()
    const controller = new AbortController()
    inFlight.current = controller

    setState({ status: 'loading', username })
    try {
      const { games, skippedVariants } = await fetchRecentGames(username, { signal: controller.signal })
      setState({ status: 'done', username, games, skippedVariants })
    } catch (err) {
      if (controller.signal.aborted) return // superseded by a newer search
      let message = 'Something went wrong talking to chess.com. Check your connection and try again.'
      if (err instanceof PlayerNotFoundError || err instanceof RateLimitError) message = err.message
      setState({ status: 'error', message })
    }
  }, [])

  // Back to the empty landing state, cancelling any search still running.
  const reset = useCallback(() => {
    inFlight.current?.abort()
    setState({ status: 'idle' })
  }, [])

  return { state, load, reset }
}
