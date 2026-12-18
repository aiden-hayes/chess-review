import { useEffect, useRef } from 'react'

export interface NavActions {
  next: () => void
  prev: () => void
  start: () => void
  end: () => void
}

/** Extra shortcuts that aren't move navigation. */
export interface ExtraHotkeys {
  toggleAutoplay?: () => void
  flip?: () => void
}

/**
 * Keyboard navigation for the review screen:
 *   ←/→  previous/next
 *   ↑ / Home  start of game
 *   ↓ / End   end of game
 *   Space     start/stop autoplay
 *   F         flip the board
 *
 * The screen decides what each action means (e.g. "next" while exploring a
 * variation returns to the game), so this hook only maps keys to actions.
 * The latest actions are kept in a ref so the listener never goes stale.
 */
export function useKeyboardNavigation(actions: NavActions & ExtraHotkeys, enabled = true) {
  const latest = useRef(actions)
  useEffect(() => {
    latest.current = actions
  })

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Don't hijack arrow keys while the user is typing in an input.
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return

      // Don't steal keys from buttons/switches that have focus (Space would press them twice).
      if (e.key === ' ' && (target.tagName === 'BUTTON' || target.getAttribute('role') === 'switch')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return

      const map: Record<string, keyof (NavActions & ExtraHotkeys)> = {
        ArrowLeft: 'prev',
        ArrowRight: 'next',
        ArrowUp: 'start',
        Home: 'start',
        ArrowDown: 'end',
        End: 'end',
        ' ': 'toggleAutoplay',
        f: 'flip',
        F: 'flip',
      }
      const action = map[e.key]
      const fn = action && latest.current[action]
      if (!fn) return
      e.preventDefault() // stop the page from scrolling
      fn()
    }
    if (!enabled) return
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled])
}
