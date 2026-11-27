import { useCallback, useEffect, useState } from 'react'

/**
 * Tracks which ply is shown and wires up keyboard navigation:
 *   ←/→  step back/forward one ply
 *   ↑ / Home  jump to the start
 *   ↓ / End   jump to the end
 */
export function usePlyNavigation(lastPly: number) {
  const [ply, setPlyRaw] = useState(0)

  // Clamp so callers can pass anything (e.g. ply + 1 at the end of the game).
  const setPly = useCallback((p: number) => setPlyRaw(Math.max(0, Math.min(lastPly, p))), [lastPly])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Don't hijack arrow keys while the user is typing in an input.
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return

      const actions: Record<string, (p: number) => number> = {
        ArrowLeft: (p) => p - 1,
        ArrowRight: (p) => p + 1,
        ArrowUp: () => 0,
        Home: () => 0,
        ArrowDown: () => lastPly,
        End: () => lastPly,
      }
      const action = actions[e.key]
      if (!action) return
      e.preventDefault() // stop the page from scrolling
      setPlyRaw((p) => Math.max(0, Math.min(lastPly, action(p))))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lastPly])

  return { ply, setPly }
}
