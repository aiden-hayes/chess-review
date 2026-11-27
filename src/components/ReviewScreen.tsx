import { useMemo, useRef, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { DEFAULT_DEPTH, DEPTH_OPTIONS } from '../analysis/config'
import { buildReview } from '../analysis/review'
import { parseGame } from '../chess/parseGame'
import { useAnalysis, type AnalysisState } from '../hooks/useAnalysis'
import { usePlyNavigation } from '../hooks/usePlyNavigation'
import { deleteAnalysis } from '../storage/cache'
import type { GameSummary } from '../types'
import { ClassificationBadge } from './ClassificationBadge'
import { CLASSIFICATION_INFO } from './classificationInfo'
import { EvalBar } from './EvalBar'
import { EvalGraph } from './EvalGraph'
import { MoveDetails } from './MoveDetails'
import { MoveList } from './MoveList'
import { MoveStrip } from './MoveStrip'
import { ReviewSummary } from './ReviewSummary'

const DEPTH_KEY = 'chess-review:depth'
const LAST_MOVE_COLOR = 'rgba(255, 214, 79, 0.45)'
const BEST_ARROW_COLOR = 'rgba(129, 182, 76, 0.85)'

function readDepth(): number {
  try {
    const d = Number(localStorage.getItem(DEPTH_KEY))
    return (DEPTH_OPTIONS as readonly number[]).includes(d) ? d : DEFAULT_DEPTH
  } catch {
    return DEFAULT_DEPTH
  }
}

interface Props {
  game: GameSummary
  onBack: () => void
}

export function ReviewScreen({ game, onBack }: Props) {
  const parsed = useMemo(() => parseGame(game.pgn), [game.pgn])
  const { ply, setPly } = usePlyNavigation(parsed.moves.length)

  const [depth, setDepthRaw] = useState(readDepth)
  const [runId, setRunId] = useState(0)
  const analysis = useAnalysis(game.id, parsed.positions, depth, runId)

  // Classification is pure and fast, so we rebuild it from the raw evals.
  const review = useMemo(
    () => (analysis.status === 'done' ? buildReview(parsed, analysis.raw) : null),
    [analysis, parsed],
  )

  function setDepth(d: number) {
    setDepthRaw(d)
    try {
      localStorage.setItem(DEPTH_KEY, String(d))
    } catch {
      /* ignore */
    }
  }

  async function reanalyze() {
    await deleteAnalysis(game.id, depth)
    setRunId((n) => n + 1)
  }

  // ----- What to draw on the board for the current ply -----
  const lastMove = ply > 0 ? parsed.moves[ply - 1] : null
  const moveReview = review && ply > 0 ? review.moves[ply - 1] : null
  const currentEval = review?.evals[ply] ?? null

  const squareStyles: Record<string, React.CSSProperties> = {}
  if (lastMove) {
    squareStyles[lastMove.from] = { backgroundColor: LAST_MOVE_COLOR }
    // Tint the destination square with the move's classification color.
    squareStyles[lastMove.to] = {
      backgroundColor: LAST_MOVE_COLOR,
      ...(moveReview && {
        boxShadow: `inset 0 0 0 4px ${CLASSIFICATION_INFO[moveReview.classification].color}`,
      }),
    }
  }

  // For any move that wasn't Best, show the engine's choice as an arrow.
  const showBestArrow =
    moveReview?.bestMoveUci && moveReview.classification !== 'best' && moveReview.classification !== 'brilliant'
  const arrows = showBestArrow
    ? [{ startSquare: moveReview.bestMoveUci!.slice(0, 2), endSquare: moveReview.bestMoveUci!.slice(2, 4), color: BEST_ARROW_COLOR }]
    : []

  const top = game.userColor === 'white' ? game.black : game.white
  const bottom = game[game.userColor]

  const badge = (m: { ply: number }) => {
    const c = review?.moves[m.ply - 1].classification
    // Only badge the interesting ones so the list stays readable.
    return c && c !== 'best' && c !== 'excellent' && c !== 'good' ? <ClassificationBadge value={c} /> : null
  }

  // Swipe left/right on the board to step through moves (phones).
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (e: React.TouchEvent) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current
    touchStart.current = null
    if (!start) return
    const dx = e.changedTouches[0].clientX - start.x
    const dy = e.changedTouches[0].clientY - start.y
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) setPly(dx < 0 ? ply + 1 : ply - 1)
  }

  // Layout: on desktop (lg+) a two-column grid, board left and panel right.
  // On phones both columns use `display: contents`, so their children become
  // one flat flex column, and `order-*` stacks them in a phone-friendly order:
  // board → this move's feedback → analysis status → graph → summary → info.
  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      <button onClick={onBack} className="self-start py-1 text-sm text-muted hover:text-white">
        ← Back to games
      </button>

      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,600px)_1fr] lg:gap-6">
        {/* ── Board column ── */}
        <div className="max-lg:contents lg:flex lg:flex-col lg:gap-2">
          <div className="order-1 flex flex-col gap-2">
            <PlayerRow name={top.username} rating={top.rating} />
            <div className="flex gap-2" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
              <EvalBar score={currentEval?.score ?? null} orientation={game.userColor} />
              <div className="relative min-w-0 flex-1">
                <Chessboard
                  options={{
                    id: 'review-board',
                    position: parsed.positions[ply],
                    boardOrientation: game.userColor, // auto-flip to the user's side
                    allowDragging: false,
                    allowDrawingArrows: false,
                    arrows,
                    squareStyles,
                    darkSquareStyle: { backgroundColor: '#739552' },
                    lightSquareStyle: { backgroundColor: '#ebecd0' },
                    animationDurationInMs: 150,
                  }}
                />
              </div>
            </div>
            <PlayerRow name={bottom.username} rating={bottom.rating} />
            <div className="pl-8 lg:hidden">
              <MoveStrip moves={parsed.moves} ply={ply} onSelect={setPly} renderBadge={badge} />
            </div>
            <NavButtons ply={ply} last={parsed.moves.length} setPly={setPly} />
          </div>
          {review && (
            <div className="order-4">
              <EvalGraph review={review} ply={ply} onSelect={setPly} />
            </div>
          )}
        </div>

        {/* ── Side panel ── */}
        <aside className="max-lg:contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          <div className="order-3">
            <AnalysisStatus analysis={analysis} depth={depth} onDepthChange={setDepth} onReanalyze={reanalyze} />
          </div>

          {review && (
            <Card className="order-2 p-4">
              <MoveDetails move={moveReview} evalAfter={currentEval} />
            </Card>
          )}

          {/* Full move list on desktop; phones use the MoveStrip under the board. */}
          <Card className="max-h-[420px] overflow-y-auto p-2 max-lg:hidden">
            <MoveList moves={parsed.moves} ply={ply} onSelect={setPly} renderBadge={badge} />
          </Card>

          {review && (
            <Card className="order-5 p-4">
              <ReviewSummary review={review} game={game} />
            </Card>
          )}

          <Card className="order-6 p-4">
            <p className="text-sm text-muted">
              {game.timeControl} <span className="capitalize">{game.timeClass}</span> ·{' '}
              {game.opening ?? 'Unknown opening'}
            </p>
            <a href={game.id} target="_blank" rel="noreferrer" className="text-xs text-muted underline">
              View on chess.com
            </a>
          </Card>
        </aside>
      </div>
    </div>
  )
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-border bg-surface ${className}`}>{children}</div>
}

function PlayerRow({ name, rating }: { name: string; rating: number }) {
  return (
    <div className="flex items-center gap-2 pl-8 text-sm">
      <span className="font-semibold">{name}</span>
      <span className="text-muted">({rating})</span>
    </div>
  )
}

function NavButtons({ ply, last, setPly }: { ply: number; last: number; setPly: (p: number) => void }) {
  const btn = 'flex-1 rounded-lg bg-surface-2 py-2.5 text-lg hover:bg-border active:bg-border disabled:opacity-40'
  return (
    <div className="flex gap-2 pl-8">
      <button className={btn} onClick={() => setPly(0)} disabled={ply === 0} aria-label="Start">⏮</button>
      <button className={btn} onClick={() => setPly(ply - 1)} disabled={ply === 0} aria-label="Previous move">◀</button>
      <button className={btn} onClick={() => setPly(ply + 1)} disabled={ply === last} aria-label="Next move">▶</button>
      <button className={btn} onClick={() => setPly(last)} disabled={ply === last} aria-label="End">⏭</button>
    </div>
  )
}

function AnalysisStatus({
  analysis,
  depth,
  onDepthChange,
  onReanalyze,
}: {
  analysis: AnalysisState
  depth: number
  onDepthChange: (d: number) => void
  onReanalyze: () => void
}) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">Game Review</span>
        <div className="flex items-center gap-3">
          {analysis.status === 'done' && (
            <button onClick={onReanalyze} className="text-xs text-muted underline hover:text-white">
              Re-analyze
            </button>
          )}
          <label className="flex items-center gap-2 text-sm text-muted">
            Depth
            <select
              value={depth}
              onChange={(e) => onDepthChange(Number(e.target.value))}
              className="rounded-md border border-border bg-surface-2 px-2 py-1 text-white"
            >
              {DEPTH_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {analysis.status === 'loading' && <p className="text-xs text-muted">Checking cache…</p>}
      {analysis.status === 'running' && (
        <div>
          <div className="mb-1 flex justify-between text-xs text-muted">
            <span>Analyzing with Stockfish…</span>
            <span className="tabular-nums">
              {analysis.done}/{analysis.total} positions
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full bg-accent transition-[width] duration-200"
              style={{ width: `${(analysis.done / analysis.total) * 100}%` }}
            />
          </div>
        </div>
      )}
      {analysis.status === 'done' && (
        <p className="text-xs text-muted">
          {analysis.fromCache ? 'Loaded from cache' : 'Analysis complete'} · Stockfish 19 (lite) at depth {analysis.raw.depth}
        </p>
      )}
      {analysis.status === 'error' && <p className="text-sm text-blunder">{analysis.message}</p>}
    </Card>
  )
}
