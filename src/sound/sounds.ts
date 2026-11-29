// Move sounds, synthesized with the Web Audio API.
//
// No audio files: each sound is a few milliseconds of filtered noise (the
// "wooden tap") plus an optional tone, shaped by a fast volume envelope.
// That keeps the app download small and avoids licensing anyone's samples.

export type MoveSound = 'move' | 'capture' | 'castle' | 'check' | 'gameEnd'

const STORAGE_KEY = 'chess-review:sound'

let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null

function audio(): AudioContext | null {
  if (ctx) return ctx
  try {
    ctx = new AudioContext()
    // 0.2s of white noise, reused for every tap.
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  } catch {
    ctx = null // no Web Audio (very old browser): stay silent
  }
  return ctx
}

/**
 * Browsers (especially iOS Safari) only allow audio after the user has
 * interacted with the page. Call once at startup: the first tap/click/key
 * press unlocks the audio context.
 */
export function unlockAudioOnFirstGesture() {
  const unlock = () => {
    audio()?.resume()
    window.removeEventListener('pointerdown', unlock)
    window.removeEventListener('keydown', unlock)
  }
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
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

/** A short percussive tap: band-passed noise with a ~sharp attack and quick decay. */
function tap(at: number, { freq = 1800, gain = 0.5, decay = 0.06 } = {}) {
  const c = ctx!
  const src = c.createBufferSource()
  src.buffer = noise
  const filter = c.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = freq
  filter.Q.value = 1.2
  const env = c.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(gain, at + 0.003)
  env.gain.exponentialRampToValueAtTime(0.001, at + decay)
  src.connect(filter).connect(env).connect(c.destination)
  src.start(at)
  src.stop(at + decay + 0.02)
}

/** A soft sine "ping" for checks and game end. */
function tone(at: number, freq: number, duration: number, gain = 0.15) {
  const c = ctx!
  const osc = c.createOscillator()
  osc.type = 'sine'
  osc.frequency.value = freq
  const env = c.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(gain, at + 0.01)
  env.gain.exponentialRampToValueAtTime(0.001, at + duration)
  osc.connect(env).connect(c.destination)
  osc.start(at)
  osc.stop(at + duration + 0.02)
}

export function playSound(kind: MoveSound) {
  if (!soundEnabled()) return
  const c = audio()
  if (!c || c.state !== 'running') return
  const t = c.currentTime + 0.005
  switch (kind) {
    case 'move':
      tap(t, { freq: 1500 })
      break
    case 'capture':
      // Heavier and lower, with a second knock: a piece being knocked off.
      tap(t, { freq: 900, gain: 0.8, decay: 0.09 })
      tap(t + 0.035, { freq: 2200, gain: 0.35, decay: 0.05 })
      break
    case 'castle':
      tap(t, { freq: 1500 })
      tap(t + 0.09, { freq: 1300 })
      break
    case 'check':
      tap(t, { freq: 1500 })
      tone(t, 880, 0.18)
      break
    case 'gameEnd':
      tap(t, { freq: 1200, gain: 0.6 })
      tone(t, 523, 0.35)
      tone(t + 0.12, 659, 0.35)
      tone(t + 0.24, 784, 0.5)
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
