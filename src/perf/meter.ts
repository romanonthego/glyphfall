import { Box, Computed, Realm } from '@frondruntime/pinna'
import { realm } from '../state/realm'

// A global frame meter. One requestAnimationFrame loop for the whole app measures the gap
// between frames on the thread that runs JS (the UI thread on React Nitro) and publishes a
// summary to Pinna twice a second, so the floating overlay re-renders at 2 Hz, not 60.

export const HISTORY = 48

export interface Perf {
  readonly fps: number
  /** Mean and worst gap between frames in the window, ms. */
  readonly frameMs: number
  readonly worstMs: number
  /** Frames over 33 ms (two missed vsyncs at 60 Hz) in the window. */
  readonly long: number
  /** Frames over 33 ms since the meter started or was reset. */
  readonly longTotal: number
  /** The worst frame gap of each of the last HISTORY windows, oldest first. */
  readonly history: readonly number[]
}

export const $perf = Box.make<Perf>(
  realm,
  { fps: 0, frameMs: 0, worstMs: 0, long: 0, longTotal: 0, history: [] },
  { name: 'perf' },
)

/** Just the fps, so a reader rerenders when the number changes, not on every 500 ms summary. */
export const $fps = Computed.make(realm, (read) => read($perf).fps, { name: 'perf.fps' })
/** Just the history, for the bar graph. */
export const $history = Computed.make(realm, (read) => read($perf).history, { name: 'perf.history' })

/** Extra lines a screen can publish under the meter, such as a stress test's step time. */
export const $probes = Box.make<Readonly<Record<string, string>>>(realm, {}, { name: 'perf.probes' })

export function setProbe(name: string, value: string | undefined) {
  Realm.update(realm, (read, write) => {
    const next = { ...read($probes) }
    if (value === undefined) delete next[name]
    else next[name] = value
    write($probes, next)
  })
}

const WINDOW_MS = 500
let started = false
let longTotal = 0

export function resetMeter() {
  longTotal = 0
  Realm.update(realm, (read, write) => write($perf, { ...read($perf), longTotal: 0, history: [] }))
}

export function startMeter() {
  if (started) return
  started = true
  let last = performance.now()
  let windowStart = last
  let frames = 0
  let worst = 0
  let long = 0
  requestAnimationFrame(function tick(now) {
    const gap = now - last
    last = now
    frames++
    if (gap > worst) worst = gap
    if (gap > 33) {
      long++
      longTotal++
    }
    const elapsed = now - windowStart
    if (elapsed >= WINDOW_MS) {
      const summary = {
        fps: Math.round((frames * 1000) / elapsed),
        frameMs: Math.round((elapsed / frames) * 10) / 10,
        worstMs: Math.round(worst),
        long,
        longTotal,
      }
      Realm.update(realm, (read, write) => {
        const history = [...read($perf).history, summary.worstMs].slice(-HISTORY)
        write($perf, { ...summary, history })
      })
      console.log(`[perf] fps=${summary.fps} frame=${summary.frameMs} worst=${summary.worstMs} long=${long}`)
      frames = 0
      worst = 0
      long = 0
      windowStart = now
    }
    requestAnimationFrame(tick)
  })
}
