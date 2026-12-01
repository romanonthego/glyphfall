import { type ViewRef } from 'react-nitro-renderer'
import { RAIN_H, BOSS_CAPS, BOSS_CROWN, BOSS_JAW, BOSS_LH, BOSS_ROWS, CARVE_ALPHA, CARVE_REACH, DRAFTS, BURSTS, DONE_HOLD, EBULLETS, ENEMIES, FRAMES, GRID_LINES, INTRO_LH, INTRO_LINES, INTRO_SIZE, MINIS, MINI_FRAMES, MOTHER, MOTHER_COLOR, ORANGE, PBULLETS, POPUPS, RAIN_COLS, RAIN_LEN, RINGS, ROW_COLORS, ROW_HUES, SHIELD_FRAMES, SILHOUETTE, SPARK_N, SPLIT_FRAMES, STORY_LH, STRIP_ALPHA, STRIP_COLOR, STRIP_SCALE, STORY_N, STORY_ON, STORY_SIZE, TRAILS, WHITE, hsl, mix, ramps, rnd } from './config'
import { bezier, boss, bossLineX, bossTop, g, intro, story } from './game'
import { type Obstacle, type Placed, WordBlock, cw } from './prose'
import { bridge, slots } from './slots'

// From game state to the pooled views: the tilt projection and one draw pass per frame, written
// through the slots so only changed values reach the native side.

// ----- drawing -----

// Tilt: rows converge and shrink toward the top, like a playfield leaning away.
let PX = 0
let PY = 0
let PK = 1
export function project(x: number, y: number) {
  const t = Math.max(-0.3, Math.min(1.3, y / g.H))
  PK = 0.64 + 0.36 * t
  PX = g.W / 2 + (x - g.W / 2) * PK + g.roll * (t - 0.6)
  PY = y * (0.74 + 0.26 * t) + g.H * 0.06
}

export const trailColor = ramps((base, k) => (k < 0.25 ? mix(WHITE, base, k * 4) : mix(base, 0x200830ff, (k - 0.25) / 0.75)))
export const sparkColor = ramps((base, k) => (k < 0.15 ? WHITE : mix(base, 0x301020ff, Math.max(0, (k - 0.5) * 2))))
export const burstColor = ramps((base, k) => (k < 0.2 ? WHITE : mix(WHITE, base, (k - 0.2) / 0.8)))
export const popupColor = ramps((base, k) => mix(WHITE, base, k))
// Enemy colour pulse, PULSE steps per row instead of an hsl per enemy per frame.
export const PULSE = 12
export const ENEMY_PULSE = ROW_HUES.map((h) =>
  Array.from({ length: PULSE }, (_, i) => {
    const p = (i / (PULSE - 1)) * 2 - 1
    return hsl(h + p * 18, 1, 0.6 + p * 0.12)
  }),
)

// The armour runs from dim violet to hot cyan, a bright band sweeping down the edges.
export const ARMOUR = Array.from({ length: PULSE }, (_, i) => mix(0x7a3cffff, 0x7ff6ffff, (i / (PULSE - 1)) ** 2))

export function drawBossArmour(bt: number, time: number) {
  const lines = boss.on ? boss.block.lines : []
  const cw = boss.block.cw
  const flash = boss.hit > 0
  // a hit kicks the plates out a little
  const gap = 3 + (flash ? 3 : 0)
  // the redraft's armour belongs to the draft it is becoming
  const draft = boss.kind === 'redraft' ? DRAFTS[boss.draft]! : undefined
  for (let i = 0; i < BOSS_ROWS; i++) {
    const l = lines[i]
    const cap = draft ? draft.caps : (BOSS_CAPS[i] ?? BOSS_CAPS[0]!)
    const y = bt + (i + 0.5) * BOSS_LH
    const color = flash ? WHITE : ARMOUR[Math.round(((Math.sin(time * 4 - i * 0.7) + 1) / 2) * (PULSE - 1))]!
    for (let side = 0; side < 2; side++) {
      const s = slots.bossCap[i * 2 + side]!
      if (!l) {
        s.hide()
        continue
      }
      const w = cap[side]!.length * cw
      const sign = side === 0 ? -1 : 1
      project(bossLineX(i) + sign * (l.width / 2 + gap + w / 2), y)
      s.put(PX, PY, PK, 1, color, cap[side])
    }
  }
  if (lines.length === 0) {
    slots.bossCrown.hide()
    slots.bossJaw.hide()
    return
  }
  const glow = ARMOUR[Math.round(((Math.sin(time * 4 + 0.7) + 1) / 2) * (PULSE - 1))]!
  project(bossLineX(0), bt - BOSS_LH * 0.55)
  slots.bossCrown.put(PX, PY, PK, 1, flash ? WHITE : glow, draft ? draft.crown : BOSS_CROWN)
  project(bossLineX(lines.length - 1), bt + (lines.length + 0.5) * BOSS_LH)
  slots.bossJaw.put(PX, PY, PK, 1, flash ? WHITE : glow, draft ? draft.jaw : BOSS_JAW)
}

