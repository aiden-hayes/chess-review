import { Chess, type Square } from 'chess.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Chessboard, defaultArrowOptions } from 'react-chessboard'
import { analyzeMove, buildReview, keyMoments, uciLineToSan, type MoveInput } from '../analysis/review'
import type { MoveAnalysis } from '../analysis/types'
import { materialBalance, type MaterialSide } from '../chess/material'
import { formatSpent, moveTimes } from '../chess/clocks'
import { parseGame } from '../chess/parseGame'
import type { PositionEval } from '../engine/types'
import { useAnalysis, type AnalysisState } from '../hooks/useAnalysis'
import { useLiveEvals } from '../hooks/useLiveEvals'
import { useKeyboardNavigation, type NavActions } from '../hooks/usePlyNavigation'
import { playSound, setSoundEnabled, soundEnabled, soundForSan } from '../sound/sounds'
import { useSettings } from '../settings/settings'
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
import { AccuracyCard, ReviewSummary } from './ReviewSummary'
import { SettingsPanel } from './SettingsPanel'
import { formatScore } from '../analysis/winProbability'

// Deep green reads clearly on both the light and the green board squares.
const BEST_ARROW_COLOR = '#15781b'
/** Suggestion arrow (best move in the current position) and threat arrow. */
const SUGGESTION_ARROW_COLOR = '#2f6fd6'
const THREAT_ARROW_COLOR = '#d23c3c'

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
  /** Back to the game list (the search results). */
  onBack: () => void
  /** Back to the landing page. */
  onHome: () => void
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

