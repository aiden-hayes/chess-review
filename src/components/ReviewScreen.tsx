import { Chess, type Square } from 'chess.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Chessboard, defaultArrowOptions } from 'react-chessboard'
import { DEPTH_OPTIONS } from '../analysis/config'
import { readSavedDepth, saveDepth } from '../analysis/depthSetting'
import { analyzeMove, buildReview, keyMoments, uciLineToSan, type MoveInput } from '../analysis/review'
import type { MoveAnalysis } from '../analysis/types'
import { materialBalance, type MaterialSide } from '../chess/material'
import { parseGame } from '../chess/parseGame'
import type { PositionEval } from '../engine/types'
import { useAnalysis, type AnalysisState } from '../hooks/useAnalysis'
import { useLiveEvals } from '../hooks/useLiveEvals'
import { useKeyboardNavigation, type NavActions } from '../hooks/usePlyNavigation'
import { playSound, setSoundEnabled, soundEnabled, soundForSan } from '../sound/sounds'
import { deleteAnalysis } from '../storage/cache'
import type { Color, GameSummary } from '../types'
import { CapturedPieces } from './CapturedPieces'
import { ClassificationBadge } from './ClassificationBadge'
import { CLASSIFICATION_INFO } from './classificationInfo'
import { EvalBar } from './EvalBar'
import { EvalGraph } from './EvalGraph'
import { ExplorePanel } from './ExplorePanel'
import { KeyMoments } from './KeyMoments'
import { MoveDetails } from './MoveDetails'
import { MoveList } from './MoveList'
import { MoveStrip } from './MoveStrip'
import { DEFAULT_THEME, themeForUser } from './boardTheme'
import { ReviewSummary } from './ReviewSummary'

// Deep green reads clearly on both the light and the green board squares.
const BEST_ARROW_COLOR = '#15781b'

// Slimmer best-move arrow that starts at the base of the piece and stops just
// short of the target square's center, so it doesn't hide either piece.
const ARROW_OPTIONS = {
  ...defaultArrowOptions,
  arrowWidthDenominator: 7, // 1/7 of a square wide (default 1/5)
  arrowStartOffset: 0.3, // start near the base of the piece, not its center
  arrowLengthReducerDenominator: 5, // stop the head a bit before the center
  opacity: 0.8,
}

interface Props {
  game: GameSummary
  onBack: () => void
}

/** A move you made yourself while exploring (not part of the game). */
interface ExploreMove extends MoveInput {
  from: string
  to: string
}

/** Explore mode: you've taken over the board at `branchPly` and played `moves`. */
interface ExploreState {
  branchPly: number
  moves: ExploreMove[]
}