export const RAIN_FAR = 0x2b4a8cff
export const RAIN_NEAR = 0x5b86e0ff
export const RAIN_HEAD = 0xb8d0ffff

let shaken = false
let tick = 0

// Story reflow runs every few frames, around obstacles snapped to a character cell, so a slot's
// text changes only when an obstacle moves a whole cell.
export const STORY_EVERY = 3
export const STORY_CELL = cw(STORY_SIZE)
let storyFrame = 0
export const placed: Placed[] = []
export const obstacles: Obstacle[] = []
let storyLit = false
/** A carve's radius at age k (0..1): it blows open, holds a beat, then heals shut. */
const carveR = (k: number) => (k < 0.15 ? 1 - (1 - k / 0.15) ** 3 : k < 0.45 ? 1 : 1 - ((k - 0.45) / 0.55) ** 2)
/** How lit the text around a carve is at age k: a flash on the blast, fading as it heals. */
const carveLight = (k: number) => (k < 0.08 ? k / 0.08 : 1 - ((k - 0.08) / 0.92) ** 1.5)
export function obstacle(x: number, y: number, r: number, hh?: number) {
  obstacles.push({ x: Math.round(x / STORY_CELL) * STORY_CELL, y: Math.round(y / STORY_LH) * STORY_LH, r, hh })
}

export function drawStory() {
  if (!STORY_ON) return
  if (storyFrame++ % STORY_EVERY !== 0) return
  // the story stays dark until something carves into it
  if (!g.carves.some((c) => c.on)) {
    if (storyLit) for (const s of slots.story) s.hide()
    storyLit = false
    return
  }
  storyLit = true
  const { W, H } = g
  obstacles.length = 0
  for (const c of g.carves) {
    if (!c.on) continue
    const r = c.r * carveR(c.age / c.life)
    project(c.x, c.y)
    obstacle(PX, PY, r * PK)
  }
  // Enemies are left out: thirty small holes jumping every few frames read as noise.
  if (g.mother.on) {
    project(g.mother.x, g.mother.y)
    obstacle(PX, PY, 62 * PK, 14 * PK)
  }
  if (g.dead <= 0) {
    project(g.px, g.py)
    obstacle(PX, PY + 4, 46 * PK)
  }
  for (const r of g.rings) {
    if (!r.on) continue
    const k = r.age / r.life
    project(r.x, r.y)
    obstacle(PX, PY, PK * 22 * (0.2 + (r.max - 0.2) * (1 - (1 - k) * (1 - k))) + 8)
  }
  const block = (b: WordBlock, lineX: (i: number) => number, top: number) => {
    b.lines.forEach((l, i) => {
      project(lineX(i), top + (i + 0.5) * b.lineH)
      obstacle(PX, PY, (l.width / 2) * PK + 8, (b.lineH / 2) * PK + 2)
    })
  }
  if (boss.on) block(boss.block, bossLineX, bossTop())
  if (intro.on) {
    const k = cw(INTRO_SIZE)
    intro.lines.forEach((t, i) => {
      linePose(i)
      obstacle(LX, LY, (t.length * k * LS) / 2 + 8, (INTRO_LH / 2) * LS)
    })
  }
  const box = { left: 10, right: W - 10, top: 104, bottom: H - 14, minSpan: STORY_CELL * 4 }
  story.layout(box, STORY_N)
  const n = story.flow(placed, box, obstacles)
  for (let i = 0; i < STORY_N; i++) {
    const s = slots.story[i]!
    const p = placed[i]
    if (i >= n || !p?.on) {
      s.hide()
      continue
    }
    // lit by the nearest carve edge, falling off with distance from it
    const cx = p.x + s.w / 2
    const cy = p.y + s.h / 2
    let light = 0
    for (const c of g.carves) {
      if (!c.on) continue
      const k = c.age / c.life
      project(c.x, c.y)
      const d = Math.hypot(cx - PX, cy - PY) - c.r * carveR(k) * PK
      light = Math.max(light, carveLight(k) * Math.max(0, 1 - Math.max(0, d) / CARVE_REACH))
    }
    // quantised so a fading glow only crosses the bridge every few steps
    const a = Math.round(light * 10) / 10
    if (a === 0) s.hide()
    else s.put(cx, cy, 1, a * CARVE_ALPHA, undefined, p.text)
  }
}

