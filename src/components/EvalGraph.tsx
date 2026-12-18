import { useRef, type PointerEvent } from 'react'
import { Area, AreaChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { GameReview } from '../analysis/types'
import { formatScore, whiteWinPct } from '../analysis/winProbability'
import { CLASSIFICATION_INFO } from './classificationInfo'

interface Props {
  review: GameReview
  ply: number
  onSelect: (ply: number) => void
  /** Which moves get colored dots (Settings → Highlight key moves for). Default: all. */
  showMarkFor?: (move: GameReview['moves'][number]) => boolean
}

/**
 * White's win% over the game. The white area is White's share; the dark
 * background above it is Black's. Mistakes and blunders get colored dots.
 * Click anywhere to jump to that ply, or click and drag to scrub through the
 * game with the board following along.
 */
export function EvalGraph({ review, ply, onSelect, showMarkFor = () => true }: Props) {
  const data = review.evals.map((e, i) => ({ ply: i, white: whiteWinPct(e.score), label: formatScore(e.score) }))
  const lastPly = data.length - 1
  const dragging = useRef(false)
  const lastSent = useRef<number | null>(null)

  /** Map the pointer's x position to the nearest ply and jump there. */
  function selectAt(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width === 0) return
    const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
    const p = Math.round(frac * lastPly)
    if (p === lastSent.current) return // skip re-renders while the pointer stays on one ply
    lastSent.current = p
    onSelect(p)
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return // left button / touch / pen only
    dragging.current = true
    lastSent.current = null
    // Keep receiving moves even if the pointer leaves the graph mid-drag.
    e.currentTarget.setPointerCapture(e.pointerId)
    selectAt(e)
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (dragging.current) selectAt(e)
  }

  function endDrag() {
    dragging.current = false
  }

  const marked = review.moves.filter(
    (m) => (m.classification === 'mistake' || m.classification === 'blunder' || m.classification === 'brilliant' || m.classification === 'tricky') && showMarkFor(m),
  )

  return (
    <div
      className="h-28 w-full cursor-ew-resize touch-pan-y select-none rounded-lg bg-zinc-800"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <ResponsiveContainer>
        <AreaChart
          data={data}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
        >
          <XAxis dataKey="ply" hide type="number" domain={[0, lastPly]} />
          <YAxis hide domain={[0, 100]} />
          <ReferenceLine y={50} stroke="#71717a" strokeDasharray="2 3" />
          <Tooltip
            cursor={{ stroke: '#a1a1aa' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const d = payload[0].payload as (typeof data)[number]
              const move = review.moves[d.ply - 1]
              return (
                <div className="rounded bg-zinc-900 px-2 py-1 text-xs text-white shadow">
                  {move ? `${Math.ceil(d.ply / 2)}${move.color === 'white' ? '.' : '...'} ${move.san}` : 'Start'} ·{' '}
                  {d.label}
                </div>
              )
            }}
          />
          <Area type="monotone" dataKey="white" stroke="#e4e4e7" fill="#f4f4f5" fillOpacity={1} isAnimationActive={false} />
          <ReferenceLine x={ply} stroke="var(--color-accent)" strokeWidth={2} />
          {marked.map((m) => (
            <ReferenceDot
              key={m.ply}
              x={m.ply}
              y={data[m.ply].white}
              r={3.5}
              fill={CLASSIFICATION_INFO[m.classification].color}
              stroke="#18181b"
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
