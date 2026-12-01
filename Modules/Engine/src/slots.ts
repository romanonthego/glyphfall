import { type ViewRef } from 'react-nitro-renderer'
import { BOSS_ROWS, BURSTS, EBULLETS, ENEMIES, GRID_LINES, INTRO_LINES, MINIS, PBULLETS, POPUPS, RAIN_COLS, RAIN_H, RAIN_LEN, RINGS, SILHOUETTE, SPARK_N, STORY_N, STORY_ON, TRAILS } from './config'

// The pooled views. Each Slot caches what its native view shows and writes only what changed;
// the pools are mounted once by Glyphfall.tsx and filled by draw.ts.

export type Label = ViewRef & { text?: string; color: number }

/** Native setter calls made by the frame loop, logged as a per-frame average. */
export const bridge = { calls: 0, frames: 0, step: 0, draw: 0, story: 0, texts: 0, colors: 0 }

// Native-state cache in front of each pooled view, so unchanged values cost no bridge call.
export class Slot {
  v: Label | null = null
  text = ''
  color = -1
  alpha = -1
  x = NaN
  y = NaN
  s = -1
  /** Steps per unit for opacity and scale, and the position grid in px. */
  constructor(
    readonly w: number,
    readonly h: number,
    readonly q: Quant = FINE,
  ) {}
  ref = (v: ViewRef | null) => {
    this.v = v as Label | null
  }
  hide() {
    if (this.v && this.alpha !== 0) {
      this.alpha = 0
      this.v.opacity = 0
      bridge.calls++
    }
  }
  put(x: number, y: number, s: number, alpha: number, color?: number, text?: string) {
    const v = this.v
    if (!v) return
    const { alpha: qa, scale: qs, pos: qp } = this.q
    const a = Math.round(Math.max(0, Math.min(1, alpha)) * qa) / qa
    if (a !== this.alpha) {
      this.alpha = a
      v.opacity = a
      bridge.calls++
    }
    if (a === 0) return
    if (text !== undefined && text !== this.text) {
      this.text = text
      v.text = text
      bridge.calls++
      bridge.texts++
    }
    if (color !== undefined && color !== this.color) {
      this.color = color
      v.color = color
      bridge.calls++
      bridge.colors++
    }
    const tx = Math.round((x - this.w / 2) / qp) * qp
    const ty = Math.round((y - this.h / 2) / qp) * qp
    if (tx !== this.x || ty !== this.y) {
      this.x = tx
      this.y = ty
      v.setTranslation(tx, ty, 0)
      bridge.calls++
    }
    const q = Math.round(s * qs) / qs
    if (q !== this.s) {
      this.s = q
      v.setScale(q, q, 1)
      bridge.calls++
    }
  }
}

export type Quant = { readonly alpha: number; readonly scale: number; readonly pos: number }
// Ship, enemies, bullets: smooth motion. Trails and sparks: small, fading, many; a coarser grid
// lets most of them skip a frame's opacity, scale or position write.
export const FINE: Quant = { alpha: 40, scale: 50, pos: 0.5 }
export const COARSE: Quant = { alpha: 16, scale: 16, pos: 1 }
// Trails only fade and shrink in place: ten opacity steps and eight sizes read as smooth.
export const TRAIL: Quant = { alpha: 10, scale: 8, pos: 1 }

export const pool = (n: number, w: number, h: number, q?: Quant) => Array.from({ length: n }, () => new Slot(w, h, q))

export const slots = {
  // Rain columns are containers moved whole; their glyphs are placed inside once.
  rainCol: pool(RAIN_COLS, 16, RAIN_H, COARSE),
  rain: pool(RAIN_COLS * RAIN_LEN, 16, 18, COARSE),
  grid: pool(GRID_LINES, 0, 0),
  trail: pool(TRAILS, 14, 16, TRAIL),
  burst: pool(BURSTS, 40, 40),
  ring: pool(RINGS, 44, 44),
  enemy: pool(ENEMIES, 64, 24),
  mini: pool(MINIS, 30, 20),
  // Each formed enemy keeps both blink frames on two views and swaps their opacity, so the
  // blink costs no text change (a text change makes the renderer lay the tree out again).
  enemyB: pool(ENEMIES, 64, 24),
  miniB: pool(MINIS, 30, 20),
  mother: new Slot(110, 26),
  pbullet: pool(PBULLETS, 10, 18),
  ebullet: pool(EBULLETS, 14, 18),
  spark: pool(SPARK_N, 14, 18, COARSE),
  popup: pool(POPUPS, 90, 18),
  story: pool(STORY_ON ? STORY_N : 0, 110, 14, COARSE),
  intro: pool(INTRO_LINES, 400, 20),
  cover: pool(INTRO_LINES, 420, 20),
  home: pool(ENEMIES, 20, 22),
  // an enemy's letter while it waits in the sentence: the line's own font and box height, so it
  // sits exactly in its hole
  wait: pool(ENEMIES, 20, 20),
  boss: pool(BOSS_ROWS, 360, 16),
  bossCap: pool(BOSS_ROWS * 2, 40, 16),
  bossCrown: new Slot(120, 16),
  bossJaw: new Slot(80, 16),
  ship: new Slot(80, 64),
}