/**
 * Where line i of the wave intro sits now: in mid-screen while it types and its letters fly, then
 * sliding down into the strip under the ship. Sets LX, LY (screen), LS (scale) and LA (alpha).
 */
let LX = 0
let LY = 0
let LS = 1
let LA = 1
// how long before its launch a waiting letter starts turning to its row colour
const LAUNCH_TINT = 0.3

function linePose(i: number) {
  project(g.W / 2, intro.top + i * INTRO_LH + INTRO_LH / 2)
  const u = Math.max(0, Math.min(1, (g.waveT - intro.slideAt) / 0.8))
  const e = 1 - (1 - u) * (1 - u) * (1 - u)
  const n = intro.lines.length
  LX = PX + (g.W / 2 - PX) * e
  LY = PY + (g.H - 30 - (n - i - 0.5) * INTRO_LH * STRIP_SCALE - PY) * e
  LS = PK + (STRIP_SCALE - PK) * e
  LA = 1 + (STRIP_ALPHA - 1) * e
}

/**
 * The wave intro. A label's text is set once per line (a text change costs a layout pass), and a
 * dark cover slides off each line to type it in. Once every letter has flown, the lines slide
 * into the strip with GAP in each hole, a returning letter rewrites its line once, and the whole
 * sentence flashes white and fades out when the last hole fills.
 */
export function drawIntro() {
  const k = cw(INTRO_SIZE)
  const typing = intro.on && g.waveT < intro.slideAt
  const done = intro.on && intro.doneAt > 0 ? g.waveT - intro.doneAt : -1
  for (let i = 0; i < INTRO_LINES; i++) {
    const s = slots.intro[i]!
    const cover = slots.cover[i]!
    const t = intro.on ? (typing ? intro.lines[i] : intro.stripText[i]) : undefined
    const n = typing && t ? Math.floor(intro.typed - intro.starts[i]!) : Infinity
    if (!t || n <= 0) {
      s.hide()
      cover.hide()
      continue
    }
    linePose(i)
    let alpha = LA
    if (done >= 0) alpha = done < 0.2 ? LA + ((1 - LA) * done) / 0.2 : 1 - (done - 0.2) / (DONE_HOLD - 0.2)
    s.put(LX, LY, LS, alpha, done >= 0 ? WHITE : STRIP_COLOR, t)
    if (n >= t.length) cover.hide()
    else cover.put(LX + (n - t.length / 2) * k * LS + cover.w / 2, LY, 1, 1)
  }

  // letters of killed enemies flying home: an arc down to their hole, then a white pop that fades
  for (let i = 0; i < intro.homing.length; i++) {
    const h = intro.homing[i]!
    const s = slots.home[i]!
    if (!h.on || !intro.on) {
      s.hide()
      continue
    }
    linePose(h.li)
    const tx = LX + (h.c + 0.5 - intro.strip[h.li]!.length / 2) * k * LS
    const ty = LY
    const ts = LS
    if (h.t < 1) {
      project(h.x0, h.y0)
      const u = h.t * h.t * (3 - 2 * h.t)
      const x = bezier(PX, (PX + tx) / 2 + h.sway, tx, u)
      const y = bezier(PY, Math.min(PY, ty) - 60, ty, u)
      s.put(x, y, PK * 1.15 + (ts - PK * 1.15) * u, 1, ROW_COLORS[h.row]!, h.ch)
    } else {
      const p = (h.t - 1) / 0.4
      s.put(tx, ty, ts * (1 + 0.6 * p), 1 - p, WHITE, h.ch)
    }
  }
}

