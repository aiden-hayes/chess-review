// A small promise-based wrapper around Stockfish's UCI protocol.
//
// UCI ("Universal Chess Interface") is a plain-text protocol. A typical exchange:
//
//   → uci                      ← ...id/option lines...  ← uciok
//   → isready                  ← readyok
//   → position fen <FEN>
//   → go depth 16              ← info depth 1 ... score cp 34 ... pv e2e4 e7e5
//                              ← info depth 2 ...
//                              ← ...
//                              ← bestmove e2e4 ponder e7e5
//
// The engine streams "info" lines as it searches deeper; the last one before
// "bestmove" is the most accurate, so that's the one we keep.
//
// Only one search can run at a time, so `evaluate` calls are queued.

import type { Color } from '../types'
import type { EngineTransport, PositionEval, Score } from './types'

/** Path where scripts/copy-engine.mjs puts the engine (served from /public). */
const ENGINE_URL = '/engine/stockfish-19-lite-single.js'

/** Browser transport: the Stockfish build is itself a Web Worker script. */
export function createWorkerTransport(url = ENGINE_URL): EngineTransport {
  const worker = new Worker(url)
  return {
    send: (cmd) => worker.postMessage(cmd),
    onLine: (listener) => worker.addEventListener('message', (e: MessageEvent<string>) => listener(e.data)),
    onError: (listener) =>
      worker.addEventListener('error', (e) => listener(new Error(`Stockfish worker error: ${e.message || 'failed to load'}`))),
    terminate: () => worker.terminate(),
  }
}

export class Engine {
  private transport: EngineTransport
  /** Who wants the next output line. Replaced for each command we wait on. */
  private lineHandler: ((line: string) => void) | null = null
  /** Promise chain that serializes evaluate() calls. */
  private queue: Promise<unknown> = Promise.resolve()
  private ready: Promise<void>
  private disposed = false
  /** Rejects whatever command is currently waiting, used by dispose(). */
  private rejectPending: ((err: Error) => void) | null = null

  constructor(transport: EngineTransport = createWorkerTransport()) {
    this.transport = transport
    transport.onLine((line) => this.lineHandler?.(line))
    // If the worker dies, fail the command that's waiting instead of hanging forever.
    transport.onError?.((err) => this.rejectPending?.(err))
    this.ready = this.handshake()
  }

  /** Send `uci` and wait for `uciok`, then `isready`/`readyok`. */
  private async handshake() {
    await this.sendAndWait('uci', (l) => l === 'uciok')
    await this.sendAndWait('isready', (l) => l === 'readyok')
  }

  /** Send a command and resolve when an output line satisfies `done`. */
  private sendAndWait(cmd: string, done: (line: string) => boolean, onLine?: (line: string) => void) {
    return new Promise<void>((resolve, reject) => {
      this.rejectPending = reject
      this.lineHandler = (line) => {
        onLine?.(line)
        if (done(line)) {
          this.lineHandler = null
          this.rejectPending = null
          resolve()
        }
      }
      this.transport.send(cmd)
    })
  }

  /** Tell the engine a new game is starting (clears its hash table). */
  newGame(): Promise<void> {
    return this.enqueue(async () => {
      this.transport.send('ucinewgame')
      await this.sendAndWait('isready', (l) => l === 'readyok')
    })
  }

  /** Evaluate one position to a fixed depth. Score is returned from White's POV. */
  evaluate(fen: string, depth: number): Promise<PositionEval> {
    return this.enqueue(async () => {
      const sideToMove: Color = fen.split(' ')[1] === 'w' ? 'white' : 'black'
      let latest: { score: Score; pv: string[]; depth: number } | null = null
      let bestMove: string | null = null

      this.transport.send(`position fen ${fen}`)
      await this.sendAndWait(
        `go depth ${depth}`,
        (line) => line.startsWith('bestmove'),
        (line) => {
          if (line.startsWith('info')) {
            const parsed = parseInfoLine(line, sideToMove)
            if (parsed) latest = parsed
          } else if (line.startsWith('bestmove')) {
            const move = line.split(' ')[1]
            bestMove = move && move !== '(none)' ? move : null
          }
        },
      )

      // `latest` is assigned inside a callback, so TypeScript can't see it; cast once here.
      const final = latest as { score: Score; pv: string[]; depth: number } | null
      return {
        score: final?.score ?? { type: 'cp', value: 0 },
        bestMove,
        pv: final?.pv ?? [],
        depth: final?.depth ?? 0,
      }
    })
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = async () => {
      await this.ready
      if (this.disposed) throw new EngineDisposedError()
      return task()
    }
    const result = this.queue.then(run, run)
    this.queue = result.catch(() => {})
    return result
  }

  /** Stop the worker. The running evaluation and any queued ones reject. */
  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.transport.terminate()
    this.rejectPending?.(new EngineDisposedError())
  }
}

export class EngineDisposedError extends Error {
  constructor() {
    super('Engine was disposed')
    this.name = 'EngineDisposedError'
  }
}

/**
 * Parse a UCI info line, e.g.
 *   "info depth 16 seldepth 22 multipv 1 score cp -31 nodes 812 ... pv d7d5 e4d5 d8d5"
 * Returns null for lines without a usable score (e.g. "info string ..." or
 * bound-only updates, which are provisional).
 */
export function parseInfoLine(line: string, sideToMove: Color): { score: Score; pv: string[]; depth: number } | null {
  const tokens = line.split(' ')
  const at = (key: string) => tokens.indexOf(key)

  const scoreIdx = at('score')
  if (scoreIdx === -1) return null
  if (tokens[scoreIdx + 3] === 'lowerbound' || tokens[scoreIdx + 3] === 'upperbound') return null

  const multipvIdx = at('multipv')
  if (multipvIdx !== -1 && tokens[multipvIdx + 1] !== '1') return null // only the top line

  const kind = tokens[scoreIdx + 1]
  const raw = Number(tokens[scoreIdx + 2])
  // Stockfish's number is from the side to move's view. Flip to White's view.
  const sign = sideToMove === 'white' ? 1 : -1

  let score: Score
  if (kind === 'cp') {
    score = { type: 'cp', value: raw * sign }
  } else if (kind === 'mate') {
    // "mate 3" = side to move mates in 3; "mate -2" = side to move gets mated in 2;
    // "mate 0" = side to move is already checkmated.
    const sideToMoveWins = raw > 0
    const other: Color = sideToMove === 'white' ? 'black' : 'white'
    score = { type: 'mate', movesToMate: Math.abs(raw), winner: sideToMoveWins ? sideToMove : other }
  } else {
    return null
  }

  const pvIdx = at('pv')
  const pv = pvIdx === -1 ? [] : tokens.slice(pvIdx + 1)
  return { score, pv, depth: Number(tokens[at('depth') + 1]) || 0 }
}
