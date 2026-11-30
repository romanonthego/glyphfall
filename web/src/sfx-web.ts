// The web stand-in for the native Sfx module (Modules/Sfx): the same play(tones) contract, built
// from Web Audio nodes. Periodic waves are an oscillator into a gain with exponential ramps, the
// same shape the native mixer computes. Noise has no oscillator type, so its samples are made
// here with the native code's sample-and-hold math and played from a buffer.

export type Wave = 'sine' | 'square' | 'sawtooth' | 'triangle' | 'noise'
export interface Tone {
  wave: Wave
  freq: number
  freqEnd: number
  gain: number
  duration: number
  delay: number
}

const MASTER = 0.6
const FLOOR = 0.001
let seed = 0x9e3779b9 | 0

export class Sfx {
  private ctx: AudioContext | undefined
  private out: GainNode | undefined
  private muted = false

  constructor() {
    // Browsers only start audio from a user gesture, so open the context on the first one.
    const unlock = () => {
      const ctx = this.context()
      if (ctx.state !== 'running') void ctx.resume()
    }
    for (const type of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(type, unlock, { passive: true })
  }

  play(tones: Tone[]) {
    const ctx = this.ctx
    if (this.muted || !ctx || ctx.state !== 'running') return
    const now = ctx.currentTime
    for (const t of tones) {
      const start = now + t.delay
      const end = start + t.duration
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(t.gain, start + 0.002)
      gain.gain.exponentialRampToValueAtTime(FLOOR, end)
      gain.connect(this.out!)
      const source = t.wave === 'noise' ? this.noise(ctx, t) : this.osc(ctx, t, start, end)
      source.connect(gain)
      source.start(start)
      source.stop(end)
      source.onended = () => gain.disconnect()
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (this.out && this.ctx) this.out.gain.setValueAtTime(muted ? 0 : MASTER, this.ctx.currentTime)
  }

  private context() {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.out = this.ctx.createGain()
      this.out.gain.value = this.muted ? 0 : MASTER
      this.out.connect(this.ctx.destination)
    }
    return this.ctx
  }

  private osc(ctx: AudioContext, t: Tone, start: number, end: number) {
    const osc = ctx.createOscillator()
    osc.type = t.wave as OscillatorType
    osc.frequency.setValueAtTime(Math.max(t.freq, 1), start)
    osc.frequency.exponentialRampToValueAtTime(Math.max(t.freqEnd, 1), end)
    return osc
  }

  private noise(ctx: AudioContext, t: Tone) {
    const rate = ctx.sampleRate
    const n = Math.max(1, Math.floor(t.duration * rate))
    const buffer = ctx.createBuffer(1, n, rate)
    const data = buffer.getChannelData(0)
    let freq = Math.max(t.freq, 1)
    const step = Math.exp(Math.log(Math.max(t.freqEnd, 1) / freq) / n)
    let phase = 0
    let held = 0
    let r = (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) | 1
    for (let i = 0; i < n; i++) {
      data[i] = held
      phase += freq / rate
      if (phase >= 1) {
        phase -= Math.floor(phase)
        r ^= r << 13
        r ^= r >>> 17
        r ^= r << 5
        held = (r & 0xffff) / 32767.5 - 1
      }
      freq *= step
    }
    const source = ctx.createBufferSource()
    source.buffer = buffer
    return source
  }
}
