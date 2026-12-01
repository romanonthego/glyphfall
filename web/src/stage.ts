import { Box, Realm } from '@frondruntime/sorus'
import { realm } from '../../src/state/realm'

// The phone-shaped stage. The game is laid out at a phone's logical width and then CSS-scaled to
// fit, so it plays exactly as on the device: same field width, same HUD positions.
//
// Desktop (a wide window): a fixed phone aspect, as tall as the window allows, with the page's
// panels around it. Phone browsers: the stage fills the screen, its height following the screen
// within phone-like bounds, and the overlay sits inside it.

export const LOGICAL_W = 412
const DESKTOP_RATIO = 2.1
const MOBILE_RATIO = [1.6, 2.4] as const
const DESKTOP_MIN_W = 820

export type Stage = {
  readonly mode: 'desktop' | 'mobile'
  /** Logical size the game lays out in. */
  readonly w: number
  readonly h: number
  /** CSS scale from logical to screen px. */
  readonly scale: number
  readonly insets: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }
}

function envInsets() {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
  document.body.appendChild(probe)
  const s = getComputedStyle(probe)
  const px = (v: string) => parseFloat(v) || 0
  const out = { top: px(s.paddingTop), right: px(s.paddingRight), bottom: px(s.paddingBottom), left: px(s.paddingLeft) }
  probe.remove()
  return out
}

export function measureStage(): Stage {
  const vw = window.visualViewport?.width ?? window.innerWidth
  const vh = window.visualViewport?.height ?? window.innerHeight
  if (vw >= DESKTOP_MIN_W && vw > vh) {
    const h = Math.round(LOGICAL_W * DESKTOP_RATIO)
    const scale = Math.max(0.5, (vh - 48) / h)
    // No notch here; leave the room a status bar would take so the HUD sits as on the phone.
    return { mode: 'desktop', w: LOGICAL_W, h, scale, insets: { top: 22, right: 0, bottom: 14, left: 0 } }
  }
  const ratio = Math.min(MOBILE_RATIO[1], Math.max(MOBILE_RATIO[0], vh / vw))
  const h = Math.round(LOGICAL_W * ratio)
  const scale = Math.min(vw / LOGICAL_W, vh / h)
  const env = envInsets()
  return {
    mode: 'mobile',
    w: LOGICAL_W,
    h,
    scale,
    insets: { top: Math.max(10, env.top / scale), right: 0, bottom: Math.max(8, env.bottom / scale), left: 0 },
  }
}

export const $stage = Box.make<Stage>(realm, measureStage(), { name: 'web.stage' })

/** DOM nodes under the stage, counted once after mount. */
export const $nodes = Box.make(realm, 0, { name: 'web.nodes' })

export function watchStage() {
  let frame = 0
  const update = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => Realm.update(realm, (_read, write) => write($stage, measureStage())))
  }
  window.addEventListener('resize', update)
  window.visualViewport?.addEventListener('resize', update)
  return () => {
    cancelAnimationFrame(frame)
    window.removeEventListener('resize', update)
    window.visualViewport?.removeEventListener('resize', update)
  }
}