export function ReviewScreen({ game, onBack, onHome }: Props) {
  const settings = useSettings()
  const parsed = useMemo(() => parseGame(game.pgn), [game.pgn])
  const lastPly = parsed.moves.length
  const [ply, setPlyRaw] = useState(0)
  /** Seconds spent per ply, from the PGN's clock comments (null if unavailable). */
  const times = useMemo(() => moveTimes(game.pgn, lastPly), [game.pgn, lastPly])

  const depth = settings.reviewDepth
  const [runId, setRunId] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const orientation: Color = flipped ? (game.userColor === 'white' ? 'black' : 'white') : game.userColor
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

  // ───────────── Autoplay ─────────────
  // Steps through the game on a timer (Settings → Review → Delay between moves).
  const [playRequested, setPlaying] = useState(false)
  // Stops by itself at the last move or when you try your own move.
  const playing = playRequested && !explore && ply < lastPly
  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => setPlyRaw((p) => Math.min(lastPly, p + 1)), settings.autoplayDelay)
    return () => clearTimeout(t)
  }, [playing, ply, explore, lastPly, settings.autoplayDelay])
  function toggleAutoplay() {
    if (playing) return setPlaying(false)
    if (explore) goToPly(explore.branchPly)
    else if (ply >= lastPly) setPlyRaw(0) // at the end: start over
    setPlaying(true)
  }

  useKeyboardNavigation(
    { ...nav, toggleAutoplay, flip: () => setFlipped((f) => !f) },
    settings.hotkeys && !settingsOpen,
  )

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

  // Live engine (Settings → Engine → Analysis): the position on the board
  // first, then every position along an explored variation, then the threat check.
  const exploreFens = explore ? explore.moves.map((m) => m.fenAfter) : []
  const branchFen = explore ? parsed.positions[explore.branchPly] : null
  const threatFen = settings.showThreats ? nullMoveFen(boardFen) : null
  const liveEval = useLiveEvals(
    [
      // The branch position is already analyzed if the game review is done.
      ...(review ? exploreFens : branchFen ? [branchFen, ...exploreFens] : []),
      ...(threatFen ? [threatFen] : []),
    ],
    boardFen,
    {
      enabled: settings.engine !== 'off',
      variant: settings.engine === 'full' ? 'full' : 'lite',
      threads: settings.threads,
      depth: settings.maxTime ? 30 : depth,
      movetime: settings.maxTime * 1000,
      multipv: settings.lines,
    },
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

  // ───────────── Re-analysis ─────────────
  async function reanalyze() {
    await deleteAnalysis(game.id, depth)
    setRunId((n) => n + 1)
  }

  // ───────────── What to draw on the board ─────────────
  // Board colors and pieces depend on whose games are being reviewed (or Settings → Board).
  const theme = themeForUser(game[game.userColor].username, settings.boardTheme)
  const squareStyles: Record<string, React.CSSProperties> = {}
  let arrows: { startSquare: string; endSquare: string; color: string }[] = []
  /** Classification icon drawn in the corner of the last move's square. */
  let boardBadge: { square: string; classification: MoveAnalysis['classification'] } | null = null
  let currentEval: PositionEval | null
  let exploreAnalysis: MoveAnalysis | null = null

  if (explore && exploreLast) {
    currentEval = liveEval(boardFen) ?? null
    const prevFen = exploreLast.fenBefore
    const before = explore.moves.length === 1 ? evalOf(prevFen, explore.branchPly) : liveEval(prevFen)
    if (before && currentEval) exploreAnalysis = analyzeMove(exploreLast, before, currentEval)

    squareStyles[exploreLast.from] = { backgroundColor: theme.lastMove }
    squareStyles[exploreLast.to] = { backgroundColor: theme.lastMove }
    if (exploreAnalysis) boardBadge = { square: exploreLast.to, classification: exploreAnalysis.classification }
    // While exploring, show the engine's best move in the current position.
    const best = currentEval?.bestMove
    if (best && (settings.bestMoveArrow || settings.suggestionArrow)) arrows = [arrowFor(best, BEST_ARROW_COLOR)]
  } else {
    const lastMove = ply > 0 ? parsed.moves[ply - 1] : null
    const moveReview = review && ply > 0 ? review.moves[ply - 1] : null
    // Before the review finishes, the live engine can still fill the eval bar.
    currentEval = review?.evals[ply] ?? liveEval(boardFen) ?? null
    if (lastMove) {
      squareStyles[lastMove.from] = { backgroundColor: theme.lastMove }
      squareStyles[lastMove.to] = { backgroundColor: theme.lastMove }
      if (moveReview) boardBadge = { square: lastMove.to, classification: moveReview.classification }
    }
    // For any game move that wasn't Best, show the engine's choice as an arrow.
    const best = moveReview?.bestMoveUci
    if (settings.bestMoveArrow && best && !['best', 'brilliant', 'tricky'].includes(moveReview.classification)) {
      arrows = [arrowFor(best, BEST_ARROW_COLOR)]
    }
    // Suggestion arrow: what to play now, in the position on the board.
    const suggestion = (currentEval ?? liveEval(boardFen))?.bestMove
    if (settings.suggestionArrow && suggestion && !arrows.some((a) => a.startSquare + a.endSquare === suggestion.slice(0, 4))) {
      arrows = [...arrows, arrowFor(suggestion, SUGGESTION_ARROW_COLOR)]
    }
  }

  // Threats: the opponent's best move if they could move again right now.
  const threat = threatFen ? liveEval(threatFen)?.bestMove : null
  if (threat) arrows = [...arrows, arrowFor(threat, THREAT_ARROW_COLOR)]
  if (!settings.classificationOnBoard) boardBadge = null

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

  // Each player's name sits on their side of the board (follows Flip board).
  const topColor: Color = orientation === 'white' ? 'black' : 'white'
  const shownPly = explore ? explore.branchPly : ply
  const material = materialBalance(boardFen)
  // Settings → Review → Highlight key moves for: both players, only me, or only the opponent.
  const isShownFor = (m: { color: Color }) =>
    settings.keyMovesFor === 'both' || (settings.keyMovesFor === 'me') === (m.color === game.userColor)
  const allMoments = useMemo(() => (review ? keyMoments(review.moves) : []), [review])
  const moments = allMoments.filter(isShownFor)

  // Settings → Analysis → Move strength coloring.
  const colorFor = (m: { ply: number }) => {
    const c = review?.moves[m.ply - 1]?.classification
    if (!c || settings.moveColoring === 'off') return undefined
    if (settings.moveColoring === 'keyMoves' && !['brilliant', 'tricky', 'inaccuracy', 'mistake', 'blunder'].includes(c)) return undefined
    return CLASSIFICATION_INFO[c].color
  }
  // Settings → Review → Show time spent on move.
  const spentFor = (m: { ply: number }) =>
    settings.showTimeSpent && times ? formatSpent(times[m.ply - 1]) : undefined

  const badge = (m: { ply: number }) => {
    const c = review?.moves[m.ply - 1].classification
    // Only badge the interesting ones so the list stays readable.
    return c && c !== 'best' && c !== 'excellent' && c !== 'good' ? <ClassificationBadge value={c} /> : null
  }

  const branchLabel = (p: number) =>
    p === 0 ? 'the start' : `${Math.ceil(p / 2)}${p % 2 === 1 ? '.' : '...'} ${parsed.moves[p - 1].san}`

  // Engine lines for the position on the board (Settings → Engine → Number of lines).
  const liveNow = liveEval(boardFen)
  const engineLines = liveNow ? (liveNow.lines ?? [{ score: liveNow.score, pv: liveNow.pv }]) : []

  const moveSquare = shownPly > 0 && !explore ? parsed.moves[shownPly - 1] : null

  // Layout. The board gets the screen: above it there's only a slim bar
  // (Home, Back to games, Settings); everything else goes to the side panel on
  // desktop, or below the board on phones.
  // Desktop: the board column is as tall as the window allows (100dvh minus
  // the top bar and padding) and stays put (sticky) while the panel scrolls.
  const playerRow = (color: Color) => (
    <div className="pl-8">
      <PlayerRow
        name={game[color].username}
        rating={game[color].rating}
        gameRating={review?.gameRating[color]}
        toMove={sideToMove === color[0]}
        color={color}
        material={material}
      />
    </div>
  )

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 text-sm">
        <button onClick={onHome} className="rounded-lg border border-border px-3 py-1.5 text-muted hover:border-accent hover:text-white">
          ⌂ Home
        </button>
        <button onClick={onBack} className="rounded-lg border border-border px-3 py-1.5 text-muted hover:border-accent hover:text-white">
          ← Back to games
        </button>
        <button
          onClick={() => setSettingsOpen(true)}
          className="ml-auto rounded-lg border border-border px-3 py-1.5 text-muted hover:border-accent hover:text-white"
          aria-haspopup="dialog"
        >
          ⚙ Settings
        </button>
      </div>

      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,min(calc(100dvh_-_150px),calc(100vw_-_480px)))_minmax(360px,1fr)] lg:items-start lg:gap-5">
        {/* ── Board, with each player's name on their side and the move buttons below ── */}
        <div className="flex flex-col gap-1.5 lg:sticky lg:top-2">
        {playerRow(topColor)}
        <div className="flex gap-2">
          <EvalBar score={barScore} orientation={orientation} />
          <div className={`relative min-w-0 flex-1 rounded-sm ${explore ? 'ring-2 ring-accent ring-offset-2 ring-offset-bg' : ''}`}>
            <Chessboard
              options={{
                id: 'review-board',
                position: boardFen,
                boardOrientation: orientation, // the user's side at the bottom, unless flipped
                // Take over at any point: drag (or tap) a piece to explore your own moves.
                allowDragging: true,
                // Any piece can be picked up; dropping the wrong side's piece explains whose turn it is.
                onPieceDrop: ({ piece, sourceSquare, targetSquare }) => onPieceDrop(piece.pieceType, sourceSquare, targetSquare),
                onSquareClick: ({ square, piece }) => onSquareClick(square, piece?.pieceType ?? null),
                allowDrawingArrows: false,
                arrows,
                arrowOptions: ARROW_OPTIONS,
                showNotation: settings.coordinates,
                // Our own square renderer, so badges (check/mate, move classification) can sit on squares.
                squareRenderer: ({ square, children }) => (
                  <div style={{ position: 'relative', width: '100%', height: '100%', ...squareStyles[square] }}>
                    {children}
                    {kingStatus?.square === square && <CheckBadge mate={kingStatus.mate} />}
                    {boardBadge?.square === square && kingStatus?.square !== square && (
                      <span className="pointer-events-none absolute top-[2%] right-[2%] z-20 flex size-[34%] max-h-7 max-w-7 items-center justify-center [&>span]:size-full [&>span]:text-[clamp(8px,1.6vw,13px)] [&>span]:shadow [&>span]:ring-2 [&>span]:ring-zinc-900">
                        <ClassificationBadge value={boardBadge.classification} />
                      </span>
                    )}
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
        {playerRow(orientation)}
        <div className="mt-1 lg:hidden">
          <MoveStrip moves={parsed.moves} ply={shownPly} onSelect={goToPly} renderBadge={badge} colorFor={colorFor} />
        </div>
        <div className="mt-1 pl-8">
          <NavButtons
            ply={shownPly}
            last={lastPly}
            exploring={!!explore}
            nav={nav}
            playing={playing}
            onToggleAutoplay={toggleAutoplay}
            soundOn={soundOn}
            onToggleSound={toggleSound}
          />
        </div>
        </div>

        {/* ── Side panel (below the board on phones) ── */}
        <aside className="flex min-w-0 flex-col gap-3">
          {review && (
            <Card className="p-3">
              <AccuracyCard review={review} game={game} />
            </Card>
          )}

          {explore ? (
            <Card className="border-accent/50 p-4">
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
              <Card className="p-4">
                <MoveDetails
                  move={ply > 0 ? review.moves[ply - 1] : null}
                  evalAfter={currentEval}
                  timeSpent={moveSquare ? spentFor(moveSquare) : undefined}
                />
                <p className="mt-2 text-xs text-muted">
                  {turnName} to move. Drag or tap a {turnName.toLowerCase()} piece to try your own move.
                </p>
              </Card>
            )
          )}

          {review && <EvalGraph review={review} ply={shownPly} onSelect={goToPly} showMarkFor={isShownFor} />}

          {review && (
            <Card className="p-3">
              <KeyMoments moments={moments} ply={shownPly} userColor={game.userColor} onSelect={goToPly} />
            </Card>
          )}

          {settings.engine !== 'off' && (
            <Card className="p-3">
              <EngineLines fen={boardFen} lines={engineLines} depth={liveNow?.depth} count={settings.lines} />
            </Card>
          )}

          {/* Full move list on desktop; phones use the MoveStrip under the board. */}
          <Card className="max-h-[420px] overflow-y-auto p-2 max-lg:hidden">
            <MoveList
              moves={parsed.moves}
              ply={shownPly}
              onSelect={goToPly}
              renderBadge={badge}
              colorFor={colorFor}
              noteFor={spentFor}
            />
          </Card>

          <AnalysisStatus analysis={analysis} depth={depth} onReanalyze={reanalyze} onOpenSettings={() => setSettingsOpen(true)} />

          {review && (
            <Card className="p-4">
              <ReviewSummary review={review} game={game} />
            </Card>
          )}

          <Card className="p-4">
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

      {settingsOpen && (
        <SettingsPanel
          onClose={() => setSettingsOpen(false)}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          onFlipBoard={() => setFlipped((f) => !f)}
        />
      )}
    </div>
  )
}

