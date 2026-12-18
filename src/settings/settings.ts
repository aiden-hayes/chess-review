// Review-screen settings, saved in localStorage and shared through a tiny
// store so every component that reads them updates together.

import { useSyncExternalStore } from 'react'
import { DEFAULT_DEPTH } from '../analysis/config'
import { readSavedDepth, saveDepth } from '../analysis/depthSetting'

export type MoveColoring = 'off' | 'keyMoves' | 'all'
export type KeyMovesFor = 'both' | 'me' | 'opponent'
export type EngineChoice = 'lite' | 'full' | 'off'
export type BoardThemeChoice = 'auto' | 'green' | 'brown'

export interface Settings {
  // ── Interface › Analysis ──
  /** Arrow for the engine's best move in the position on the board. */
  suggestionArrow: boolean
  /** Classification icon (?!, ??, !!…) on the square the last move landed on. */
  classificationOnBoard: boolean
  /** Red arrow for what the opponent threatens if it were their move. */
  showThreats: boolean
  /** Keyboard shortcuts (arrows, Home/End, Space, F). */
  hotkeys: boolean
  /** Color move text in the move list by how good the move was. */
  moveColoring: MoveColoring

  // ── Interface › Review ──
  /** Arrow showing the better move when the last move wasn't the best. */
  bestMoveArrow: boolean
  /** Whose moves appear in Key moments and get dots on the graph. */
  keyMovesFor: KeyMovesFor
  /** Milliseconds between moves when autoplay is running. */
  autoplayDelay: number
  /** Show how long each move took (from the game's clock data). */
  showTimeSpent: boolean

  // ── Engine ──
  /** Depth for the full-game review ("strength"). Stored under its old key too. */
  reviewDepth: number
  /** Engine for the live analysis (engine lines, explore mode, threats). */
  engine: EngineChoice
  /** Max seconds per position for live analysis; 0 = stop at the review depth. */
  maxTime: number
  /** How many engine lines to show (MultiPV). */
  lines: number
  /** Search threads (needs a cross-origin-isolated page; otherwise 1). */
  threads: number

  // ── Board ──
  boardTheme: BoardThemeChoice
  coordinates: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  suggestionArrow: false,
  classificationOnBoard: true,
  showThreats: false,
  hotkeys: true,
  moveColoring: 'keyMoves',
  bestMoveArrow: true,
  keyMovesFor: 'both',
  autoplayDelay: 1000,
  showTimeSpent: false,
  reviewDepth: DEFAULT_DEPTH,
  engine: 'lite',
  maxTime: 0,
  lines: 3,
  threads: 1,
  boardTheme: 'auto',
  coordinates: true,
}

const KEY = 'chess-review:settings'

function load(): Settings {
  let saved: Partial<Settings> = {}
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
  } catch {
    /* corrupt or unavailable: use defaults */
  }
  // Keep only known keys with the right type, so an old or edited value can't break the app.
  const merged = { ...DEFAULT_SETTINGS }
  for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    if (typeof saved[k] === typeof DEFAULT_SETTINGS[k]) (merged as Record<string, unknown>)[k] = saved[k]
  }
  // The review depth predates this store; its old key stays the source of truth.
  merged.reviewDepth = readSavedDepth()
  merged.threads = Math.max(1, Math.min(merged.threads, maxThreads()))
  return merged
}

let current: Settings = load()
const listeners = new Set<() => void>()

export function getSettings(): Settings {
  return current
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* not important */
  }
  if (patch.reviewDepth !== undefined) saveDepth(patch.reviewDepth)
  listeners.forEach((l) => l())
}

export function resetSettings() {
  updateSettings({ ...DEFAULT_SETTINGS })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Current settings; re-renders the component when any setting changes. */
export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings)
}

/** True when the page can use multi-threaded WebAssembly (SharedArrayBuffer). */
export function threadsSupported(): boolean {
  return typeof window !== 'undefined' && window.crossOriginIsolated === true
}

/** Most threads worth offering on this device. */
export function maxThreads(): number {
  if (!threadsSupported()) return 1
  return Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1))
}
