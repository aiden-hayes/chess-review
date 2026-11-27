# Chess Review

A free, self-hosted take on chess.com's Game Review. Enter a chess.com username, pick a game, and Stockfish analyzes it **entirely in your browser**: no server, no account, no API key.

- Recent games from chess.com's public API (standard chess only; Chess960, odds and other variants are skipped)
- Board that auto-flips to your color, with arrow-key and click navigation
- Eval bar, eval graph (click to jump), and best-move arrows
- Every move labeled Brilliant / Best / Excellent / Good / Inaccuracy / Mistake / Blunder
- Accuracy for both players and a count of each move type
- Analyses cached in IndexedDB, so each game is only analyzed once

## Running it

Requires Node 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run build      # production build in dist/
```

`npm run dev` and `npm run build` first run `scripts/copy-engine.mjs`, which copies the Stockfish WASM files from `node_modules/stockfish` into `public/engine/` so they're served as static files.

### Keyboard

| Key | Action |
| --- | --- |
| ← / → | Previous / next move |
| ↑ or Home | Start of game |
| ↓ or End | End of game |

## How it works

```
chess.com API ──► GameSummary ──► parseGame (chess.js) ──► positions[]
                                                              │
                                Stockfish (Web Worker) ◄──────┘  one eval per position
                                         │
                                    RawAnalysis ──► IndexedDB cache
                                         │
                              buildReview (pure function)
                                         │
                                     GameReview ──► UI (board, bar, graph, move list, summary)