/** Build a board arrow from a UCI move ("e2e4"). */
function arrowFor(uci: string, color: string) {
  return { startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), color }
}

/**
 * The same position with the other side to move (a "null move"), used to ask
 * the engine what the opponent threatens. Null if the side to move is in check
 * (passing would leave the king capturable, which isn't a legal position).
 */
function nullMoveFen(fen: string): string | null {
  const parts = fen.split(' ')
  if (new Chess(fen).inCheck()) return null
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[3] = '-' // no en passant after a pass
  const candidate = parts.join(' ')
  try {
    new Chess(candidate) // throws if the flipped position is illegal
    return candidate
  } catch {
    return null
  }
}

/** The live engine's top lines for the position on the board. */
function EngineLines({
  fen,
  lines,
  depth,
  count,
}: {
  fen: string
  lines: { score: PositionEval['score']; pv: string[] }[]
  depth?: number
  count: number
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Engine lines</h2>
        <span className="text-xs text-muted">{depth ? `depth ${depth}` : 'thinking…'}</span>
      </div>
      {lines.length === 0
        ? Array.from({ length: count }, (_, i) => <div key={i} className="h-5 animate-pulse rounded bg-surface-2" />)
        : lines.map((l, i) => (
            <div key={i} className="flex items-baseline gap-2 font-mono text-xs">
              <span
                className={`w-12 shrink-0 rounded px-1 py-0.5 text-center font-semibold ${
                  isWhiteBetter(l.score) ? 'bg-zinc-100 text-zinc-900' : 'bg-zinc-800 text-white'
                }`}
              >
                {formatScore(l.score)}
              </span>
              <span className="truncate text-zinc-300">{uciLineToSan(fen, l.pv.slice(0, 10)).join(' ')}</span>
            </div>
          ))}
    </div>
  )
}

