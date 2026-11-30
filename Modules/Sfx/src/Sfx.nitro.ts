import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/Sfx'

export type Wave = 'sine' | 'square' | 'sawtooth' | 'triangle' | 'noise'

/**
 * One synthesized tone, shaped like a Web Audio oscillator -> gain graph: the frequency ramps
 * exponentially from freq to freqEnd and the gain from gain to silence over duration seconds.
 * For noise, freq is how often a new random value is picked, so a falling freq darkens it.
 */
export interface Tone {
  wave: Wave
  freq: number
  freqEnd: number
  gain: number
  duration: number
  /** Seconds to wait before the tone starts, for arpeggios and layered hits. */
  delay: number
}

/**
 * A tiny polyphonic synth for sound effects. Native code mixes up to 24 live tones into one
 * output stream; the oldest tone is dropped when all are busy.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridSfx' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridSfx' } })
export declare class Sfx extends HybridObject {
  public constructor()
  /** Start these tones together (each after its own delay). */
  play(tones: Tone[]): void
  /** Silence the output and drop playing tones. */
  setMuted(muted: boolean): void
}
