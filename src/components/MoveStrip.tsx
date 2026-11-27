import { useEffect, useRef, type ReactNode } from 'react'
import type { PlyMove } from '../chess/parseGame'

interface Props {
  moves: PlyMove[]
  ply: number
  onSelect: (ply: number) => void
  renderBadge?: (move: PlyMove) => ReactNode
}

/**
 * Compact, horizontally scrolling move list for phones (the full two-column
 * MoveList takes too much vertical space there). The current move is kept
 * centered as you step through the game.
 */
export function MoveStrip({ moves, ply, onSelect, renderBadge }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const active = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const box = scroller.current
    const el = active.current
    if (!box) return
    if (!el) {
      box.scrollTo({ left: 0, behavior: 'smooth' })
      return
    }
    // Scroll only the strip horizontally (scrollIntoView would also scroll the page).
    box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2, behavior: 'smooth' })
  }, [ply])

  return (
    <div
      ref={scroller}
      className="flex gap-1 overflow-x-auto rounded-lg bg-surface px-2 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {moves.map((m) => (
        <button
          key={m.ply}
          ref={m.ply === ply ? active : undefined}
          onClick={() => onSelect(m.ply)}
          className={`flex shrink-0 items-center gap-1 rounded px-1.5 py-1 font-mono text-sm ${
            m.ply === ply ? 'bg-surface-2 text-white ring-1 ring-border' : 'text-zinc-300'
          }`}
        >
          {m.color === 'white' && <span className="text-muted">{m.moveNumber}.</span>}
          {renderBadge?.(m)}
          {m.san}
        </button>
      ))}
    </div>
  )
}