export function draw(field: ViewRef | null, hud: Hud) {
  const { W, H, time } = g
  tick++
  // shake: write only while shaking, and once more to settle at zero
  if (field && (g.shake > 0.05 || shaken)) {
    shaken = g.shake > 0.05
    field.setTranslation(shaken ? (rnd() - 0.5) * g.shake * 2 : 0, shaken ? (rnd() - 0.5) * g.shake * 2 : 0, 0)
  }

  const ts = performance.now()
  drawStory()
  bridge.story += performance.now() - ts

  // background glyph rain: two depths, unprojected, with a bright head. Each column is one
  // native container moved as a whole; its glyphs sit still inside it, so a frame costs one
  // translation per column plus the odd recolor when the lit glyph hops.
  const colW = W / RAIN_COLS
  for (let c = 0; c < RAIN_COLS; c++) {
    const r = g.rain[c]!
    slots.rainCol[c]!.put(colW * (c + 0.5), r.y - RAIN_H / 2 + 9, 1, 1)
    const sp = r.near ? 18 : 14
    for (let i = 0; i < RAIN_LEN; i++) {
      const s = slots.rain[c * RAIN_LEN + i]!
      const a = (r.near ? 0.55 : 0.28) * (1 - i / RAIN_LEN)
      s.put(8, RAIN_H - 9 - i * sp, r.near ? 1 : 0.72, a, i === 0 || i === r.lit ? (r.near ? RAIN_HEAD : RAIN_NEAR) : r.near ? RAIN_NEAR : RAIN_FAR, r.chars[i])
    }
  }

  // synthwave floor lines scrolling toward the viewer
  for (let i = 0; i < GRID_LINES; i++) {
    const s = slots.grid[i]!
    const z = (i / GRID_LINES + time * 0.25) % 1
    const y = H * 0.58 + H * 0.42 * z * z
    if (!s.v) continue
    const qy = Math.round(y * 2) / 2
    if (qy !== s.y) {
      s.y = qy
      s.v.setTranslation(0, qy, 0)
    }
    const a = Math.round(z * 0.5 * 40) / 40
    if (a !== s.alpha) {
      s.alpha = a
      s.v.opacity = a
    }
  }

  for (let i = 0; i < TRAILS; i++) {
    const p = g.trails[i]!
    const s = slots.trail[i]!
    if (!p.on) {
      s.hide()
      continue
    }
    // Settled trails update on alternate frames, half of them each frame: a fade at 30 steps a
    // second reads the same and halves the pool's native writes. A fresh one is drawn at once.
    if (p.age > 0.05 && ((i + tick) & 1) === 1) continue
    const k = p.age / p.life
    project(p.x, p.y)
    const color = trailColor(p.color, k)
    s.put(PX, PY, PK * p.size * (1 - 0.45 * k), (1 - k) * 0.95, color, p.ch)
  }

  drawIntro()

  // enemies: a typed letter while waiting in the paragraph, the letter in flight, then a frame
  const blink = Math.floor(time / 0.45) % 2
  for (let i = 0; i < ENEMIES; i++) {
    const e = g.enemies[i]
    const s = slots.enemy[i]!
    const sb = slots.enemyB[i]!
    const sw = slots.wait[i]!
    if (!e || !e.alive || e.state === 'wait' || e.letter) sb.hide()
    if (e && e.alive && e.state === 'wait' && e.letter && intro.typed > e.at) {
      // the sentence's colour until just before launch, then a quick turn to the row colour
      project(e.sx, e.sy)
      const k = Math.max(0, Math.min(1, (LAUNCH_TINT - e.delay) / 0.12))
      sw.put(PX, PY, PK, 1, k > 0 ? mix(STRIP_COLOR, ROW_COLORS[e.row]!, k) : STRIP_COLOR, e.letter)
      s.hide()
      continue
    }
    sw.hide()
    if (!e || !e.alive || e.state === 'wait') {
      s.hide()
      continue
    }
    if (e.letter) {
      project(e.x, e.y)
      s.put(PX, PY, PK * (0.82 + 0.3 * Math.min(1, e.t)), 1, e.hit > 0 || e.dying > 0 ? WHITE : ROW_COLORS[e.row]!, e.letter)
      continue
    }
    project(e.x, e.y)
    const pulse = Math.sin(time * 3.2 + e.col * 0.7 + e.row)
    const white = e.hit > 0 || e.dying > 0
    const color = white ? WHITE : ENEMY_PULSE[e.row]![Math.round(((pulse + 1) / 2) * (PULSE - 1))]!
    const frames = e.kind === 'shield' && e.shield ? SHIELD_FRAMES : e.kind === 'split' ? SPLIT_FRAMES : FRAMES[e.row]!
    const k = PK * (e.state === 'dive' ? 1.15 : 1) * (e.dying > 0 ? 1.25 : 1)
    s.put(PX, PY, k, blink === 0 ? 1 : 0, color, frames[0]!)
    sb.put(PX, PY, k, blink === 1 ? 1 : 0, color, frames[1]!)
  }
  for (let i = 0; i < MINIS; i++) {
    const e = g.minis[i]!
    const s = slots.mini[i]!
    const sb = slots.miniB[i]!
    if (!e.alive) {
      s.hide()
      sb.hide()
      continue
    }
    project(e.x, e.y)
    const k = PK * (e.dying > 0 ? 1.25 : 1)
    const color = e.hit > 0 || e.dying > 0 ? WHITE : ROW_COLORS[e.row]!
    s.put(PX, PY, k, blink === 0 ? 1 : 0, color, MINI_FRAMES[0]!)
    sb.put(PX, PY, k, blink === 1 ? 1 : 0, color, MINI_FRAMES[1]!)
  }
  // the paragraph boss, one slot per silhouette line
  const bt = bossTop()
  const hue = boss.kind === 'redraft' ? 3 : 0
  for (let i = 0; i < BOSS_ROWS; i++) {
    const s = slots.boss[i]!
    const l = boss.on ? boss.block.lines[i] : undefined
    if (!l) {
      s.hide()
      continue
    }
    project(bossLineX(i), bt + (i + 0.5) * BOSS_LH)
    const color = boss.hit > 0 ? 0xffc4ecff : ENEMY_PULSE[hue]![Math.round(((Math.sin(time * 2.4 + i * 0.5) + 1) / 2) * (PULSE - 1))]!
    s.put(PX, PY, PK, 1, color, l.text)
  }
  drawBossArmour(bt, time)

  const m = g.mother
  if (m.on) {
    project(m.x, m.y)
    slots.mother.put(PX, PY, PK, 1, m.hit > 0 ? WHITE : MOTHER_COLOR, MOTHER)
  } else slots.mother.hide()

  for (let i = 0; i < PBULLETS; i++) {
    const b = g.pb[i]!
    const s = slots.pbullet[i]!
    if (!b.on) {
      s.hide()
      continue
    }
    project(b.x, b.y)
    s.put(PX, PY, PK, 1, WHITE, '|')
  }
  for (let i = 0; i < EBULLETS; i++) {
    const b = g.eb[i]!
    const s = slots.ebullet[i]!
    if (!b.on) {
      s.hide()
      continue
    }
    project(b.x, b.y)
    const spin = Math.floor(b.age * 14) % 2
    s.put(PX, PY, PK * 1.1, 1, spin ? 0xffe14aff : WHITE, spin ? 'x' : '+')
  }

  for (let i = 0; i < SPARK_N; i++) {
    const p = g.sparks[i]!
    const s = slots.spark[i]!
    if (!p.on) {
      s.hide()
      continue
    }
    const k = p.age / p.life
    project(p.x, p.y)
    const color = sparkColor(p.color, k)
    s.put(PX, PY, PK * p.size * (1.2 - 0.6 * k), 1 - k * k, color, p.ch)
  }

  for (let i = 0; i < RINGS; i++) {
    const r = g.rings[i]!
    const s = slots.ring[i]!
    if (!r.on) {
      s.hide()
      continue
    }
    const k = r.age / r.life
    project(r.x, r.y)
    s.put(PX, PY, PK * (0.2 + (r.max - 0.2) * (1 - (1 - k) * (1 - k))), (1 - k) * 0.9)
  }
  for (let i = 0; i < BURSTS; i++) {
    const b = g.bursts[i]!
    const s = slots.burst[i]!
    if (!b.on) {
      s.hide()
      continue
    }
    const k = b.age / b.life
    project(b.x, b.y)
    s.put(PX, PY, PK * (0.6 + k * 1.4), 1 - k, burstColor(ROW_COLORS[Math.floor(i / 3)]!, k), '*')
  }
  for (let i = 0; i < POPUPS; i++) {
    const p = g.popups[i]!
    const s = slots.popup[i]!
    if (!p.on) {
      s.hide()
      continue
    }
    const k = p.age / 0.9
    project(p.x, p.y - k * 40)
    s.put(PX, PY, PK * (1 + 0.3 * (1 - k)), 1 - k * k, popupColor(0xff6ad5ff, k), p.text)
  }

  // the ship
  const show = g.dead <= 0 && (g.invuln <= 0 || Math.floor(time * 14) % 2 === 0)
  project(g.px, g.py)
  slots.ship.put(PX, PY + 4, PK, show ? 1 : 0, ORANGE)

  // HUD + overlays
  hud.update()
}

export type Hud = { update(): void }
