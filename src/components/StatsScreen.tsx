import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { readSavedDepth } from '../analysis/depthSetting'
import { CLASSIFICATIONS } from '../analysis/types'
import { useBatchAnalysis } from '../hooks/useBatchAnalysis'
import { useStats } from '../hooks/useStats'
import type { GroupStats, Record3, Stats, TimelinePoint } from '../stats/computeStats'
import type { GameSummary } from '../types'
import { ClassificationBadge } from './ClassificationBadge'
import { CLASSIFICATION_INFO } from './classificationInfo'

/** Rough engine time per game at the default depth, for the "about N min" estimate. */
const SECONDS_PER_GAME = 12

const OUTCOME_COLOR = { win: '#81b64c', loss: '#ca3431', draw: '#8b919c' } as const
const dateFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })

interface Props {
  username: string
  games: GameSummary[]
  onOpenGame: (game: GameSummary) => void
}

/** Your trends across all loaded games: accuracy over time, results by time control and opening, and so on. */
export function StatsScreen({ username, games, onOpenGame }: Props) {
  const { stats, items, refresh } = useStats(games)
  const batch = useBatchAnalysis(refresh)
  const notAnalyzed = items.filter((i) => !i.review).map((i) => i.game)
  const depth = readSavedDepth()

  if (!stats) return <p className="text-muted">Loading stats…</p>

  return (
    <div className="flex flex-col gap-4">
      {/* ── Analyze the rest ── */}
      <Card className="flex flex-col gap-2 p-4">
        <p className="text-sm">
          <span className="font-semibold">{stats.analyzed}</span> of {stats.games} games analyzed for {username}.{' '}
          <span className="text-muted">Accuracy, ratings and mistakes come from analyzed games; results use all of them.</span>
        </p>
        {batch.state.status === 'running' ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                Analyzing game {batch.state.gameIndex + 1} of {batch.state.gameCount}… (keep this page open)
              </span>
              <button onClick={batch.stop} className="rounded bg-surface-2 px-2 py-1 text-xs text-white hover:bg-border">
                Stop
              </button>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full bg-accent transition-[width]"
                style={{
                  width: `${((batch.state.gameIndex + batch.state.positionsDone / Math.max(1, batch.state.positionsTotal)) / batch.state.gameCount) * 100}%`,
                }}
              />
            </div>
          </div>
        ) : (
          notAnalyzed.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => batch.start(notAnalyzed, depth)}
                className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-black"
              >
                Analyze the other {notAnalyzed.length} games
              </button>
              <span className="text-xs text-muted">
                Depth {depth} · about {Math.max(1, Math.round((notAnalyzed.length * SECONDS_PER_GAME * depthFactor(depth)) / 60))} min
                on this device
              </span>
            </div>
          )
        )}
        {batch.state.status === 'error' && <p className="text-sm text-blunder">{batch.state.message}</p>}
      </Card>

      {/* ── Headline numbers ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Record" value={recordText(stats.record)} sub={`${pct(scorePct(stats.record, stats.games))} score`} />
        <Tile label="Avg accuracy" value={stats.avgAccuracy != null ? stats.avgAccuracy.toFixed(1) : '—'} />
        <Tile label="Played like" value={stats.avgGameRating != null ? String(stats.avgGameRating) : '—'} sub="avg game rating" />
        <Tile
          label="Blunders / game"
          value={stats.blundersPerGame != null ? stats.blundersPerGame.toFixed(1) : '—'}
          sub={stats.mistakesPerGame != null ? `${stats.mistakesPerGame.toFixed(1)} mistakes` : undefined}
        />
      </div>

      {stats.analyzed === 0 ? (
        <Card className="p-4 text-sm text-muted">
          Analyze some games (open one, or use the button above) to see accuracy trends, mistakes and missed wins.
        </Card>
      ) : (
        <>
          <Card className="p-4">
            <h2 className="mb-1 text-sm font-semibold">Accuracy over time</h2>
            <p className="mb-3 text-xs text-muted">
              Each dot is a game (<Dot c={OUTCOME_COLOR.win} /> win <Dot c={OUTCOME_COLOR.loss} /> loss{' '}
              <Dot c={OUTCOME_COLOR.draw} /> draw). The line is your average over the last 5. Tap a dot to open the game.
            </p>
            <AccuracyChart
              points={stats.timeline}
              onSelect={(id) => {
                const g = games.find((x) => x.id === id)
                if (g) onOpenGame(g)
              }}
            />
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="mb-3 text-sm font-semibold">Your moves</h2>
              <MoveTypes stats={stats} />
            </Card>
            <Card className="flex flex-col gap-2 p-4">
              <h2 className="text-sm font-semibold">Missed wins</h2>
              <p className="text-3xl font-bold text-blunder">{stats.missedWins}</p>
              <p className="text-sm text-muted">
                Times you were clearly winning (about +3 or a forced mate) and a single move threw it away
                {stats.missedWinsPerGame != null && ` · ${stats.missedWinsPerGame.toFixed(2)} per game`}. Open a game and check
                its Key moments to find them.
              </p>
            </Card>
          </div>
        </>
      )}

      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold">By time control</h2>
        <GroupTable rows={stats.byTimeClass} renderKey={(r) => <span className="capitalize">{r.key}</span>} />
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold">Your openings</h2>
        <GroupTable
          rows={stats.openings}
          renderKey={(r) => (
            <span className="flex min-w-0 items-center gap-2">
              <span
                title={`As ${'color' in r ? r.color : ''}`}
                className={`size-3 shrink-0 rounded-sm border border-border ${'color' in r && r.color === 'white' ? 'bg-zinc-100' : 'bg-zinc-800'}`}
              />
              <span className="truncate" title={r.key}>
                {r.key}
              </span>
            </span>
          )}
        />
      </Card>
    </div>
  )
}

/** Deeper searches take longer, roughly 1.5× per extra ply around depth 16. */
function depthFactor(depth: number) {
  return Math.pow(1.5, depth - 16)
}

function scorePct(r: Record3, games: number) {
  return games ? ((r.wins + r.draws / 2) / games) * 100 : 0
}
const pct = (x: number) => `${Math.round(x)}%`
const recordText = (r: Record3) => `${r.wins}-${r.losses}-${r.draws}`

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-border bg-surface ${className}`}>{children}</div>
}

function Dot({ c }: { c: string }) {
  return <span className="inline-block size-2 rounded-full align-middle" style={{ background: c }} />
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="flex flex-col gap-0.5 p-3">
      <span className="text-xs text-muted">{label}</span>
      <span className="text-2xl font-bold tabular-nums">{value}</span>
      {sub && <span className="text-xs text-muted">{sub}</span>}
    </Card>
  )
}

function AccuracyChart({ points, onSelect }: { points: TimelinePoint[]; onSelect: (id: string) => void }) {
  const data = points.map((p, i) => ({ ...p, i }))
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <LineChart
          data={data}
          margin={{ top: 8, right: 8, bottom: 0, left: -20 }}
          className="cursor-pointer"
          // Click/tap anywhere: open the game nearest to that spot (easier than hitting a 5px dot).
          onClick={(state) => {
            if (state.activeTooltipIndex != null) {
              const p = data[Number(state.activeTooltipIndex)]
              if (p) onSelect(p.id)
            }
          }}
        >
          <CartesianGrid stroke="#2f333b" vertical={false} />
          <XAxis
            dataKey="i"
            type="number"
            domain={[0, Math.max(1, data.length - 1)]}
            tickFormatter={(i) => (data[i] ? dateFmt.format(data[i].date) : '')}
            stroke="#8b919c"
            fontSize={11}
            allowDecimals={false}
          />
          <YAxis domain={[0, 100]} stroke="#8b919c" fontSize={11} ticks={[0, 25, 50, 75, 100]} />
          <Tooltip
            cursor={{ stroke: '#a1a1aa' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const p = payload[0].payload as (typeof data)[number]
              return (
                <div className="rounded-md border border-border bg-surface-2 px-2.5 py-1.5 text-xs">
                  <p className="font-semibold">
                    vs {p.opponent} · <span style={{ color: OUTCOME_COLOR[p.outcome] }}>{p.outcome}</span>
                  </p>
                  <p className="text-muted">{dateFmt.format(p.date)}</p>
                  <p>
                    Accuracy {p.accuracy.toFixed(1)}
                    {p.gameRating != null && ` · played like ${p.gameRating}`}
                  </p>
                </div>
              )
            }}
          />
          <Line dataKey="trend" stroke="#81b64c" strokeWidth={2} dot={false} isAnimationActive={false} />
          <Line
            dataKey="accuracy"
            stroke="transparent"
            isAnimationActive={false}
            dot={(props) => {
              const { cx, cy, payload, index } = props as { cx: number; cy: number; payload: (typeof data)[number]; index: number }
              // A bigger invisible circle around each dot makes it easy to tap on a phone.
              // pointerup, not click: Recharts re-renders the dots mid-tap, which sends the click to the <svg>.
              return (
                <g key={index} className="cursor-pointer" onPointerUp={() => onSelect(payload.id)}>
                  <circle cx={cx} cy={cy} r={14} fill="transparent" />
                  <circle cx={cx} cy={cy} r={5} fill={OUTCOME_COLOR[payload.outcome]} stroke="#121316" strokeWidth={1.5} />
                </g>
              )
            }}
            // No hover dot: swapping elements mid-tap would swallow the click on phones.
            activeDot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

function MoveTypes({ stats }: { stats: Stats }) {
  const total = CLASSIFICATIONS.reduce((s, c) => s + stats.moveTypes[c], 0) || 1
  return (
    <div className="flex flex-col gap-1.5">
      {CLASSIFICATIONS.map((c) => {
        const share = (stats.moveTypes[c] / total) * 100
        return (
          <div key={c} className="grid grid-cols-[7.5rem_1fr_3.5rem] items-center gap-2 text-sm">
            <span className="flex items-center gap-2">
              <ClassificationBadge value={c} />
              <span style={{ color: CLASSIFICATION_INFO[c].color }}>{CLASSIFICATION_INFO[c].label}</span>
            </span>
            <span className="h-2 overflow-hidden rounded-full bg-surface-2">
              <span className="block h-full rounded-full" style={{ width: `${share}%`, background: CLASSIFICATION_INFO[c].color }} />
            </span>
            <span className="text-right tabular-nums text-muted">{share.toFixed(1)}%</span>
          </div>
        )
      })}
    </div>
  )
}

function GroupTable<T extends GroupStats>({ rows, renderKey }: { rows: T[]; renderKey: (r: T) => React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="pb-2 font-normal" />
            <th className="pb-2 text-right font-normal">Games</th>
            <th className="pb-2 pl-3 text-right font-normal">W-L-D</th>
            <th className="pb-2 pl-3 text-right font-normal">Score</th>
            <th className="pb-2 pl-3 text-right font-normal">Accuracy</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={'color' in r ? `${String(r.color)}|${r.key}` : r.key}>
              <td className="max-w-0 py-1.5 pr-2 sm:max-w-none">{renderKey(r)}</td>
              <td className="py-1.5 text-right tabular-nums">{r.games}</td>
              <td className="py-1.5 pl-3 text-right tabular-nums whitespace-nowrap">{recordText(r)}</td>
              <td
                className="py-1.5 pl-3 text-right tabular-nums"
                style={{ color: r.scorePct >= 60 ? OUTCOME_COLOR.win : r.scorePct <= 40 ? OUTCOME_COLOR.loss : undefined }}
              >
                {pct(r.scorePct)}
              </td>
              <td className="py-1.5 pl-3 text-right tabular-nums text-muted">
                {r.avgAccuracy != null ? r.avgAccuracy.toFixed(1) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
