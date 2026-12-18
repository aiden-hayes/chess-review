// Time spent per move, from the clock comments chess.com puts in its PGNs:
//   1. e4 {[%clk 0:09:58.5]} 1... e5 {[%clk 0:09:59]}
// Each comment is that player's remaining time AFTER the move. With the
// TimeControl header ("600", "180+2") we can work out how long each move took:
//   spent = (previous clock of the same player) - (this clock) + increment

/** Parse "H:MM:SS(.s)" into seconds. */
function clockSeconds(text: string): number {
  const [h, m, s] = text.split(':').map(Number)
  return h * 3600 + m * 60 + s
}

/**
 * Seconds spent on each ply (index 0 = first move), or null when the PGN has
 * no usable clock data (daily games, other sources, or a count mismatch).
 */
export function moveTimes(pgn: string, plyCount: number): number[] | null {
  const clocks = [...pgn.matchAll(/\[%clk\s+(\d+:\d{1,2}:\d{1,2}(?:\.\d+)?)\]/g)].map((m) => clockSeconds(m[1]))
  if (clocks.length === 0 || clocks.length !== plyCount) return null

  const tc = pgn.match(/\[TimeControl "(\d+)(?:\+(\d+(?:\.\d+)?))?"\]/)
  if (!tc) return null // daily games use "1/86400" and have no meaningful per-move time
  const base = Number(tc[1])
  const inc = Number(tc[2] ?? 0)

  // Index 0/1 = the two players' previous clocks, starting from the base time.
  const prev = [base, base]
  return clocks.map((clock, i) => {
    const side = i % 2
    const spent = prev[side] - clock + inc
    prev[side] = clock
    return Math.max(0, Math.round(spent * 10) / 10)
  })
}

/** "0.4s", "12s", "1:05" */
export function formatSpent(seconds: number): string {
  if (seconds < 10) return `${seconds.toFixed(1)}s`
  if (seconds < 60) return `${Math.round(seconds)}s`
  const m = Math.floor(seconds / 60)
  const s = Math.round(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}