export function ReviewScreen({ game, onBack }: Props) {
  const parsed = useMemo(() => parseGame(game.pgn), [game.pgn])
  const lastPly = parsed.moves.length
  const [ply, setPlyRaw] = useState(0)

  const [depth, setDepthRaw] = useState(readSavedDepth)
  const [runId, setRunId] = useState(0)
  const analysis = useAnalysis(game.id, parsed.positions, depth, runId)

  // Classification is pure and fast, so we rebuild it from the raw evals.
  const review = useMemo(
    () => (analysis.status === 'done' ? buildReview(parsed, analysis.raw) : null),
    [analysis, parsed],
  )

  // ───────────── Explore mode ─────────────
  const [explore, setExplore] = useState<ExploreState | null>(null)
  const [selected, setSelected] = useState<string | null>(null) // tap-to-move: the square you picked up

  /** Go to a ply of the actual game. Always leaves explore mode. */
  function goToPly(p: number) {
    setExplore(null)
    setSelected(null)
    setPlyRaw(Math.max(0, Math.min(lastPly, p)))
  }

  // What each navigation action means. While exploring:
  //   next  → leave the variation and continue the real game from where you branched
  //   prev  → take back your last explored move (back to the game when none are left)
  const nav: NavActions = {
    next: () => goToPly(explore ? explore.branchPly + 1 : ply + 1),
    prev: () => {
      if (!explore) return goToPly(ply - 1)
      setSelected(null)
      setExplore(explore.moves.length > 1 ? { ...explore, moves: explore.moves.slice(0, -1) } : null)
    },
    start: () => goToPly(0),
    end: () => goToPly(lastPly),
  }
  useKeyboardNavigation(nav)

  const exploreLast = explore?.moves.at(-1) ?? null

  // Move sounds: whenever the position on the board changes, play the sound of
  // the move that led to it (capture, check, castle...). Skipped on first render.
  const [soundOn, setSoundOn] = useState(soundEnabled)
  const displayedMove = exploreLast ?? parsed.moves[ply - 1] ?? null
  const shownFenRef = useRef<string | null>(null)
  const displayedFen = exploreLast ? exploreLast.fenAfter : parsed.positions[ply]
  useEffect(() => {
    const prev = shownFenRef.current
    shownFenRef.current = displayedFen
    if (prev === null || prev === displayedFen) return
    playSound(displayedMove ? soundForSan(displayedMove.san) : 'move')
  }, [displayedFen, displayedMove])
  function toggleSound() {
    setSoundEnabled(!soundOn)
    setSoundOn(!soundOn)
  }
  /** The position on the board right now. */
  const boardFen = exploreLast ? exploreLast.fenAfter : parsed.positions[ply]
  const sideToMove = boardFen.split(' ')[1] === 'w' ? 'w' : 'b'

  // Engine evals for the variation: every position along it, current one first.
  const exploreFens = explore ? explore.moves.map((m) => m.fenAfter) : []
  const branchFen = explore ? parsed.positions[explore.branchPly] : null
  const liveEval = useLiveEvals(
    // The branch position is already analyzed if the game review is done.
    review ? exploreFens : branchFen ? [branchFen, ...exploreFens] : [],
    explore ? boardFen : null,
    depth,
  )
  /** Eval of any position: the game analysis for game positions, the live engine otherwise. */
  const evalOf = (fen: string, gamePly?: number) =>
    gamePly !== undefined && review ? review.evals[gamePly] : liveEval(fen)

  /** Try to play from→to on the current board. Returns false if illegal. */
  function tryMove(from: string, to: string): boolean {
    const chess = new Chess(boardFen)
    let m
    try {
      m = chess.move({ from, to, promotion: 'q' }) // always promote to a queen (simplest UI)
    } catch {
      return false // illegal move
    }
    setSelected(null)

    // Playing the move that was actually played in the game just steps forward.
    if (!explore && parsed.moves[ply]?.uci === m.lan) {
      setPlyRaw(ply + 1)
      return true
    }

    const branchPly = explore?.branchPly ?? ply
    const moves = explore?.moves ?? []
    const move: ExploreMove = {
      ply: branchPly + moves.length + 1,
      color: m.color === 'w' ? 'white' : 'black',
      san: m.san,
      uci: m.lan,
      from: m.from,
      to: m.to,
      fenBefore: m.before,
      fenAfter: m.after,
    }
    setExplore({ branchPly, moves: [...moves, move] })
    return true
  }

  // Only the side to move can move. When someone grabs the other side's piece
  // (e.g. their own piece right after they moved), explain instead of silently
  // doing nothing.
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 3500)
    return () => clearTimeout(t)
  }, [notice])

  const turnName = sideToMove === 'w' ? 'White' : 'Black'
  const otherName = sideToMove === 'w' ? 'Black' : 'White'
  function explainWrongTurn() {
    setSelected(null)
    setNotice(`It's ${turnName}'s turn here. Press ◀ to go back and try a different move for ${otherName}.`)
  }

  /** Drag-and-drop. Returning false makes the piece snap back. */
  function onPieceDrop(pieceType: string, from: string, to: string | null): boolean {
    if (pieceType[0] !== sideToMove) {
      explainWrongTurn()
      return false
    }
    return !!to && tryMove(from, to)
  }

  /** Tap-to-move (phones): tap one of your pieces, then tap where it should go. */
  function onSquareClick(square: string, pieceType: string | null) {
    if (selected && selected !== square && tryMove(selected, square)) return
    const ownPiece = pieceType?.[0] === sideToMove
    if (pieceType && !ownPiece && !selected) explainWrongTurn()
    setSelected(ownPiece && selected !== square ? square : null)
  }

  // ───────────── Depth / re-analysis ─────────────
  function setDepth(d: number) {
    setDepthRaw(d)
    saveDepth(d)
  }

  async function reanalyze() {
    await deleteAnalysis(game.id, depth)
    setRunId((n) => n + 1)
  }

  // ───────────── What to draw on the board ─────────────
  // Board colors and pieces depend on whose games are being reviewed.
  const theme = themeForUser(game[game.userColor].username)
  const squareStyles: Record<string, React.CSSProperties> = {}
  let arrows: { startSquare: string; endSquare: string; color: string }[] = []
  let currentEval: PositionEval | null
  let exploreAnalysis: MoveAnalysis | null = null

  if (explore && exploreLast) {
    currentEval = liveEval(boardFen) ?? null
    const prevFen = exploreLast.fenBefore
    const before = explore.moves.length === 1 ? evalOf(prevFen, explore.branchPly) : liveEval(prevFen)
    if (before && currentEval) exploreAnalysis = analyzeMove(exploreLast, before, currentEval)

    squareStyles[exploreLast.from] = { backgroundColor: theme.lastMove }
    squareStyles[exploreLast.to] = {
      backgroundColor: theme.lastMove,
      ...(exploreAnalysis && {
        boxShadow: `inset 0 0 0 4px ${CLASSIFICATION_INFO[exploreAnalysis.classification].color}`,
      }),
    }
    // While exploring, always show the engine's best move in the current position.
    const best = currentEval?.bestMove
    if (best) arrows = [{ startSquare: best.slice(0, 2), endSquare: best.slice(2, 4), color: BEST_ARROW_COLOR }]
  } else {
    const lastMove = ply > 0 ? parsed.moves[ply - 1] : null
    const moveReview = review && ply > 0 ? review.moves[ply - 1] : null
    currentEval = review?.evals[ply] ?? null
    if (lastMove) {
      squareStyles[lastMove.from] = { backgroundColor: theme.lastMove }
      // Tint the destination square with the move's classification color.
      squareStyles[lastMove.to] = {
        backgroundColor: theme.lastMove,
        ...(moveReview && {
          boxShadow: `inset 0 0 0 4px ${CLASSIFICATION_INFO[moveReview.classification].color}`,
        }),
      }
    }
    // For any game move that wasn't Best, show the engine's choice as an arrow.
    const best = moveReview?.bestMoveUci
    if (best && moveReview.classification !== 'best' && moveReview.classification !== 'brilliant') {
      arrows = [{ startSquare: best.slice(0, 2), endSquare: best.slice(2, 4), color: BEST_ARROW_COLOR }]
    }
  }

  // Tap-to-move: highlight the picked-up piece and dot its legal destinations.
  if (selected) {
    squareStyles[selected] = { ...squareStyles[selected], backgroundColor: 'rgba(129, 182, 76, 0.55)' }
    for (const m of new Chess(boardFen).moves({ square: selected as Square, verbose: true })) {
      squareStyles[m.to] = {
        ...squareStyles[m.to],
        backgroundImage: m.captured
          ? 'radial-gradient(circle, transparent 58%, rgba(0,0,0,0.22) 60%)'
          : 'radial-gradient(circle, rgba(0,0,0,0.22) 22%, transparent 24%)',
      }
    }
  }

  // Check / checkmate: a red glow on the king in check, plus a small badge
  // ("+" for check, "#" for mate) drawn in the corner by the square renderer.
  const kingStatus = checkStatus(boardFen)
  if (kingStatus) {
    squareStyles[kingStatus.square] = {
      ...squareStyles[kingStatus.square],
      backgroundImage: 'radial-gradient(circle, rgba(239, 68, 68, 0.85) 0%, rgba(239, 68, 68, 0.35) 45%, transparent 70%)',
    }
  }

  // While the live engine is still thinking about a new position, keep showing
  // the previous position's eval so the bar doesn't jump back to 50/50.
  const previousEval = exploreAnalysis
    ? null
    : explore && exploreLast
      ? explore.moves.length === 1
        ? evalOf(exploreLast.fenBefore, explore.branchPly)
        : liveEval(exploreLast.fenBefore)
      : null
  const barScore = currentEval?.score ?? previousEval?.score ?? null

  const topColor = game.userColor === 'white' ? 'black' : 'white'
  const top = game[topColor]
  const bottom = game[game.userColor]
  const shownPly = explore ? explore.branchPly : ply
  const material = materialBalance(boardFen)
  const moments = useMemo(() => (review ? keyMoments(review.moves) : []), [review])

  const badge = (m: { ply: number }) => {
    const c = review?.moves[m.ply - 1].classification
    // Only badge the interesting ones so the list stays readable.
    return c && c !== 'best' && c !== 'excellent' && c !== 'good' ? <ClassificationBadge value={c} /> : null
  }

  const branchLabel = (p: number) =>
    p === 0 ? 'the start' : `${Math.ceil(p / 2)}${p % 2 === 1 ? '.' : '...'} ${parsed.moves[p - 1].san}`

  // Layout: on desktop (lg+) a two-column grid, board left and panel right.
  // The board column shrinks with the window height (384px ≈ header, player
  // rows, buttons and eval graph) so the board and the graph fit on screen together.
  // On phones both columns use `display: contents`, so their children become
  // one flat flex column, and `order-*` stacks them in a phone-friendly order:
  // board → this move's feedback → analysis status → graph → summary → info.
  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      <button onClick={onBack} className="self-start py-1 text-sm text-muted hover:text-white">
        ← Back to games
      </button>

      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,clamp(360px,calc(100dvh_-_384px),600px))_1fr] lg:gap-6">
        {/* ── Board column ── */}
        <div className="max-lg:contents lg:flex lg:flex-col lg:gap-2">
          <div className="max-lg:order-1 flex flex-col gap-2">
            <PlayerRow
              name={top.username}
              rating={top.rating}
              gameRating={review?.gameRating[topColor]}
              toMove={sideToMove === topColor[0]}
              color={topColor}
              material={material}
            />
            <div className="flex gap-2">
              <EvalBar score={barScore} orientation={game.userColor} />
              <div className={`relative min-w-0 flex-1 rounded-sm ${explore ? 'ring-2 ring-accent ring-offset-2 ring-offset-bg' : ''}`}>
                <Chessboard
                  options={{
                    id: 'review-board',
                    position: boardFen,
                    boardOrientation: game.userColor, // auto-flip to the user's side
                    // Take over at any point: drag (or tap) a piece to explore your own moves.
                    allowDragging: true,
                    // Any piece can be picked up; dropping the wrong side's piece explains whose turn it is.
                    onPieceDrop: ({ piece, sourceSquare, targetSquare }) => onPieceDrop(piece.pieceType, sourceSquare, targetSquare),
                    onSquareClick: ({ square, piece }) => onSquareClick(square, piece?.pieceType ?? null),
                    allowDrawingArrows: false,
                    arrows,
                    arrowOptions: ARROW_OPTIONS,
                    // Our own square renderer, so the check/mate badge can sit on the king's square.
                    squareRenderer: ({ square, children }) => (
                      <div style={{ position: 'relative', width: '100%', height: '100%', ...squareStyles[square] }}>
                        {children}
                        {kingStatus?.square === square && <CheckBadge mate={kingStatus.mate} />}
                      </div>
                    ),
                    squareStyles,
                    darkSquareStyle: { backgroundColor: theme.darkSquare },
                    lightSquareStyle: { backgroundColor: theme.lightSquare },
                    ...(theme !== DEFAULT_THEME && {
                      // Coordinates in the opposite square color, so they stay readable.
                      darkSquareNotationStyle: { color: theme.lightSquare },
                      lightSquareNotationStyle: { color: theme.darkSquare },
                    }),
                    ...(theme.pieces && { pieces: theme.pieces }),
                    animationDurationInMs: 200,
                  }}
                />
                {notice && (
                  <div
                    role="status"
                    className="pointer-events-none absolute inset-x-3 top-3 z-10 rounded-lg bg-zinc-900/95 px-3 py-2 text-center text-sm text-white shadow-lg"
                  >
                    {notice}
                  </div>
                )}
              </div>
            </div>
            <PlayerRow
              name={bottom.username}
              rating={bottom.rating}
              gameRating={review?.gameRating[game.userColor]}
              toMove={sideToMove === game.userColor[0]}
              color={game.userColor}
              material={material}
            />
            <div className="pl-8 lg:hidden">
              <MoveStrip moves={parsed.moves} ply={shownPly} onSelect={goToPly} renderBadge={badge} />
            </div>
            <NavButtons ply={shownPly} last={lastPly} exploring={!!explore} nav={nav} soundOn={soundOn} onToggleSound={toggleSound} />
          </div>
          {review && (
            <div className="max-lg:order-4">
              <EvalGraph review={review} ply={shownPly} onSelect={goToPly} />
            </div>
          )}
        </div>

        {/* ── Side panel ── */}
        <aside className="max-lg:contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          <div className="max-lg:order-3">
            <AnalysisStatus analysis={analysis} depth={depth} onDepthChange={setDepth} onReanalyze={reanalyze} />
          </div>

          {explore ? (
            <Card className="max-lg:order-2 border-accent/50 p-4">
              <ExplorePanel
                branchLabel={branchLabel(explore.branchPly)}
                line={explore.moves}
                lastMove={exploreAnalysis}
                current={currentEval}
                bestNowSan={currentEval ? uciLineToSan(boardFen, currentEval.pv.slice(0, 6)) : []}
                onExit={() => goToPly(explore.branchPly)}
              />
            </Card>
          ) : (
            review && (
              <Card className="max-lg:order-2 p-4">
                <MoveDetails move={ply > 0 ? review.moves[ply - 1] : null} evalAfter={currentEval} />
                <p className="mt-2 text-xs text-muted">
                  {turnName} to move. Drag or tap a {turnName.toLowerCase()} piece to try your own move.
                </p>
              </Card>
            )
          )}

          {review && (
            <Card className="max-lg:order-2 p-3">
              <KeyMoments moments={moments} ply={shownPly} userColor={game.userColor} onSelect={goToPly} />
            </Card>
          )}

          {/* Full move list on desktop; phones use the MoveStrip under the board. */}
          <Card className="max-h-[420px] overflow-y-auto p-2 max-lg:hidden">
            <MoveList moves={parsed.moves} ply={shownPly} onSelect={goToPly} renderBadge={badge} />
          </Card>

          {review && (
            <Card className="max-lg:order-5 p-4">
              <ReviewSummary review={review} game={game} />
            </Card>
          )}

          <Card className="max-lg:order-6 p-4">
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

