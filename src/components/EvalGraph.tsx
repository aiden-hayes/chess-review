import { Area, AreaChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { GameReview } from '../analysis/types'
import { formatScore, whiteWinPct } from '../analysis/winProbability'
import { CLASSIFICATION_INFO } from './classificationInfo'

interface Props {
  review: GameReview
  ply: number
  onSelect: (ply: number) => void
}

/**
 * White's win% over the game. The white area is White's share; the dark
 * background above it is Black's. Mistakes and blunders get colored dots.
 * Clicking anywhere jumps to that ply.
 */
export function EvalGraph({ review, ply, onSelect }: Props) {
  const data = review.evals.map((e, i) => ({ ply: i, white: whiteWinPct(e.score), label: formatScore(e.score) }))
  const marked = review.moves.filter((m) => m.classification === 'mistake' || m.classification === 'blunder' || m.classification === 'brilliant')

  return (
    <div className="h-28 w-full cursor-pointer rounded-lg bg-zinc-800">
      <ResponsiveContainer>
        <AreaChart
          data={data}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          onClick={(state) => {
            if (state.activeTooltipIndex != null) onSelect(Number(state.activeTooltipIndex))
          }}
        >
          <XAxis dataKey="ply" hide type="number" domain={[0, data.length - 1]} />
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
