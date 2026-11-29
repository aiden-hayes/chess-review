import type { MoveAnalysis } from '../analysis/types'
import type { Color } from '../types'
import { ClassificationBadge } from './ClassificationBadge'
import { CLASSIFICATION_INFO } from './classificationInfo'

/**
 * The few moves that decided the game. Tap one to jump straight there instead
 * of stepping through every move.
 */
export function KeyMoments({
  moments,
  ply,
  userColor,
  onSelect,
}: {
  moments: MoveAnalysis[]
  ply: number
  userColor: Color
  onSelect: (ply: number) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">Key moments</h2>
      {moments.length === 0 ? (
        <p className="text-sm text-muted">No big swings in this game. Clean play from both sides.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {moments.map((m) => {
            const info = CLASSIFICATION_INFO[m.classification]
            const label = m.missedMateIn
              ? `Missed mate in ${m.missedMateIn}`
              : m.missedWin
                ? 'Missed win'
                : info.label
            return (
              <li key={m.ply}>
                <button
                  onClick={() => onSelect(m.ply)}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2 ${
                    m.ply === ply ? 'bg-surface-2 ring-1 ring-border' : ''
                  }`}
                >
                  <ClassificationBadge value={m.classification} />
                  <span className="shrink-0 whitespace-nowrap font-mono text-muted">
                    {Math.ceil(m.ply / 2)}
                    {m.color === 'white' ? '.' : '...'} <span className="text-white">{m.san}</span>
                  </span>
                  <span className="truncate" style={{ color: m.missedWin ? 'var(--color-blunder)' : info.color }}>
                    {label}
                  </span>
                  <span className="ml-auto shrink-0 text-xs text-muted">
                    {m.color === userColor ? 'you' : 'opponent'}
                    {m.winDrop >= 1 && ` · −${Math.round(m.winDrop)}%`}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
