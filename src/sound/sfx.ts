import { Box, Realm } from '@frondruntime/sorus'
import { Sfx, type Tone } from 'app-sfx'
import { realm } from '../state/realm'

// Glyphfall's sound effects. There are no audio files: each effect is a short list of tones
// (a wave, a frequency sweep, a decaying gain), synthesized live by the Sfx module, natively
// on Android and iOS and with Web Audio nodes on the web. The game calls sfx('pop') and so on
// from its event functions; a per-effect minimum gap keeps rapid events from piling up.

type Wave = Tone['wave']
const tone = (wave: Wave, freq: number, freqEnd: number, gain: number, duration: number, delay = 0): Tone => ({ wave, freq, freqEnd, gain, duration, delay })
const arp = (wave: Wave, notes: number[], step: number, gain: number, duration: number, bend = 1) =>
  notes.map((f, i) => tone(wave, f, f * bend, gain, duration, i * step))

const EFFECTS = {
  /** The ship's twin auto-fire. Quiet, it never stops. */
  shot: { gap: 0.1, tones: [tone('square', 1700, 650, 0.045, 0.05)] },
  /** A bullet stripped a shield or chipped a word. */
  hit: { gap: 0.04, tones: [tone('square', 900, 1500, 0.12, 0.035)] },
  /** A word shot out of the paragraph boss. */
  word: { gap: 0.03, tones: [tone('triangle', 600, 1500, 0.3, 0.09), tone('square', 1300, 1900, 0.06, 0.05, 0.03)] },
  /** An enemy bullet. */
  zap: { gap: 0.12, tones: [tone('sawtooth', 520, 240, 0.05, 0.08)] },
  /** An enemy burst. */
  pop: { gap: 0.03, tones: [tone('noise', 4000, 400, 0.45, 0.22), tone('square', 320, 70, 0.2, 0.14)] },
  /** A diving enemy caught mid-dive: a bigger burst. */
  crunch: { gap: 0.03, tones: [tone('noise', 5000, 250, 0.55, 0.35), tone('square', 440, 60, 0.22, 0.22), tone('triangle', 1200, 2400, 0.1, 0.08)] },
  /** The mothership or the paragraph boss going down. */
  boom: { gap: 0, tones: [tone('noise', 2500, 60, 0.7, 1.1), tone('sine', 140, 35, 0.7, 0.9), tone('square', 220, 50, 0.18, 0.5, 0.05)] },
  /** The ship destroyed. */
  death: { gap: 0, tones: [tone('sawtooth', 700, 50, 0.35, 1.0), tone('noise', 3000, 80, 0.6, 0.9), tone('square', 350, 40, 0.18, 0.8, 0.1)] },
  /** A new wave: a rising arpeggio. */
  wave: { gap: 0, tones: arp('square', [523, 659, 784, 1047], 0.07, 0.12, 0.12) },
  /** The paragraph boss arriving: a two-tone alarm. */
  boss: { gap: 0, tones: arp('sawtooth', [220, 165, 220, 165], 0.22, 0.16, 0.2, 0.97) },
} satisfies Record<string, { gap: number; tones: Tone[] }>

export type Effect = keyof typeof EFFECTS

// Sound is off unless a platform turns it on: sfx() plays nothing and the toggles stay hidden.
// The native app leaves it off for now; the web page turns it on, starting muted.
let enabled = false

export const soundEnabled = () => enabled

export const $muted = Box.make(realm, false, { name: 'sound.muted' })

let synth: Sfx | null | undefined
const last: Partial<Record<Effect, number>> = {}

function get() {
  if (synth === undefined) {
    try {
      synth = new Sfx()
    } catch (e) {
      // no sound is better than no game
      console.warn('[sfx] unavailable', e)
      synth = null
    }
  }
  return synth
}

/** Play an effect. pitch scales every frequency, for a little variety between repeats. */
export function sfx(name: Effect, pitch = 0.94 + Math.random() * 0.12) {
  if (!enabled) return
  const effect = EFFECTS[name]
  const now = performance.now() / 1000
  if (effect.gap > 0 && now - (last[name] ?? -1) < effect.gap) return
  last[name] = now
  const s = get()
  if (!s) return
  s.play(pitch === 1 ? effect.tones : effect.tones.map((t) => ({ ...t, freq: t.freq * pitch, freqEnd: t.freqEnd * pitch })))
}

let muted = false

export function setMuted(value: boolean) {
  muted = value
  Realm.update(realm, (_read, write) => write($muted, value))
  get()?.setMuted(value)
}

export const toggleMuted = () => setMuted(!muted)

/** Turn sound on for this platform, muted or not to start with. */
export function enableSound(startMuted: boolean) {
  enabled = true
  setMuted(startMuted)
}
