// Analysis cache in IndexedDB (via the tiny `idb-keyval` wrapper).
//
// Why IndexedDB and not localStorage? A game's analysis is ~100 positions,
// each with a PV. That's tens of KB per game, and localStorage caps out around
// 5 MB total and is synchronous (it blocks the UI). IndexedDB is async and
// has far more room.
//
// We store only the RAW engine output (RawAnalysis), not the classified
// review. Classification is cheap to recompute, so changing thresholds in
// config.ts re-labels cached games without re-running Stockfish.
//
// Every call is wrapped in try/catch: private browsing modes can block
// IndexedDB, and the app should still work there, just without caching.

import { createStore, del, get, keys, set } from 'idb-keyval'
import type { RawAnalysis } from '../analysis/analyzeGame'

/** Bump this if the RawAnalysis shape changes, so old entries are ignored. */
const SCHEMA_VERSION = 1

const store = createStore('chess-review', 'analyses')

const keyFor = (gameId: string, depth: number) => `v${SCHEMA_VERSION}|${depth}|${gameId}`

export async function loadAnalysis(gameId: string, depth: number): Promise<RawAnalysis | null> {
  try {
    return (await get<RawAnalysis>(keyFor(gameId, depth), store)) ?? null
  } catch {
    return null
  }
}

export async function saveAnalysis(gameId: string, raw: RawAnalysis): Promise<void> {
  try {
    await set(keyFor(gameId, raw.depth), raw, store)
  } catch {
    /* caching is best-effort */
  }
}

export async function deleteAnalysis(gameId: string, depth: number): Promise<void> {
  try {
    await del(keyFor(gameId, depth), store)
  } catch {
    /* ignore */
  }
}

/** Ids of every game with a cached analysis (at any depth). */
export async function listAnalyzedGameIds(): Promise<Set<string>> {
  try {
    const all = (await keys(store)) as string[]
    const prefix = `v${SCHEMA_VERSION}|`
    return new Set(all.filter((k) => k.startsWith(prefix)).map((k) => k.split('|').slice(2).join('|')))
  } catch {
    return new Set()
  }
}
