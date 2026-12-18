import { useEffect, useState, type ReactNode } from 'react'
import { DEPTH_OPTIONS } from '../analysis/config'
import {
  maxThreads,
  resetSettings,
  threadsSupported,
  updateSettings,
  useSettings,
  type Settings,
} from '../settings/settings'

type Tab = 'engine' | 'analysis' | 'review' | 'board'

interface Props {
  onClose: () => void
  soundOn: boolean
  onToggleSound: () => void
  onFlipBoard: () => void
}

/** Review-strength presets: a friendly name for each engine depth. */
const STRENGTH_LABELS: Record<number, string> = {
  10: 'Fastest (depth 10)',
  12: 'Fast (depth 12)',
  14: 'Quick (depth 14)',
  16: 'Standard (depth 16)',
  18: 'Deep (depth 18)',
  20: 'Maximum (depth 20)',
}

const DELAYS = [500, 1000, 2000, 3000, 5000]
const MAX_TIMES = [3, 5, 10, 20, 30]

/**
 * The review screen's settings, in a dialog with tabs: Engine, Analysis and
 * Review (interface options), and Board. Every change is saved right away.
 */
export function SettingsPanel({ onClose, soundOn, onToggleSound, onFlipBoard }: Props) {
  const s = useSettings()
  const [tab, setTab] = useState<Tab>('analysis')
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => updateSettings({ [key]: value })

  // Close on Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: 'engine', label: 'Engine', icon: '⚙️' },
    { id: 'analysis', label: 'Analysis', icon: '🔍' },
    { id: 'review', label: 'Review', icon: '★' },
    { id: 'board', label: 'Board', icon: '♟' },
  ]

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-border bg-surface shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between px-4 pt-4 pb-2">
          <h2 className="text-lg font-semibold">Settings</h2>
          <button onClick={onClose} aria-label="Close settings" className="rounded-md px-2 py-1 text-xl text-muted hover:text-white">
            ✕
          </button>
        </div>

        <div role="tablist" className="mx-4 grid grid-cols-4 rounded-lg bg-surface-2 p-0.5 text-xs">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex flex-col items-center gap-0.5 rounded-md py-1.5 ${tab === t.id ? 'bg-bg font-semibold text-white' : 'text-muted hover:text-white'}`}
            >
              <span aria-hidden>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-1 overflow-y-auto px-4 py-3">
          {tab === 'engine' && (
            <>
              <Heading>Game review</Heading>
              <Row label="Engine" hint="Stockfish 19 lite, run on your device">
                <span className="text-sm text-muted">Stockfish 19</span>
              </Row>
              <Row label="Strength" hint="Deeper is more accurate but slower">
                <Select
                  value={s.reviewDepth}
                  options={DEPTH_OPTIONS.map((d) => [d, STRENGTH_LABELS[d] ?? `Depth ${d}`])}
                  onChange={(v) => set('reviewDepth', Number(v))}
                />
              </Row>

              <Heading>Analysis</Heading>
              <Row label="Chess engine" hint="Used for engine lines, threats and trying your own moves">
                <Select
                  value={s.engine}
                  options={[
                    ['lite', 'Stockfish 19 Lite (1.8 MB)'],
                    ['full', 'Stockfish 19 (95 MB download)'],
                    ['off', 'Engine off'],
                  ]}
                  onChange={(v) => set('engine', v as Settings['engine'])}
                />
              </Row>
              <Row label="Maximum time" hint="Per position">
                <Select
                  value={s.maxTime}
                  options={[...MAX_TIMES.map((t) => [t, `${t} sec`] as [number, string]), [0, 'Unlimited']]}
                  onChange={(v) => set('maxTime', Number(v))}
                />
              </Row>
              <Row label="Number of lines">
                <Select value={s.lines} options={[1, 2, 3, 4, 5].map((n) => [n, String(n)])} onChange={(v) => set('lines', Number(v))} />
              </Row>
              <Row
                label="Threads"
                hint={
                  threadsSupported()
                    ? 'More threads search faster (Lite engine)'
                    : "This browser/page can't run multi-threaded Stockfish, so 1 thread is used"
                }
              >
                <Select
                  value={s.threads}
                  disabled={!threadsSupported()}
                  options={Array.from({ length: maxThreads() }, (_, i) => [i + 1, String(i + 1)])}
                  onChange={(v) => set('threads', Number(v))}
                />
              </Row>
            </>
          )}

          {tab === 'analysis' && (
            <>
              <Toggle label="Suggestion arrow" hint="Blue arrow for the engine's best move in the current position" value={s.suggestionArrow} onChange={(v) => set('suggestionArrow', v)} />
              <Toggle label="Show move classification on board" value={s.classificationOnBoard} onChange={(v) => set('classificationOnBoard', v)} />
              <Toggle label="Show threats" hint="Red arrow for what the opponent would play if it were their move" value={s.showThreats} onChange={(v) => set('showThreats', v)} />
              <Toggle label="Use hotkeys" value={s.hotkeys} onChange={(v) => set('hotkeys', v)} />
              {s.hotkeys && (
                <p className="-mt-1 mb-1 text-xs text-muted">
                  <Kbd>←</Kbd> <Kbd>→</Kbd> step · <Kbd>↑</Kbd>/<Kbd>Home</Kbd> start · <Kbd>↓</Kbd>/<Kbd>End</Kbd> end ·{' '}
                  <Kbd>Space</Kbd> autoplay · <Kbd>F</Kbd> flip board · <Kbd>Esc</Kbd> close
                </p>
              )}
              <Row label="Move strength coloring">
                <Select
                  value={s.moveColoring}
                  options={[
                    ['keyMoves', 'Key moves'],
                    ['all', 'All moves'],
                    ['off', 'Off'],
                  ]}
                  onChange={(v) => set('moveColoring', v as Settings['moveColoring'])}
                />
              </Row>
            </>
          )}

          {tab === 'review' && (
            <>
              <Row label="Show arrows" hint="Best move when the move played wasn't the best">
                <Select
                  value={s.bestMoveArrow ? 'best' : 'off'}
                  options={[
                    ['best', 'Best move'],
                    ['off', 'None'],
                  ]}
                  onChange={(v) => set('bestMoveArrow', v === 'best')}
                />
              </Row>
              <Row label="Highlight key moves for">
                <Select
                  value={s.keyMovesFor}
                  options={[
                    ['both', 'Both'],
                    ['me', 'Me'],
                    ['opponent', 'Opponent'],
                  ]}
                  onChange={(v) => set('keyMovesFor', v as Settings['keyMovesFor'])}
                />
              </Row>
              <Toggle label="Show move classification on board" value={s.classificationOnBoard} onChange={(v) => set('classificationOnBoard', v)} />
              <Row label="Delay between moves" hint="For autoplay (▶︎▶︎ button or Space)">
                <Select
                  value={s.autoplayDelay}
                  options={DELAYS.map((d) => [d, d < 1000 ? `${d / 1000} sec` : `${d / 1000} second${d === 1000 ? '' : 's'}`])}
                  onChange={(v) => set('autoplayDelay', Number(v))}
                />
              </Row>
              <Toggle label="Show time spent on move" hint="From the game's clock" value={s.showTimeSpent} onChange={(v) => set('showTimeSpent', v)} />
            </>
          )}

          {tab === 'board' && (
            <>
              <Row label="Board theme" hint="Auto: brown for jimmy-426, green for everyone else">
                <Select
                  value={s.boardTheme}
                  options={[
                    ['auto', 'Auto'],
                    ['green', 'Green'],
                    ['brown', 'Brown'],
                  ]}
                  onChange={(v) => set('boardTheme', v as Settings['boardTheme'])}
                />
              </Row>
              <Toggle label="Show coordinates" value={s.coordinates} onChange={(v) => set('coordinates', v)} />
              <Toggle label="Move sounds" value={soundOn} onChange={onToggleSound} />
              <button
                onClick={onFlipBoard}
                className="mt-2 rounded-lg bg-surface-2 py-2 text-sm hover:bg-border"
              >
                ⇅ Flip board
              </button>
            </>
          )}
        </div>

        <div className="flex justify-between border-t border-border px-4 py-3 text-xs">
          <button onClick={resetSettings} className="text-muted underline hover:text-white">
            Reset to defaults
          </button>
          <span className="text-muted">Saved on this device</span>
        </div>
      </div>
    </div>
  )
}

function Heading({ children }: { children: ReactNode }) {
  return <h3 className="mt-2 text-xs font-semibold tracking-wide text-muted uppercase">{children}</h3>
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <div className="text-sm">{label}</div>
        {hint && <div className="text-xs text-muted">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row label={label} hint={hint}>
      <button
        role="switch"
        aria-checked={value}
        aria-label={label}
        onClick={() => onChange(!value)}
        className={`relative h-6 w-11 rounded-full transition-colors ${value ? 'bg-accent' : 'bg-border'}`}
      >
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] ${value ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </Row>
  )
}

function Select<T extends string | number>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T
  options: [T, string][]
  onChange: (v: string) => void
  disabled?: boolean
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className="max-w-[210px] rounded-md border border-border bg-surface-2 px-2 py-1 text-sm text-white disabled:opacity-50"
    >
      {options.map(([v, label]) => (
        <option key={String(v)} value={v}>
          {label}
        </option>
      ))}
    </select>
  )
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-border bg-surface-2 px-1 font-mono text-[10px] text-white">{children}</kbd>
}
