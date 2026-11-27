import { useEffect, useRef, type ReactNode } from 'react'
import type { PlyMove } from '../chess/parseGame'

interface Props {
  moves: PlyMove[]
  /** Currently shown ply (0 = start position, so no move is highlighted). */
  ply: number
  onSelect: (ply: number) => void
  /** Optional decoration rendered after each move's SAN (classification badge in Phase 4). */
  renderBadge?: (move: PlyMove) => ReactNode
}

/** Two-column move list (White | Black) grouped by move number. */
export function MoveList({ moves, ply, onSelect, renderBadge }: Props) {
  const activeRef = useRef<HTMLButtonElement>(null)

  // Keep the current move visible as you arrow through a long game.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [ply])

  // Group plies into rows of [white, black]. If the game starts with Black to
  // move (custom FEN), the first row has an empty white cell.
  const rows: { num: number; white?: PlyMove; black?: PlyMove }[] = []
  for (const m of moves) {
    let row = rows.at(-1)
    if (!row || row.num !== m.moveNumber || (m.color === 'white' && row.white)) {
      row = { num: m.moveNumber }
      rows.push(row)
    }
    row[m.color] = m
  }

  const cell = (m?: PlyMove) =>
    m ? (
      <button
        ref={m.ply === ply ? activeRef : undefined}
        onClick={() => onSelect(m.ply)}
        className={`flex items-center gap-1.5 rounded px-2 py-0.5 text-left font-mono text-sm ${
          m.ply === ply ? 'bg-surface-2 text-white ring-1 ring-border' : 'hover:bg-surface-2'
        }`}
      >
        {renderBadge?.(m)}
        {m.san}
      </button>
    ) : (
      <span />
    )

  return (
    <div className="grid grid-cols-[2.5rem_1fr_1fr] gap-y-0.5">
      {rows.map((r) => (
        <div key={r.num} className="contents">
          <span className="py-0.5 pr-2 text-right font-mono text-sm text-muted">{r.num}.</span>
          {cell(r.white)}
          {cell(r.black)}
        </div>
      ))}
    </div>
  )
}
