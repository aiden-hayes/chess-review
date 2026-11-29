import { DEFAULT_DEPTH, DEPTH_OPTIONS } from './config'

// The engine depth you picked on the review screen, remembered in localStorage
// so the review screen and "analyze all" on the stats page use the same one.

const DEPTH_KEY = 'chess-review:depth'

export function readSavedDepth(): number {
  try {
    const d = Number(localStorage.getItem(DEPTH_KEY))
    return (DEPTH_OPTIONS as readonly number[]).includes(d) ? d : DEFAULT_DEPTH
  } catch {
    return DEFAULT_DEPTH
  }
}

export function saveDepth(depth: number) {
  try {
    localStorage.setItem(DEPTH_KEY, String(depth))
  } catch {
    /* not important */
  }
}
