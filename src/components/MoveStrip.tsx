import { useEffect, useRef, type ReactNode } from 'react'
import type { PlyMove } from '../chess/parseGame'

interface Props {
  moves: PlyMove[]
  ply: number
  onSelect: (ply: number) => void
  renderBadge?: (move: PlyMove) => ReactNode
  /** Optional text color for a move (move strength coloring). */
  colorFor?: (move: PlyMove) => string | undefined
}

/** How long after the last scroll event a swipe counts as finished (covers iOS momentum). */
const SCROLL_IDLE_MS = 150

/**
 * Compact, horizontally scrolling move list for phones (the full two-column
 * MoveList takes too much vertical space there).
 *
 * It works like a scrubber: the move under the little marker in the middle of
 * the strip is the one shown on the board. Swipe the strip and the board
 * follows move by move; step with the buttons and the strip scrolls to keep
 * the current move centered.
 */
export function MoveStrip({ moves, ply, onSelect, renderBadge, colorFor }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const items = useRef(new Map<number, HTMLButtonElement>())
  // True while the user is touching the strip or it is still coasting from their swipe.
  const userScrolling = useRef(false)
  const touching = useRef(false)
  const idleTimer = useRef<number | undefined>(undefined)
  // The ply we last selected by scrolling; no need to scroll back to it.
  const scrubbedPly = useRef<number | null>(null)

  function centerOn(p: number, behavior: ScrollBehavior) {
    const box = scroller.current
    const el = items.current.get(p)
    if (!box || !el) return
    // Scroll only the strip horizontally (scrollIntoView would also scroll the page).
    const boxRect = box.getBoundingClientRect()
    const elRect = el.getBoundingClientRect()
    const delta = elRect.left + elRect.width / 2 - (boxRect.left + boxRect.width / 2)
    box.scrollTo({ left: box.scrollLeft + delta, behavior })
  }

  // Keep the current move centered when it changes from anywhere but a swipe.
  useEffect(() => {
    if (scrubbedPly.current === ply) return
    scrubbedPly.current = null
    if (!userScrolling.current) centerOn(ply, 'smooth')
  }, [ply])

  /** The move whose chip is closest to the strip's center line. */
  function plyAtCenter(): number | null {
    const box = scroller.current
    if (!box) return null
    const r = box.getBoundingClientRect()
    const mid = r.left + r.width / 2
    let best: number | null = null
    let bestDist = Infinity
    for (const [p, el] of items.current) {
      const e = el.getBoundingClientRect()
      const dist = Math.abs(e.left + e.width / 2 - mid)
      if (dist < bestDist) {
        bestDist = dist
        best = p
      }
    }
    return best
  }

  function onScroll() {
    if (!userScrolling.current) return // our own centering scroll
    const p = plyAtCenter()
    if (p != null && p !== ply) {
      scrubbedPly.current = p
      onSelect(p)
    }
    window.clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => {
      if (touching.current) return
      userScrolling.current = false
      // Settle exactly on the selected move once the swipe stops.
      const settled = plyAtCenter()
      if (settled != null) centerOn(settled, 'smooth')
    }, SCROLL_IDLE_MS)
  }

  function startUserScroll() {
    touching.current = true
    userScrolling.current = true
  }

  function endTouch() {
    touching.current = false
    // If the finger lifted without any momentum, finish the swipe now.
    window.clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => {
      userScrolling.current = false
    }, SCROLL_IDLE_MS)
  }

  useEffect(() => () => window.clearTimeout(idleTimer.current), [])

  const chips: { ply: number; move: PlyMove | null }[] = [
    { ply: 0, move: null },
    ...moves.map((m) => ({ ply: m.ply, move: m })),
  ]

  return (
    <div className="relative">
      {/* Center marker: the move under it is the one on the board. */}
      <div className="pointer-events-none absolute top-0 left-1/2 z-10 -translate-x-1/2 border-x-[5px] border-t-[6px] border-x-transparent border-t-accent" />
      <div
        ref={scroller}
        onScroll={onScroll}
        onTouchStart={startUserScroll}
        onTouchEnd={endTouch}
        onTouchCancel={endTouch}
        onWheel={() => (userScrolling.current = true)}
        className="flex gap-1 overflow-x-auto rounded-lg bg-surface py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* Spacers let the first and last moves reach the center. */}
        <div className="w-1/2 shrink-0" aria-hidden />
        {chips.map(({ ply: p, move }) => {
          const current = p === ply
          return (
            <button
              key={p}
              ref={(el) => {
                if (el) items.current.set(p, el)
                else items.current.delete(p)
              }}
              onClick={() => {
                // A tap, not a swipe: select it and let the effect center it.
                window.clearTimeout(idleTimer.current)
                userScrolling.current = false
                onSelect(p)
              }}
              aria-current={current ? 'step' : undefined}
              className={`flex shrink-0 items-center gap-1 rounded px-1.5 py-1 font-mono text-sm transition-colors ${
                current ? 'bg-accent font-semibold text-black' : 'text-zinc-300'
              }`}
            >
              {move ? (
                <>
                  {move.color === 'white' && (
                    <span className={current ? 'text-black/60' : 'text-muted'}>{move.moveNumber}.</span>
                  )}
                  {renderBadge?.(move)}
                  <span style={current ? undefined : { color: colorFor?.(move) }}>{move.san}</span>
                </>
              ) : (
                'Start'
              )}
            </button>
          )
        })}
        <div className="w-1/2 shrink-0" aria-hidden />
      </div>
    </div>
  )
}