function PlayerRow({
  name,
  rating,
  gameRating,
  toMove,
  color,
  material,
}: {
  name: string
  rating: number
  gameRating?: number | null
  /** True if it's this player's turn in the position on the board. */
  toMove: boolean
  color: Color
  /** Captured pieces and material lead for the position on the board. */
  material: Record<Color, MaterialSide>
}) {
  return (
    <div className="flex items-center gap-2 pl-8 text-sm">
      <div className="flex min-w-0 flex-col">
        <div className="flex items-center gap-2">
          <span className="truncate font-semibold">{name}</span>
          <span className="text-muted">({rating})</span>
          {toMove && (
            <span className="flex shrink-0 items-center gap-1 text-xs text-accent">
              <span className="size-2 rounded-full bg-accent" /> to move
            </span>
          )}
        </div>
        {/* Fixed height so the board doesn't jump when the first piece is captured. */}
        <div className="h-[18px]">
          <CapturedPieces side={material[color]} capturedColor={color === 'white' ? 'black' : 'white'} />
        </div>
      </div>
      {gameRating != null && (
        <span
          title="Estimated rating for how this player played this game"
          className="ml-auto shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-xs text-zinc-300"
        >
          Played like <span className="font-semibold text-white">{gameRating}</span>
        </span>
      )}
    </div>
  )
}

