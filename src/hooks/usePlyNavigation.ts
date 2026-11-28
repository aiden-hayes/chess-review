import { useEffect, useRef } from 'react'

export interface NavActions {
  next: () => void
  prev: () => void
  start: () => void
  end: () => void
}

/**
 * Keyboard navigation for the review screen:
 *   ←/→  previous/next
 *   ↑ / Home  start of game
 *   ↓ / End   end of game
 *
 * The screen decides what each action means (e.g. "next" while exploring a
 * variation returns to the game), so this hook only maps keys to actions.
 * The latest actions are kept in a ref so the listener never goes stale.
 */
export function useKeyboardNavigation(actions: NavActions) {
  const latest = useRef(actions)
  useEffect(() => {
    latest.current = actions
  })

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Don't hijack arrow keys while the user is typing in an input.
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return

      const map: Record<string, keyof NavActions> = {
        ArrowLeft: 'prev',
        ArrowRight: 'next',
        ArrowUp: 'start',
        Home: 'start',
        ArrowDown: 'end',
        End: 'end',
      }
      const action = map[e.key]
      if (!action) return
      e.preventDefault() // stop the page from scrolling
      latest.current[action]()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
