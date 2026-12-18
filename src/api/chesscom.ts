// Client for chess.com's public "PubAPI" (https://www.chess.com/news/view/published-data-api).
//
// No auth is needed. Two endpoints matter:
//   GET /pub/player/{username}/games/archives  -> { archives: string[] }  (one URL per month, oldest first)
//   GET {archiveUrl}                            -> { games: RawGame[] }
//
// chess.com asks clients to make requests serially (not in parallel) and
// returns HTTP 429 when you go too fast. So:
//   - every request goes through `fetchJson`, which retries 429/5xx with
//     exponential backoff, and
//   - we fetch archives one at a time, newest first, and stop as soon as we
//     have enough games.

import type { Color, GameSummary, Outcome, PlayerInfo } from '../types'

const BASE = 'https://api.chess.com/pub'

// ---------- Errors the UI knows how to display ----------

export class PlayerNotFoundError extends Error {
  constructor(username: string) {
    super(`No chess.com player named "${username}".`)
    this.name = 'PlayerNotFoundError'
  }
}

export class RateLimitError extends Error {
  constructor() {
    super('chess.com is rate-limiting requests right now. Wait a minute and try again.')
    this.name = 'RateLimitError'
  }
}

// ---------- Raw API shapes (only the fields we use) ----------

interface RawPlayer {
  username: string
  rating: number
  result: string
}

interface RawGame {
  url: string
  pgn?: string
  time_control: string
  time_class: string
  end_time: number
  rated: boolean
  rules: string // "chess" for standard; "chess960", "oddschess", "crazyhouse", ...
  white: RawPlayer
  black: RawPlayer
}

// ---------- Low-level fetch with retry ----------

const MAX_RETRIES = 4
const BASE_DELAY_MS = 1000

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(signal.reason)
    })
  })

/**
 * GET a URL and parse JSON. Retries on 429 (rate limit) and 5xx (server hiccup)
 * with exponential backoff: 1s, 2s, 4s, 8s. If the server sends a Retry-After
 * header we honor it instead.
 */
async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { signal })

    if (res.ok) return (await res.json()) as T

    const retryable = res.status === 429 || res.status >= 500
    if (!retryable || attempt >= MAX_RETRIES) {
      if (res.status === 429) throw new RateLimitError()
      // Let the caller turn 404 into a friendlier error; it knows the username.
      throw Object.assign(new Error(`chess.com returned HTTP ${res.status}`), { status: res.status })
    }

    const retryAfter = Number(res.headers.get('Retry-After'))
    const delay = retryAfter > 0 ? retryAfter * 1000 : BASE_DELAY_MS * 2 ** attempt
    await sleep(delay, signal)
  }
}

// ---------- Normalization helpers ----------

/** chess.com result codes that mean "this side drew". Everything else that isn't "win" is a loss. */
const DRAW_CODES = new Set([
  'agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient',
])

function outcomeFor(player: RawPlayer): Outcome {
  if (player.result === 'win') return 'win'
  if (DRAW_CODES.has(player.result)) return 'draw'
  return 'loss'
}

/**
 * "600" -> "10 min", "180+2" -> "3|2", "1/259200" (daily) -> "3 days".
 * Base time is in seconds; increment is in seconds.
 */
export function formatTimeControl(tc: string): string {
  if (tc.includes('/')) {
    const days = Number(tc.split('/')[1]) / 86400
    return `${days} day${days === 1 ? '' : 's'}`
  }
  const [base, inc] = tc.split('+').map(Number)
  const minutes = base / 60
  if (!Number.isInteger(minutes)) return inc ? `${base}s|${inc}` : `${base} sec`
  return inc ? `${minutes}|${inc}` : `${minutes} min`
}

/**
 * Pull the opening name out of the ECOUrl header.
 * ".../openings/Kings-Pawn-Opening-Kings-Knight-Variation-2...Nc6-3.d3"
 *   -> "Kings Pawn Opening Kings Knight Variation"
 * chess.com appends the exact move order after the name; we cut at the first
 * move number so the same opening groups together (useful for future stats).
 */
export function parseOpening(pgn: string): string | null {
  const m = pgn.match(/\[ECOUrl "[^"]*\/openings\/([^"]+)"\]/)
  if (!m) return null
  const words = decodeURIComponent(m[1]).split('-')
  const firstMove = words.findIndex((w) => /^\d+\./.test(w))
  return (firstMove === -1 ? words : words.slice(0, firstMove)).join(' ')
}

function toPlayer(p: RawPlayer): PlayerInfo {
  return { username: p.username, rating: p.rating, result: p.result }
}

/** Returns null for games we can't review (variants, missing PGN). */
function normalizeGame(raw: RawGame, username: string): GameSummary | null {
  // Only standard chess. Chess960, odds chess, crazyhouse, etc. have
  // different rules or start positions that our analysis doesn't model.
  if (raw.rules !== 'chess' || !raw.pgn) return null

  const userColor: Color = raw.white.username.toLowerCase() === username ? 'white' : 'black'
  return {
    id: raw.url,
    pgn: raw.pgn,
    timeClass: raw.time_class,
    timeControl: formatTimeControl(raw.time_control),
    endTime: new Date(raw.end_time * 1000),
    rated: raw.rated,
    white: toPlayer(raw.white),
    black: toPlayer(raw.black),
    userColor,
    userOutcome: outcomeFor(raw[userColor]),
    opening: parseOpening(raw.pgn),
  }
}

// ---------- Public API ----------

export interface FetchGamesResult {
  games: GameSummary[]
  /** How many games were skipped because they weren't standard chess. */
  skippedVariants: number
}

/**
 * Fetch up to `limit` of the user's most recent standard-chess games.
 *
 * Archives come back oldest-first, so we walk them in reverse and stop once we
 * have enough. For most players that's one or two requests.
 */
export async function fetchRecentGames(
  rawUsername: string,
  { limit = 50, signal }: { limit?: number; signal?: AbortSignal } = {},
): Promise<FetchGamesResult> {
  // The API only accepts lowercase usernames (mixed case gets an error).
  const username = rawUsername.trim().toLowerCase()
  if (!/^[a-z0-9_-]{3,25}$/.test(username)) {
    throw new PlayerNotFoundError(rawUsername.trim())
  }

  let archives: string[]
  try {
    const data = await fetchJson<{ archives: string[] }>(
      `${BASE}/player/${encodeURIComponent(username)}/games/archives`,
      signal,
    )
    archives = data.archives
  } catch (err) {
    if ((err as { status?: number }).status === 404) throw new PlayerNotFoundError(rawUsername.trim())
    throw err
  }

  const games: GameSummary[] = []
  let skippedVariants = 0

  for (const archiveUrl of [...archives].reverse()) {
    let raw: RawGame[]
    try {
      raw = (await fetchJson<{ games: RawGame[] }>(archiveUrl, signal)).games
    } catch (err) {
      // chess.com sometimes lists a month in /archives but answers 404 for it
      // (e.g. the current month for some accounts). Skip that month instead of
      // failing the whole search.
      if ((err as { status?: number }).status === 404) continue
      throw err
    }
    // Within a month, games are oldest-first too; reverse for newest-first.
    for (const g of [...raw].reverse()) {
      const game = normalizeGame(g, username)
      if (game) games.push(game)
      else skippedVariants++
      if (games.length >= limit) return { games, skippedVariants }
    }
  }

  return { games, skippedVariants }
}