function NavButtons({
  ply,
  last,
  exploring,
  nav,
  soundOn,
  onToggleSound,
}: {
  ply: number
  last: number
  exploring: boolean
  nav: NavActions
  soundOn: boolean
  onToggleSound: () => void
}) {
  const btn = 'flex-1 rounded-lg bg-surface-2 py-2.5 text-lg hover:bg-border active:bg-border disabled:opacity-40'
  return (
    <div className="flex gap-2 pl-8">
      <button className={btn} onClick={nav.start} disabled={ply === 0 && !exploring} aria-label="Start">⏮</button>
      <button className={btn} onClick={nav.prev} disabled={ply === 0 && !exploring} aria-label="Previous move">◀</button>
      <button className={btn} onClick={nav.next} disabled={ply === last} aria-label="Next move">▶</button>
      <button className={btn} onClick={nav.end} disabled={ply === last && !exploring} aria-label="End">⏭</button>
      <button
        className="w-11 shrink-0 rounded-lg bg-surface-2 text-base hover:bg-border"
        onClick={onToggleSound}
        aria-label={soundOn ? 'Turn move sounds off' : 'Turn move sounds on'}
        aria-pressed={soundOn}
        title={soundOn ? 'Sound on' : 'Sound off'}
      >
        {soundOn ? '🔊' : '🔇'}
      </button>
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

/** If the side to move is in check, which square its king is on and whether it's mate. */
function checkStatus(fen: string): { square: string; mate: boolean } | null {
  const chess = new Chess(fen)
  if (!chess.inCheck()) return null
  const square = chess.findPiece({ type: 'k', color: chess.turn() })[0]
  return square ? { square, mate: chess.isCheckmate() } : null
}

/** Little round badge in the corner of the king's square: "+" for check, "#" for checkmate. */
function CheckBadge({ mate }: { mate: boolean }) {
  return (
    <span
      title={mate ? 'Checkmate' : 'Check'}
      aria-label={mate ? 'Checkmate' : 'Check'}
      className={`pointer-events-none absolute top-[2%] right-[2%] z-20 flex size-[38%] max-h-6 max-w-6 items-center justify-center rounded-full font-bold leading-none text-white shadow ring-2 ring-zinc-900 ${
        mate ? 'bg-red-600 text-[clamp(10px,2.5vw,14px)]' : 'bg-orange-500 text-[clamp(11px,2.8vw,16px)]'
      }`}
    >
      {mate ? '#' : '+'}
    </span>
  )
}