```

| Folder | What's in it |
| --- | --- |
| `src/api/` | chess.com client: serial requests, retry with exponential backoff on 429/5xx, variant filtering |
| `src/chess/` | PGN → list of moves and FEN positions (ply 0 = start position) |
| `src/engine/` | Promise wrapper around Stockfish's UCI text protocol, running in a Web Worker |
| `src/analysis/` | Win-probability math, classification, sacrifice detection, accuracy. **`config.ts` holds every tunable number.** |
| `src/storage/` | IndexedDB cache |
| `src/hooks/`, `src/components/` | React UI |

### The engine

The `stockfish` npm package ships several builds. This app uses **Stockfish 19 lite, single-threaded**: about 1.7 MB, and it doesn't need the cross-origin-isolation headers that multi-threaded WASM requires, so it runs on any static host. It's far stronger than any human; at depth 16 it takes about 0.1 s per position, so a typical game takes roughly 10 seconds.

The engine file is itself a Web Worker script, so `src/engine/engine.ts` just does `new Worker('/engine/stockfish-19-lite-single.js')` and exchanges text with it:

```
→ position fen <FEN>
→ go depth 16
← info depth 16 ... score cp 34 ... pv e2e4 e7e5 g1f3
← bestmove e2e4
```

Stockfish reports scores from the **side to move's** point of view. The wrapper flips them so every score in the app is from **White's** point of view, which removes a whole class of sign bugs.

The engine talks to an `EngineTransport` interface rather than to `Worker` directly, so the same code also runs in Node against the `stockfish` package.

## How moves are classified

### 1. Centipawns → win probability

A centipawn (cp) is 1/100 of a pawn. Raw centipawn loss is a poor measure of how bad a move was, because the same loss matters very differently depending on the position:

| Before → after | cp lost | Did it matter? |
| --- | --- | --- |
| 0.0 → −3.0 | 300 | Yes. An equal game is now lost |
| +12.0 → +9.0 | 300 | No. Still completely winning |

So every evaluation is first converted to a **win probability** with a logistic curve (constant fitted by Lichess from real games):

```
win% = 50 + 50 · (2 / (1 + e^(−0.00368208 · cp)) − 1)
```

+1 pawn ≈ 59%, +3 ≈ 75%, +10 ≈ 97.5%. The curve flattens out at the ends, so big swings in already-decided positions barely register.

**Mate scores**: "mate in N" for White is 100% and for Black is 0%, regardless of N. A checkmated position (Stockfish's `mate 0`) is handled the same way.

### 2. Win% drop → label

For each move we compare the mover's win% before and after:

```
drop = max(0, winPctBefore − winPctAfter)     (from the mover's point of view)
```

| Label | Condition (defaults in `src/analysis/config.ts`) |
| --- | --- |
| **Best** | It was the engine's top move, or drop ≤ 1 |
| **Excellent** | drop ≤ 2 |
| **Good** | drop ≤ 5 |
| **Inaccuracy** | drop ≤ 10 |
| **Mistake** | drop ≤ 20 |
| **Blunder** | drop > 20 |

These match the "expected points" bands chess.com describes for its own review (0.02 / 0.05 / 0.10 / 0.20). The 1% tolerance on "Best" exists because engines often see two moves as equal, and evaluations jitter slightly between searches.

### 3. Brilliant (a heuristic)

chess.com doesn't publish its rule, so this is an approximation. A move is **Brilliant** when all of these hold:

1. It qualifies as **Best**.
2. It's a **sacrifice**. `src/analysis/sacrifice.ts` looks at the position after the move: for each of the mover's pieces the opponent attacks, how much could they win? An undefended piece loses its full value; a defended piece attacked by a cheaper one loses the difference. If the worst case, minus whatever the move captured, is **≥ 2 points** (e.g. a bishop for a pawn), it's a sacrifice.
3. The mover is **not losing afterward** (win% ≥ 50).
4. The mover **wasn't already completely winning** (win% < 90 before). Sacrificing when you're up a queen isn't brilliant.

It's a static check, not a search, so it can miss deep sacrifices or misjudge pinned attackers, but it catches the classics like Bxh7+ and leaving a piece en prise for a tactic.

### 4. Accuracy

Per move (Lichess formula): `accuracy = 103.17 · e^(−0.04354 · drop) − 3.17`, clamped to 0–100. A perfect move is 100, a 10-point drop is about 64, and a 20-point drop is about 40.

For the game score, a plain average is too generous: once a game is decided, every move is "100%" and those moves drown out the ones that mattered. So, like Lichess, we average two numbers:

- a **volatility-weighted mean**, where each move is weighted by how much the evaluation was swinging around it (standard deviation of win% over a sliding window), so calm, decided stretches count less, and
- a **harmonic mean**, which is dominated by the lowest values, so blunders hurt.

### Tuning

Everything above lives in **`src/analysis/config.ts`**. The cache stores only the raw engine output, and classification is recomputed on load. **Change a threshold, refresh, and every cached game is re-labeled instantly** with no re-analysis.

## Error handling

- **Unknown username** → "No chess.com player named …" (the API returns 404).
- **No games** → message; variant games are counted and reported as hidden.
- **Rate limits (429)** → requests are made one at a time (as chess.com asks), and 429/5xx responses are retried after 1 s, 2 s, 4 s, 8 s (or the server's `Retry-After`). After four retries the UI shows a "wait a minute" message.
- **Usernames are lowercased**, since the API rejects mixed case.
- **Leaving a review mid-analysis** terminates the worker, so it doesn't keep using CPU.
- **IndexedDB unavailable** (some private-browsing modes) → the app still works, just without caching.

## Extending it

The code is set up so two planned features can be added without restructuring:

**Explaining mistakes with the Claude API.** `GameReview.moves` already has, for every move, the classification, the win% lost, the engine's best move, and its line in SAN. A new `src/explain/` module can take the worst few moves (`moves.filter(m => m.classification === 'blunder' || ...)`), build a prompt with the FEN, the move played, and the best line, and call the API. Because this runs in the browser, the API key should go through a small backend proxy rather than being shipped to the client.

**Stats across many games.** `buildReview` is a pure function and the cache holds the raw analysis for every game you've opened. `listAnalyzedGameIds()` plus `loadAnalysis()` gives you every review; `GameSummary.opening` is already normalized (move sequences stripped) so openings group cleanly. Accuracy over time, blunders by game phase (ply ranges), and results by opening are all aggregations over data you already have.

## Credits

- [Stockfish](https://stockfishchess.org/) via [stockfish.js](https://github.com/nmrugg/stockfish.js) (GPL-3.0)
- [chess.js](https://github.com/jhlywa/chess.js), [react-chessboard](https://github.com/Clariity/react-chessboard), [Recharts](https://recharts.org/), [idb-keyval](https://github.com/jakearchibald/idb-keyval)
- Win-probability and accuracy formulas from [Lichess](https://lichess.org/page/accuracy)
