// Move sounds, played with the Web Audio API from three small samples:
// lichess's "standard" set (AGPL-3.0+, see public/sound/CREDITS.md).
//
//   move     -> Move.mp3            (wooden click)
//   capture  -> Capture.mp3         (heavier knock)
//   castle   -> two quick clicks    (king, then rook)
//   check    -> click + a higher, quieter click right after
//   gameEnd  -> GenericNotify.mp3
//
// Samples are fetched and decoded once, on the first user gesture.

export type MoveSound = 'move' | 'capture' | 'castle' | 'check' | 'gameEnd'

const STORAGE_KEY = 'chess-review:sound'

const SAMPLE_URLS = {
  move: '/sound/Move.mp3',
  capture: '/sound/Capture.mp3',
  notify: '/sound/GenericNotify.mp3',
} as const
type Sample = keyof typeof SAMPLE_URLS

let ctx: AudioContext | null = null
const buffers: Partial<Record<Sample, AudioBuffer>> = {}
let loading: Promise<void> | null = null

function audio(): AudioContext | null {
  if (ctx) return ctx
  try {
    ctx = new AudioContext()
  } catch {
    ctx = null // no Web Audio (very old browser): stay silent
  }
  return ctx
}

/** Fetch and decode every sample once. Failures just leave that sound silent. */
function loadSamples(c: AudioContext): Promise<void> {
  loading ??= Promise.all(
    (Object.keys(SAMPLE_URLS) as Sample[]).map(async (name) => {
      try {
        const res = await fetch(SAMPLE_URLS[name])
        buffers[name] = await c.decodeAudioData(await res.arrayBuffer())
      } catch {
        /* offline or unsupported: skip this sample */
      }
    }),
  ).then(() => {
    // If a sample failed (e.g. a flaky connection), allow a retry on the next gesture.
    if (Object.keys(SAMPLE_URLS).some((n) => !buffers[n as Sample])) loading = null
  })
  return loading
}

// Events that count as a user gesture for unlocking audio. iOS Safari does
// NOT accept pointerdown/touchstart from a finger; it needs touchend or click.
const GESTURE_EVENTS = ['touchend', 'click', 'keydown', 'pointerup'] as const

/** Resume the context inside a user gesture and play one silent sample (the iOS unlock trick). */
function unlockNow(c: AudioContext) {
  if (c.state !== 'running') c.resume().catch(() => {})
  try {
    const src = c.createBufferSource()
    src.buffer = c.createBuffer(1, 1, c.sampleRate)
    src.connect(c.destination)
    src.start(0)
  } catch {
    /* ignore */
  }
  loadSamples(c)
}

/**
 * Browsers (especially iOS Safari) only allow audio after the user has
 * interacted with the page. Call once at startup. Every tap/click/key press
 * tries to unlock audio until it is actually running, and it keeps listening
 * afterwards because iOS can suspend audio again (app switch, phone call).
 */
export function unlockAudioOnFirstGesture() {
  const onGesture = () => {
    const c = audio()
    if (c && (c.state !== 'running' || !loading)) unlockNow(c)
  }
  for (const ev of GESTURE_EVENTS) window.addEventListener(ev, onGesture, { passive: true })
}

export function soundEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setSoundEnabled(on: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off')
  } catch {
    /* not important */
  }
}

function play(name: Sample, at: number, { gain = 1, rate = 1 } = {}) {
  const c = ctx!
  const buffer = buffers[name]
  if (!buffer) return
  const src = c.createBufferSource()
  src.buffer = buffer
  src.playbackRate.value = rate
  const vol = c.createGain()
  vol.gain.value = gain
  src.connect(vol).connect(c.destination)
  src.start(at)
}

export function playSound(kind: MoveSound) {
  if (!soundEnabled()) return
  const c = audio()
  if (!c) return
  if (c.state !== 'running') {
    // Suspended or "interrupted" (iOS). We're usually inside a tap here, so try
    // to resume and play once it's running.
    c.resume()
      .then(() => {
        if (c.state === 'running') playSound(kind)
      })
      .catch(() => {})
    return
  }
  const t = c.currentTime + 0.005
  switch (kind) {
    case 'move':
      play('move', t)
      break
    case 'capture':
      play('capture', t)
      break
    case 'castle':
      play('move', t)
      play('move', t + 0.08, { gain: 0.8, rate: 0.9 })
      break
    case 'check':
      play('move', t)
      play('move', t + 0.06, { gain: 0.6, rate: 1.5 })
      break
    case 'gameEnd':
      play('notify', t)
      break
  }
}

/** Which sound a move makes, from its SAN ("Nxe5+", "O-O", "Qh7#"...). */
export function soundForSan(san: string): MoveSound {
  if (san.includes('#')) return 'gameEnd'
  if (san.includes('+')) return 'check'
  if (san.startsWith('O-O')) return 'castle'
  if (san.includes('x')) return 'capture'
  return 'move'
}
