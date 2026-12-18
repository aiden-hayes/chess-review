// Every username searched, kept only in this browser's localStorage.
// Nothing is sent to a server, so the history is private to this device/browser.

const HISTORY_KEY = 'chess-review:search-history'
const MAX_ENTRIES = 1000 // keeps storage small; oldest searches drop off first

export interface SearchEntry {
  username: string
  at: number // epoch ms
}

export function readSearchHistory(): SearchEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (e): e is SearchEntry => typeof e?.username === 'string' && typeof e?.at === 'number',
    )
  } catch {
    return []
  }
}

/** Records a search and returns the updated history (newest first). */
export function addSearch(username: string): SearchEntry[] {
  const next = [{ username, at: Date.now() }, ...readSearchHistory()].slice(0, MAX_ENTRIES)
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
  } catch {
    /* storage unavailable or full; history just won't persist */
  }
  return next
}

export function clearSearchHistory(): void {
  try {
    localStorage.removeItem(HISTORY_KEY)
  } catch {
    /* ignore */
  }
}