function isWhiteBetter(score: PositionEval['score']): boolean {
  return score.type === 'cp' ? score.value >= 0 : score.winner === 'white'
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
    // One fixed-height line, so the board doesn't jump when pieces get captured.
    <div className="flex h-7 items-center gap-2 text-sm">
      <span className={`size-3 shrink-0 rounded-sm ring-1 ring-border ${color === 'white' ? 'bg-zinc-100' : 'bg-zinc-900'}`} />
      <span className="truncate font-semibold">{name}</span>
      <span className="shrink-0 text-muted">({rating})</span>
      <span className="min-w-0 overflow-hidden">
        <CapturedPieces side={material[color]} capturedColor={color === 'white' ? 'black' : 'white'} />
      </span>
      {toMove && <span className="size-2 shrink-0 rounded-full bg-accent" title="To move" />}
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
  playing,
  onToggleAutoplay,
  soundOn,
  onToggleSound,
}: {
  ply: number
  last: number
  exploring: boolean
  nav: NavActions
  playing: boolean
  onToggleAutoplay: () => void
  soundOn: boolean
  onToggleSound: () => void
}) {
  const btn = 'flex-1 rounded-lg bg-surface-2 py-2.5 text-lg hover:bg-border active:bg-border disabled:opacity-40'
  return (
    <div className="flex gap-2">
      <button className={btn} onClick={nav.start} disabled={ply === 0 && !exploring} aria-label="Start">⏮</button>
      <button className={btn} onClick={nav.prev} disabled={ply === 0 && !exploring} aria-label="Previous move">◀</button>
      <button className={btn} onClick={nav.next} disabled={ply === last} aria-label="Next move">▶</button>
      <button className={btn} onClick={nav.end} disabled={ply === last && !exploring} aria-label="End">⏭</button>
      <button
        className={`w-11 shrink-0 rounded-lg text-base ${playing ? 'bg-accent text-black' : 'bg-surface-2 hover:bg-border'}`}
        onClick={onToggleAutoplay}
        aria-label={playing ? 'Stop autoplay' : 'Autoplay the game'}
        aria-pressed={playing}
        title={playing ? 'Stop autoplay (Space)' : 'Autoplay (Space)'}
      >
        {playing ? '⏸' : '⏯'}
      </button>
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
  onReanalyze,
  onOpenSettings,
}: {
  analysis: AnalysisState
  depth: number
  onReanalyze: () => void
  onOpenSettings: () => void
}) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">Game Review</span>
        <div className="flex items-center gap-3 text-xs text-muted">
          {analysis.status === 'done' && (
            <button onClick={onReanalyze} className="underline hover:text-white">
              Re-analyze
            </button>
          )}
          <button onClick={onOpenSettings} className="underline hover:text-white" title="Change in Settings → Engine">
            Depth {depth}
          </button>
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
