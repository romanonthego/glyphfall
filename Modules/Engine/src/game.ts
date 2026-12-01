import { BOSS_COLOR, DRAFTS, MORPH_DUR, REDRAFT_HITS, REDRAFT_TEXT, SERPENT_AMP, START_WAVE, BOSS_EVERY, BOSS_LH, BOSS_SIZE, BOSS_TEXT, BURSTS, CARVES, COLS, DONE_HOLD, EBULLETS, ENEMIES, FRAMES, GAP, HOME_DUR, INTROS, INTRO_LH, INTRO_LINES, INTRO_SIZE, MINIS, MINI_FRAMES, MOTHER, MOTHER_COLOR, NB, ORANGE, PBULLETS, POPUPS, RAIN_CHARS, RAIN_COLS, RAIN_LEN, RINGS, ROWS, ROW_COLORS, SHIP_CHARS, SILHOUETTE, SPARKS, SPARK_N, STORY_LH, STORY_SIZE, STORY_TEXT, TRAILS, TYPE_RATE, WHITE, pick, reseed, rnd } from './config'
import { Story, WordBlock, cw } from './prose'

// The engine asks for sounds by name and the app plugs its synth in with setSfx, so this
// package imports nothing of the app's and compiles to native code on its own.
export type Sound = 'boom' | 'boss' | 'crunch' | 'death' | 'hit' | 'pop' | 'shot' | 'wave' | 'word' | 'zap'
let sfx: (name: Sound, pitch?: number) => void = () => {}
export function setSfx(play: (name: Sound, pitch?: number) => void) {
  sfx = play
}

// The game itself: state, waves and the step that advances them. Plain logic with no renderer
// or view code, run by the frame loop in Glyphfall.tsx on both the app and the web page.

// ----- game state (module scope, owned by the frame loop) -----

export type Enemy = {
  alive: boolean
  kind: 'basic' | 'shield' | 'split' | 'mini'
  /** A shield bearer still has its brackets. */
  shield: boolean
  /** Seconds of white hit flash left before a killed enemy bursts. */
  dying: number
  state: 'wait' | 'enter' | 'form' | 'dive'
  row: number
  col: number
  slotX: number
  slotY: number
  x: number
  y: number
  t: number
  delay: number
  sx: number
  sy: number
  cx: number
  cy: number
  dur: number
  diveX: number
  diveDir: number
  fired: number
  hit: number
  /** The intro letter this enemy flies up as, and its index in the typed paragraph. */
  letter: string
  at: number
}
export type Bullet = { on: boolean; x: number; y: number; vx: number; vy: number; age: number; grazed?: boolean }

export const newEnemy = (): Enemy => ({
  alive: false,
  kind: 'basic',
  shield: false,
  dying: 0,
  state: 'wait',
  row: 0,
  col: 0,
  slotX: 0,
  slotY: 0,
  x: 0,
  y: 0,
  t: 0,
  delay: 0,
  sx: 0,
  sy: 0,
  cx: 0,
  cy: 0,
  dur: 1,
  diveX: 0,
  diveDir: 1,
  fired: 0,
  hit: 0,
  letter: '',
  at: -1,
})
export type Particle = { on: boolean; x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; color: number; ch: string; drag: number }

export const g = {
  W: 0,
  H: 0,
  time: 0,
  score: 0,
  hi: 0,
  lives: 3,
  wave: 0,
  waveT: 0,
  shake: 0,
  flash: 0,
  roll: 0,
  px: 0,
  py: 0,
  pvx: 0,
  fireCd: 0,
  invuln: 0,
  dead: 0,
  auto: true,
  touchedAt: -99,
  dragging: false,
  dragX0: 0,
  dragY0: 0,
  diveCd: 2,
  /** Kills in the current chain, and seconds since the last kill. */
  combo: 0,
  comboT: 9,
  /** Title RGB kick on big kills, decays to zero. */
  kick: 0,
  enemies: [] as Enemy[],
  minis: Array.from({ length: MINIS }, newEnemy),
  mother: { on: false, due: 0, x: 0, y: 0, vx: 0, hp: 0, hit: 0, dying: 0 },
  pb: Array.from({ length: PBULLETS }, (): Bullet => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0 })),
  eb: Array.from({ length: EBULLETS }, (): Bullet => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0 })),
  trails: Array.from({ length: TRAILS }, (): Particle => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, size: 1, color: WHITE, ch: '.', drag: 0 })),
  trailAt: 0,
  sparks: Array.from({ length: SPARK_N }, (): Particle => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, size: 1, color: WHITE, ch: '*', drag: 0 })),
  sparkAt: 0,
  popups: Array.from({ length: POPUPS }, () => ({ on: false, x: 0, y: 0, age: 0, text: '' })),
  popupAt: 0,
  rings: Array.from({ length: RINGS }, () => ({ on: false, x: 0, y: 0, age: 0, life: 0.45, max: 2.4 })),
  ringAt: 0,
  bursts: Array.from({ length: BURSTS }, () => ({ on: false, x: 0, y: 0, age: 0, life: 0.35 })),
  /** Holes blasted through the background story. */
  carves: Array.from({ length: CARVES }, () => ({ on: false, x: 0, y: 0, r: 0, age: 0, life: 1 })),
  carveAt: 0,
  rain: Array.from({ length: RAIN_COLS }, () => ({ y: 0, speed: 0, near: false, chars: [] as string[], swap: 0, lit: -1 })),
}

/** A killed enemy's letter on its way back to its hole in the strip (line li, column c). */
export type Homing = { on: boolean; ch: string; row: number; li: number; c: number; x0: number; y0: number; sway: number; t: number }

/**
 * The typed wave intro: its lines (picked letters blanked out while typing), then the strip the
 * sentence slides into, where each kill puts its letter back.
 */
export const intro = {
  on: false,
  lines: [] as string[],
  /** The lines before any letter was picked. */
  full: [] as string[],
  starts: [] as number[],
  top: 0,
  typed: 0,
  flyAt: 0,
  /** When the last letter has left and the sentence starts sliding into the strip. */
  slideAt: 0,
  maxW: 0,
  block: new WordBlock(INTRO_SIZE, INTRO_LH),
  /** The strip's lines as chars, GAP where a letter is still out. */
  strip: [] as string[][],
  /** The strip's line texts, rebuilt when a letter lands. */
  stripText: [] as string[],
  holes: 0,
  /** When the last letter landed, or 0 while holes remain. */
  doneAt: 0,
  homing: Array.from({ length: ENEMIES }, (): Homing => ({ on: false, ch: '', row: 0, li: 0, c: 0, x0: 0, y0: 0, sway: 0, t: 0 })),
}
export const boss = {
  on: false,
  /** 'paragraph' keeps the one silhouette; 'redraft' pours itself through DRAFTS as it shrinks. */
  kind: 'paragraph' as 'paragraph' | 'redraft',
  block: new WordBlock(BOSS_SIZE, BOSS_LH),
  x: 0,
  y: 0,
  t: 0,
  hit: 0,
  fireCd: 0,
  total: 0,
  /** The redraft's current draft, the one it is leaving, and how far the move between them is. */
  draft: 0,
  from: 0,
  morph: 1,
  /** Hits landed on the redraft since it last lost a word: its words take REDRAFT_HITS each. */
  chip: 0,
}
export const bossTop = () => boss.y - (boss.block.lines.length * BOSS_LH) / 2
export const story = new Story(STORY_TEXT, STORY_SIZE, STORY_LH)
export const isBossWave = (wave: number) => wave % BOSS_EVERY === 0
/** Boss waves alternate: the paragraph first, then the redraft. */
export const bossKind = (wave: number) => ((wave / BOSS_EVERY) % 2 === 1 ? 'paragraph' : 'redraft')

export function reset() {
  reseed()
  g.score = 0
  g.lives = 3
  g.wave = START_WAVE
  g.invuln = 2
  g.dead = 0
  g.px = g.W / 2
  g.py = g.H - 120
  g.combo = 0
  g.comboT = 9
  for (const b of g.pb) b.on = false
  for (const b of g.eb) b.on = false
  for (const m of g.minis) m.alive = false
  for (const c of g.carves) c.on = false
  for (let c = 0; c < RAIN_COLS; c++) {
    const r = g.rain[c]!
    r.near = c % 3 === 0
    r.y = rnd() * g.H
    r.speed = r.near ? 120 + rnd() * 90 : 45 + rnd() * 50
    r.chars = Array.from({ length: RAIN_LEN }, () => pick<string>(RAIN_CHARS))
  }
  startWave()
}

export function startWave() {
  g.wave++
  g.waveT = 0
  sfx(isBossWave(g.wave) ? 'boss' : 'wave', 1)
  g.enemies = []
  g.mother.on = false
  boss.on = false
  g.flash = Math.max(g.flash, 0.35)
  if (isBossWave(g.wave)) {
    intro.on = false
    const kind = bossKind(g.wave)
    boss.block.set((kind === 'redraft' ? REDRAFT_TEXT : BOSS_TEXT).split(' '))
    Object.assign(boss, { on: true, kind, x: g.W / 2, y: -160, t: 0, hit: 0, fireCd: 2.6, total: boss.block.words.length, draft: 0, from: 0, morph: 1, chip: 0 })
    g.mother.due = 0
    return
  }
  layIntro()
  const shape = (g.wave - 1) % 3
  const cx = g.W / 2
  const gap = Math.min(48, (g.W - 60) / COLS)
  const picked = pickLetters()
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const dc = c - (COLS - 1) / 2
      let slotY = 130 + r * 40
      if (shape === 1) slotY += Math.abs(dc) * 16 // V
      if (shape === 2) slotY += 46 - dc * dc * 5 // arc
      // cyan row: every other one carries a shield; yellow row: every third one splits
      const kind = r === 1 && c % 2 === 1 ? 'shield' : r === 2 && c % 3 === 0 ? 'split' : 'basic'
      const i = r * COLS + c
      const l = picked[i]!
      const slotX = cx + dc * gap
      g.enemies.push({
        ...newEnemy(),
        alive: true,
        kind,
        shield: kind === 'shield',
        row: r,
        col: c,
        slotX,
        slotY,
        // fly up out of the paragraph, staggered in reading order
        delay: intro.flyAt + i * 0.03,
        sx: l.x,
        sy: l.y,
        cx: (l.x + slotX) / 2 + (rnd() - 0.5) * 80,
        cy: slotY - 70,
        dur: 1.1,
        letter: l.ch,
        at: l.at,
      })
    }
  g.diveCd = intro.flyAt + 3
  g.mother.due = intro.flyAt + 6 + rnd() * 6
}

/** Set this wave's paragraph with pretext and time its typing, flight and collapse. */
export function layIntro() {
  intro.block.set(INTROS[(g.wave - 1) % INTROS.length]!.split(' '))
  intro.maxW = Math.min(g.W - 48, 360)
  intro.lines = intro.block.flow((i) => (i < INTRO_LINES ? intro.maxW : undefined)).map((l) => l.text)
  intro.starts = []
  let at = 0
  for (const t of intro.lines) {
    intro.starts.push(at)
    at += t.length
  }
  intro.top = g.H * 0.48
  intro.typed = 0
  intro.flyAt = 0.5 + at / TYPE_RATE + 0.3
  intro.slideAt = intro.flyAt + ENEMIES * 0.03 + 0.4
  intro.on = true
  intro.doneAt = 0
  for (const h of intro.homing) h.on = false
}

/**
 * Pick one letter per enemy, evenly through the paragraph, and blank them out of the typed lines
 * (the enemies draw them). What is left becomes the words that reflow when they have flown.
 */
export function pickLetters() {
  const k = cw(INTRO_SIZE)
  const pos: [number, number][] = []
  intro.lines.forEach((t, li) => {
    for (let c = 0; c < t.length; c++) if (/[A-Za-z0-9]/.test(t[c]!)) pos.push([li, c])
  })
  const chars = intro.lines.map((t) => t.split(''))
  const out = Array.from({ length: ENEMIES }, (_, i) => {
    const [li, c] = pos[Math.floor(((i + 0.5) * pos.length) / ENEMIES)]!
    const line = intro.lines[li]!
    const ch = line[c]!
    chars[li]![c] = NB
    return { ch, at: intro.starts[li]! + c, x: g.W / 2 - (line.length * k) / 2 + (c + 0.5) * k, y: intro.top + li * INTRO_LH + INTRO_LH / 2 }
  })
  intro.full = intro.lines
  intro.lines = chars.map((c) => c.join(''))
  intro.strip = chars.map((c) => c.map((ch) => (ch === NB ? GAP : ch)))
  intro.stripText = intro.strip.map((c) => c.join(''))
  intro.holes = out.length
  return out
}


// A text change makes the renderer lay the whole tree out again; a move or recolor does not.
// So a particle takes any glyph from the chars it is given, and prefers a pooled slot (a few
// past the ring cursor) that already shows one of them: most emits then write no text at all.
export const LOOKAHEAD = 16
export function claim(ps: Particle[], at: number, chars: string) {
  for (let k = 0; k < LOOKAHEAD; k++) {
    const i = (at + k) % ps.length
    if (chars.includes(ps[i]!.ch)) return i
  }
  ps[at]!.ch = pick<string>(chars)
  return at
}

/** chars: the glyphs this trail may show, one picked. */
let beat = true
export function emitTrail(x: number, y: number, color: number, chars: string, life: number, size: number, vx = 0, vy = 0) {
  if (!beat) return
  const i = claim(g.trails, g.trailAt, chars)
  const p = g.trails[i]!
  g.trailAt = (i + 1) % TRAILS
  p.on = true
  p.x = x
  p.y = y
  p.vx = vx
  p.vy = vy
  p.age = 0
  p.life = life
  p.size = size
  p.color = color
}

/** chars: the glyphs this spark may show, one picked. */
export function emitSpark(x: number, y: number, color: number, chars: string, speed: number, life: number, size: number) {
  const i = claim(g.sparks, g.sparkAt, chars)
  const p = g.sparks[i]!
  g.sparkAt = (i + 1) % SPARK_N
  const a = rnd() * Math.PI * 2
  const v = speed * (0.3 + rnd() * 0.7)
  p.on = true
  p.x = x
  p.y = y
  p.vx = Math.cos(a) * v
  p.vy = Math.sin(a) * v
  p.age = 0
  p.life = life * (0.6 + rnd() * 0.6)
  p.size = size * (0.7 + rnd() * 0.7)
  p.color = color
  p.drag = 1.6 + rnd() * 1.2
}

export function ring(x: number, y: number, max = 2.4, life = 0.45) {
  const r = g.rings[g.ringAt]!
  g.ringAt = (g.ringAt + 1) % RINGS
  Object.assign(r, { on: true, x, y, age: 0, max, life })
}

export function burst(x: number, y: number, colorIndex: number) {
  // Bursts are pre-colored, three per row color: pick a free one of that color.
  for (let k = 0; k < 3; k++) {
    const i = colorIndex * 3 + k
    const b = g.bursts[i]!
    if (!b.on || k === 2) {
      Object.assign(b, { on: true, x, y, age: 0, life: 0.35 })
      return
    }
  }
}

export function popup(x: number, y: number, text: string) {
  const p = g.popups[g.popupAt]!
  g.popupAt = (g.popupAt + 1) % POPUPS
  Object.assign(p, { on: true, x, y, age: 0, text })
}

/** Score multiplier from the kill chain: x2 from 3 kills, x3 from 8, x4 from 15. */
export const multiplier = () => (g.combo >= 15 ? 4 : g.combo >= 8 ? 3 : g.combo >= 3 ? 2 : 1)

export function award(x: number, y: number, base: number, label?: string) {
  g.combo = g.comboT < 2 ? g.combo + 1 : 1
  g.comboT = 0
  const pts = base * multiplier()
  g.score += pts
  g.hi = Math.max(g.hi, g.score)
  popup(x, y - 10, label ?? `+${pts}`)
}

/** A shot landed on line i of the boss at x: delete the word there, and the rest reflows. */
export function hitBoss(i: number, x: number) {
  const line = boss.block.lines[i]!
  const left = bossLineX(i) - line.width / 2
  const k = boss.block.wordAt(i, Math.floor((x - left) / boss.block.cw))
  if (k < 0) return
  const y = bossTop() + i * BOSS_LH + BOSS_LH / 2
  if (boss.kind === 'redraft') {
    // mid-rewrite the text is still setting, and shots glance off it
    if (boss.morph < 1) return void emitSpark(x, y, WHITE, '*', 160, 0.25, 0.8)
    // the redraft learns: every word takes more than one shot to cut
    if (++boss.chip < REDRAFT_HITS) {
      emitSpark(x, y, BOSS_COLOR, '.', 140, 0.3, 0.8)
      boss.hit = 0.03
      return
    }
    boss.chip = 0
  }
  const word = boss.block.remove(k)
  for (const ch of word) emitSpark(x, y, BOSS_COLOR, ch, 220, 0.8, 1)
  emitSpark(x, y, WHITE, '*', 200, 0.3, 0.9)
  boss.hit = 0.06
  sfx('word')
  award(x, y, 10, word)
  g.shake = Math.max(g.shake, 1.5)
  carve(x, y, 34, 0.9)
  if (boss.block.words.length === 0) killBoss()
  else if (boss.kind === 'redraft') {
    const left = boss.block.words.length / boss.total
    const want = left > 2 / 3 ? 0 : left > 1 / 3 ? 1 : 2
    if (want !== boss.draft) redraft(want)
  }
}

/** The redraft drops its outline for the next one: its words pour into the new shape. */
export function redraft(to: number) {
  boss.from = boss.draft
  boss.draft = to
  boss.morph = 0
  boss.fireCd = MORPH_DUR + 0.4
  sfx('boss', 0.7)
  popup(boss.x, boss.y - 40, DRAFTS[to]!.name)
  ring(boss.x, boss.y, 3.4, 0.6)
  carve(boss.x, boss.y, 110, 2)
  g.shake = Math.max(g.shake, 8)
  g.flash = Math.max(g.flash, 0.25)
}

/** Blast a hole of radius r through the background story; it opens fast and heals over life. */
export function carve(x: number, y: number, r: number, life: number) {
  const c = g.carves[g.carveAt]!
  g.carveAt = (g.carveAt + 1) % CARVES
  Object.assign(c, { on: true, x, y, r, age: 0, life })
}

export function killBoss() {
  boss.on = false
  sfx('boom')
  const { x, y } = boss
  for (let i = 0; i < 60; i++) emitSpark(x + (rnd() - 0.5) * 120, y + (rnd() - 0.5) * 60, i % 3 === 0 ? WHITE : BOSS_COLOR, i < 20 ? '.' : SPARKS, 420, 1.4, 1.4)
  ring(x, y, 5, 0.8)
  ring(x, y, 3.2, 0.55)
  ring(x, y, 1.8, 0.4)
  burst(x, y, 0)
  carve(x, y, 200, 3.4)
  award(x, y + 12, 5000)
  g.shake = Math.max(g.shake, 14)
  g.flash = Math.max(g.flash, 0.4)
  g.kick = 1
}

const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k))
/** Line i's width as a fraction of the boss's widest line; the redraft blends its two drafts. */
function bossFrac(i: number) {
  if (boss.kind === 'paragraph') return SILHOUETTE[i]
  const a = DRAFTS[boss.from]!.widths[i] ?? 0
  const b = DRAFTS[boss.draft]!.widths[i] ?? 0
  return a + (b - a) * easeInOut(boss.morph)
}
export const bossWidth = (i: number) => {
  const f = bossFrac(i)
  return f === undefined || f < 0.08 ? undefined : f * Math.min(g.W - 40, 330)
}
/** How much of the serpent's swing is in the current shape (0 outside the serpent). */
const serpent = () => (boss.kind !== 'redraft' ? 0 : (boss.from === 1 ? 1 - boss.morph : 0) + (boss.draft === 1 ? boss.morph : 0))
/** Centre x of the boss's line i: the serpent's lines swing out of line in a travelling wave. */
export const bossLineX = (i: number) => boss.x + Math.sin(i * 0.6 - g.time * 2.6) * SERPENT_AMP * easeInOut(serpent())

export function killEnemy(e: Enemy) {
  e.alive = false
  e.dying = 0
  const color = ROW_COLORS[e.row]!
  const frame = e.kind === 'mini' ? MINI_FRAMES[0] : FRAMES[e.row]![0]
  const n = e.kind === 'mini' ? 8 : 18
  for (let i = 0; i < n; i++) emitSpark(e.x, e.y, color, i < 6 ? frame[i % frame.length]! : SPARKS, 260, 0.9, 1.1)
  for (let i = 0; i < 6; i++) emitSpark(e.x, e.y, WHITE, '*+.', 340, 0.45, 0.8)
  ring(e.x, e.y, e.kind === 'mini' ? 1.4 : 2.4)
  burst(e.x, e.y, e.row)
  const diving = e.state === 'dive'
  sfx(diving && e.kind !== 'mini' ? 'crunch' : 'pop')
  award(e.x, e.y, e.kind === 'mini' ? 50 : diving ? 300 : e.kind === 'basic' ? 100 : 150)
  g.shake = Math.max(g.shake, diving ? 6 : 3.5)
  g.flash = Math.max(g.flash, 0.06)
  if (diving && e.kind !== 'mini') g.kick = Math.max(g.kick, 0.7)
  if (e.kind === 'split') for (const side of [-1, 1]) spawnMini(e, side)
  if (e.kind !== 'mini') sendHome(e)
}

/** Fly a killed enemy's letter back to its hole in the strip. */
export function sendHome(e: Enemy) {
  if (!intro.on || e.at < 0) return
  let li = intro.starts.length - 1
  while (li > 0 && intro.starts[li]! > e.at) li--
  const c = e.at - intro.starts[li]!
  const h = intro.homing.find((h) => !h.on)
  const ch = intro.full[li]?.[c]
  if (!h || !ch) return
  Object.assign(h, { on: true, ch, row: e.row, li, c, x0: e.x, y0: e.y, sway: (rnd() - 0.5) * 160, t: 0 })
}

/** Move the homing letters; a landed one fills its hole, and the last hole ends the wave. */
function stepHoming(dt: number) {
  for (const h of intro.homing) {
    if (!h.on) continue
    const was = h.t
    h.t += dt / HOME_DUR
    if (was < 1 && h.t >= 1) {
      const line = intro.strip[h.li]!
      line[h.c] = h.ch
      intro.stripText[h.li] = line.join('')
      if (--intro.holes <= 0) intro.doneAt = g.waveT
    }
    if (h.t >= 1.4) h.on = false
  }
}

export function spawnMini(from: Enemy, side: number) {
  const m = g.minis.find((m) => !m.alive)
  if (!m) return
  Object.assign(m, newEnemy(), {
    alive: true,
    kind: 'mini',
    state: 'dive',
    row: from.row,
    x: from.x + side * 8,
    y: from.y,
    sx: from.x + side * 8,
    sy: from.y,
    diveX: g.px + side * 70,
    diveDir: side,
    dur: 1.5 + rnd() * 0.3,
    fired: 2, // minis do not shoot
  })
}

/** A player bullet landed on e: strip a shield, or start the white flash that ends in a kill. */
export function hitEnemy(e: Enemy) {
  e.hit = 0.07
  if (e.shield) {
    e.shield = false
    sfx('hit')
    for (const ch of '()()') emitSpark(e.x, e.y, ROW_COLORS[e.row]!, ch, 200, 0.5, 1)
    ring(e.x, e.y, 1.2, 0.25)
    return
  }
  e.dying = 0.07
}

export function killMother() {
  const m = g.mother
  m.on = false
  sfx('boom')
  for (let i = 0; i < 40; i++) emitSpark(m.x, m.y, i % 3 === 0 ? WHITE : MOTHER_COLOR, i < 14 ? MOTHER[i % MOTHER.length]! : SPARKS, 360, 1.2, 1.3)
  ring(m.x, m.y, 4, 0.6)
  ring(m.x, m.y, 2.6, 0.4)
  burst(m.x, m.y, 0)
  carve(m.x, m.y, 120, 2.4)
  award(m.x, m.y + 12, 1000)
  g.shake = Math.max(g.shake, 9)
  g.flash = Math.max(g.flash, 0.2)
  g.kick = 1
}

export function killPlayer() {
  sfx('death')
  for (let i = 0; i < 70; i++) emitSpark(g.px, g.py, i % 4 === 0 ? WHITE : ORANGE, SHIP_CHARS + SPARKS, 380, 1.5, 1.4)
  ring(g.px, g.py, 4, 0.7)
  ring(g.px, g.py, 2.5, 0.5)
  burst(g.px, g.py, 2)
  carve(g.px, g.py, 110, 2.2)
  g.shake = 16
  g.flash = 0.6
  g.lives--
  g.dead = 1.4
  for (const b of g.eb) b.on = false
}

export function fireEnemy(x: number, y: number, aim: boolean) {
  const b = g.eb.find((b) => !b.on)
  if (!b) return
  const speed = 210 + g.wave * 12
  let vx = (rnd() - 0.5) * 60
  let vy = speed
  if (aim) {
    const dx = g.px - x
    const dy = g.py - y
    const d = Math.hypot(dx, dy) || 1
    vx = (dx / d) * speed
    vy = Math.max(80, (dy / d) * speed)
  }
  Object.assign(b, { on: true, x, y, vx, vy, age: 0, grazed: false })
  sfx('zap')
}

export function bezier(a: number, c: number, b: number, t: number) {
  const u = 1 - t
  return u * u * a + 2 * u * t * c + t * t * b
}

export function step(dt: number) {
  // Trails are dropped at most 60 times a second, so a 120 Hz screen draws the same ribbons
  // (and the same native writes) as a 60 Hz one instead of twice as many.
  beat = Math.floor((g.time + dt) * 60) !== Math.floor(g.time * 60)
  g.time += dt
  g.waveT += dt
  const time = g.time
  intro.typed = (g.waveT - 0.5) * TYPE_RATE
  if (boss.on) boss.block.flow(bossWidth)

  // ---- player: autopilot or drag ----
  if (!g.dragging && time - g.touchedAt > 4) g.auto = true
  const lowY = g.H - 120
  if (g.dead > 0) {
    g.dead -= dt
    if (g.dead <= 0) {
      if (g.lives <= 0) reset()
      g.px = g.W / 2
      g.py = lowY
      g.invuln = 2.2
    }
  } else if (g.auto) {
    // Track the most threatening enemy (divers first, then the lowest), dodge close bullets.
    // against the boss, sweep under it to carve the paragraph from the sides in
    let tx = boss.on ? boss.x + Math.sin(time * 1.4) * Math.min(g.W - 40, 330) * 0.4 : g.W / 2 + Math.sin(time * 0.7) * g.W * 0.25
    let best = -1
    for (const e of g.enemies) {
      if (!e.alive || e.state === 'wait') continue
      const score = e.y + (e.state === 'dive' ? 400 : 0) - Math.abs(e.x - g.px) * 0.4
      if (score > best) {
        best = score
        tx = e.x
      }
    }
    for (const b of g.eb) {
      if (!b.on) continue
      const ahead = g.py - b.y
      const dx = b.x + b.vx * (ahead / Math.max(60, b.vy)) - g.px
      if (ahead > -10 && ahead < 170 && Math.abs(dx) < 34) tx = g.px - Math.sign(dx || 1) * 90
    }
    const want = Math.max(-430, Math.min(430, (tx - g.px) * 6))
    g.pvx += (want - g.pvx) * Math.min(1, dt * 10)
    g.px += g.pvx * dt
    g.py += (lowY + Math.sin(time * 1.3) * 18 - g.py) * Math.min(1, dt * 3)
  }
  g.px = Math.max(30, Math.min(g.W - 30, g.px))
  g.py = Math.max(g.H * 0.45, Math.min(g.H - 60, g.py))
  g.invuln = Math.max(0, g.invuln - dt)
  g.roll += (-g.pvx * 0.05 + Math.sin(time * 0.45) * 14 - g.roll) * Math.min(1, dt * 3)

  // auto-fire, twin streams
  g.fireCd -= dt
  if (g.dead <= 0 && g.fireCd <= 0) {
    g.fireCd = 0.11
    sfx('shot')
    for (const side of [-8, 8]) {
      const b = g.pb.find((b) => !b.on)
      if (b) Object.assign(b, { on: true, x: g.px + side, y: g.py - 26, vx: 0, vy: -760, age: 0 })
    }
  }
  // exhaust: two nozzles taking turns, with the odd white-hot flicker
  if (g.dead <= 0) {
    const nozzle = Math.floor(time * 60) % 2 ? -10 : 10
    const hot = rnd() < 0.12
    emitTrail(g.px + nozzle + (rnd() - 0.5) * 4, g.py + 26, hot ? WHITE : ORANGE, "'.:", hot ? 0.2 : 0.3, hot ? 1 : 0.85, (rnd() - 0.5) * 20, 150 + rnd() * 40)
  }

  // ---- enemies ----
  const cx = g.W / 2
  const sway = Math.sin(time * 0.8) * 26
  const breathe = 1 + Math.sin(time * 1.3) * 0.06
  let alive = 0
  let formed: Enemy[] = []
  collectFoes()
  for (const e of foes) {
    if (!e.alive) continue
    alive++
    // hit-stop: a killed enemy holds still, white, for a couple of frames before it bursts
    if (e.dying > 0) {
      e.dying -= dt
      if (e.dying <= 0) killEnemy(e)
      continue
    }
    const fx = cx + (e.slotX - cx) * breathe + sway
    const fy = e.slotY + Math.sin(time * 1.7 + e.col * 0.8) * 5
    if (e.state === 'wait') {
      e.delay -= dt
      if (e.delay <= 0) {
        e.state = 'enter'
        e.t = 0
      }
      continue
    }
    if (e.state === 'enter') {
      e.t += dt / e.dur
      const t = Math.min(1, e.t)
      const s = t * t * (3 - 2 * t)
      e.x = bezier(e.sx, e.cx, fx, s)
      e.y = bezier(e.sy, e.cy, fy, s)
      emitTrail(e.x, e.y, ROW_COLORS[e.row]!, SPARKS, 0.55, 1.1)
      if (e.letter && t >= 0.8) e.letter = '' // the letter turns into its frame near the slot
      if (t >= 1) e.state = 'form'
    } else if (e.state === 'form') {
      e.x = fx
      e.y = fy
      formed.push(e)
      if (rnd() < dt * (0.05 + g.wave * 0.012)) fireEnemy(e.x, e.y + 12, false)
    } else {
      // dive: sweep down toward where the ship was, weaving
      e.t += dt / e.dur
      const t = e.t
      e.x = e.sx + (e.diveX - e.sx) * t + Math.sin(t * Math.PI * 2.4) * 90 * e.diveDir
      e.y = e.sy + (g.H + 90 - e.sy) * t * t * (1.6 - 0.6 * t) - Math.sin(t * Math.PI) * 60
      emitTrail(e.x, e.y, ROW_COLORS[e.row]!, SPARKS, 0.6, 1.2)
      if (Math.floor(time * 60) % 2 === 0) emitTrail(e.x, e.y, WHITE, '.', 0.25, 0.7)
      if ((e.fired === 0 && t > 0.18) || (e.fired === 1 && t > 0.38)) {
        e.fired++
        fireEnemy(e.x, e.y + 12, true)
      }
      if (t >= 1 && e.kind === 'mini') e.alive = false
      else if (t >= 1) {
        e.state = 'enter'
        e.t = 0
        e.sx = e.slotX
        e.sy = -40
        e.cx = e.slotX + (rnd() - 0.5) * 200
        e.cy = 40
        e.dur = 1.1
      }
    }
    e.hit = Math.max(0, e.hit - dt)
    // ram the player
    if (g.dead <= 0 && g.invuln <= 0 && Math.abs(e.x - g.px) < 22 && Math.abs(e.y - g.py) < 20) {
      killEnemy(e)
      killPlayer()
    }
  }
  g.diveCd -= dt
  if (g.diveCd <= 0 && formed.length > 0) {
    g.diveCd = Math.max(0.5, 1.9 - g.wave * 0.15) * (0.6 + rnd() * 0.8)
    const count = g.wave >= 3 && rnd() < 0.4 ? 2 : 1
    for (let k = 0; k < count && formed.length > 0; k++) {
      const i = Math.floor(rnd() * formed.length)
      const e = formed[i]!
      formed.splice(i, 1)
      e.state = 'dive'
      e.t = 0
      e.sx = e.x
      e.sy = e.y
      e.diveX = g.px + (rnd() - 0.5) * 80
      e.diveDir = e.x < cx ? 1 : -1
      e.dur = 2.4 + rnd() * 0.8
      e.fired = 0
    }
  }

  // ---- the paragraph boss: drops in, sways, fires from its bottom line ----
  if (boss.on) {
    alive++
    boss.t += dt
    const k = Math.min(1, boss.t / 1.6)
    const ease = 1 - (1 - k) * (1 - k) * (1 - k)
    const draft = boss.kind === 'redraft' ? boss.draft : -1
    boss.morph = Math.min(1, boss.morph + dt / MORPH_DUR)
    // the wall leans in on the ship; the serpent slithers wide and quick
    boss.y = -160 + 400 * ease + (draft === 2 ? 70 * easeInOut(boss.morph) : 0)
    boss.x = g.W / 2 + Math.sin(time * (draft === 1 ? 1.3 : 0.6)) * g.W * (draft === 1 ? 0.22 : draft === 2 ? 0.06 : 0.18) * k
    boss.hit = Math.max(0, boss.hit - dt)
    boss.fireCd -= dt
    const lines = boss.block.lines
    if (draft >= 1 && boss.fireCd <= 0 && lines.length > 0) {
      const n = lines.length
      const y = bossTop() + n * BOSS_LH
      if (draft === 1) {
        // the serpent spits a quick aimed pair from its tail
        boss.fireCd = Math.max(0.3, 0.7 - g.wave * 0.02) * (0.7 + rnd() * 0.6)
        fireEnemy(bossLineX(n - 1), y, true)
        if (rnd() < 0.5) fireEnemy(bossLineX(n - 1) + (rnd() - 0.5) * 20, y, true)
      } else {
        // the wall drops a curtain of straight shots along its whole width
        boss.fireCd = Math.max(0.6, 1.2 - g.wave * 0.02) * (0.8 + rnd() * 0.4)
        const w = lines[n - 1]!.width
        const off = rnd() * 0.25
        for (let s = 0; s < 4; s++) fireEnemy(boss.x - w / 2 + w * (off + s * 0.25), y, false)
      }
    } else if (boss.fireCd <= 0 && lines.length > 0) {
      boss.fireCd = Math.max(0.35, 0.9 - g.wave * 0.03) * (0.7 + rnd() * 0.6)
      const last = lines[lines.length - 1]!
      const y = bossTop() + lines.length * BOSS_LH
      fireEnemy(boss.x + (rnd() - 0.5) * last.width, y, true)
      if (rnd() < 0.3) for (const side of [-1, 1]) fireEnemy(boss.x + side * last.width * 0.4, y, false)
    }
  }
  if (intro.on) stepHoming(dt)
  // a letter that found no homing slot must not hold the wave open
  if (alive === 0 && intro.on && intro.doneAt === 0 && !intro.homing.some((h) => h.on)) intro.doneAt = g.waveT
  // a prose wave ends once its sentence is whole again and has had a beat on screen
  if (alive === 0 && g.waveT > 1 && (!intro.on || (intro.doneAt > 0 && g.waveT > intro.doneAt + DONE_HOLD))) startWave()

  // ---- mothership: crosses the top once per wave ----
  const m = g.mother
  if (!m.on && m.due > 0 && g.waveT >= m.due) {
    const fromLeft = rnd() < 0.5
    Object.assign(m, { on: true, due: 0, x: fromLeft ? -60 : g.W + 60, vx: fromLeft ? 70 : -70, hp: 3, hit: 0 })
  }
  if (m.on) {
    m.x += m.vx * dt
    m.y = 92 + Math.sin(time * 2.2) * 4
    m.hit = Math.max(0, m.hit - dt)
    if (Math.floor(time * 60) % 3 === 0) emitTrail(m.x - Math.sign(m.vx) * 30, m.y, MOTHER_COLOR, '.:-', 0.5, 0.9)
    if (m.x < -80 || m.x > g.W + 80) m.on = false
  }

  // ---- bullets ----
  for (const b of g.pb) {
    if (!b.on) continue
    b.y += b.vy * dt
    b.age += dt
    if (b.y < -30) {
      b.on = false
      continue
    }
    emitTrail(b.x, b.y + 6, 0x5ff3ffff, '|:.', 0.16, 0.8)
    for (const e of foes) {
      if (!e.alive || e.state === 'wait' || e.dying > 0) continue
      if (Math.abs(b.x - e.x) < (e.kind === 'mini' ? 12 : 17) && Math.abs(b.y - e.y) < 14) {
        b.on = false
        hitEnemy(e)
        break
      }
    }
    if (b.on && boss.on && boss.t > 1) {
      const i = Math.floor((b.y - bossTop()) / BOSS_LH)
      const line = boss.block.lines[i]
      if (line && Math.abs(b.x - bossLineX(i)) < line.width / 2) {
        b.on = false
        hitBoss(i, b.x)
      }
    }
    if (b.on && m.on && Math.abs(b.x - m.x) < 34 && Math.abs(b.y - m.y) < 12) {
      b.on = false
      m.hit = 0.07
      for (let i = 0; i < 5; i++) emitSpark(b.x, b.y, MOTHER_COLOR, SPARKS, 180, 0.4, 0.9)
      if (--m.hp <= 0) killMother()
    }
  }
  for (const b of g.eb) {
    if (!b.on) continue
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.age += dt
    if (b.y > g.H + 30 || b.x < -30 || b.x > g.W + 30) {
      b.on = false
      continue
    }
    if (Math.floor(b.age * 60) % 2 === 0) emitTrail(b.x, b.y, 0xffe14aff, '.', 0.3, 0.8)
    if (g.dead <= 0 && g.invuln <= 0 && Math.abs(b.x - g.px) < 12 && Math.abs(b.y - g.py) < 14) {
      b.on = false
      killPlayer()
    } else if (!b.grazed && g.dead <= 0 && Math.abs(b.y - g.py) < 14 && Math.abs(b.x - g.px) < 30) {
      // near miss
      b.grazed = true
      const sx = g.px + Math.sign(b.x - g.px) * 16
      emitSpark(sx, g.py - 8, 0xffe14aff, '!', 90, 0.45, 1.1)
      emitSpark(sx, g.py - 8, WHITE, '!', 60, 0.3, 0.9)
    }
  }

  // ---- particles ----
  for (const p of g.trails) {
    if (!p.on) continue
    p.age += dt
    if (p.age >= p.life) p.on = false
    p.x += p.vx * dt
    p.y += p.vy * dt
  }
  for (const p of g.sparks) {
    if (!p.on) continue
    p.age += dt
    if (p.age >= p.life) p.on = false
    const d = Math.exp(-p.drag * dt)
    p.vx *= d
    p.vy = p.vy * d + 40 * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
  }
  for (const r of g.rings) if (r.on && (r.age += dt) >= r.life) r.on = false
  for (const b of g.bursts) if (b.on && (b.age += dt) >= b.life) b.on = false
  for (const c of g.carves) if (c.on && (c.age += dt) >= c.life) c.on = false
  for (const p of g.popups) if (p.on && (p.age += dt) >= 0.9) p.on = false
  const rainK = Math.min(2.2, 1 + 0.12 * (g.wave - 1))
  for (const r of g.rain) {
    r.y += r.speed * rainK * dt
    if (r.y - RAIN_LEN * 18 > g.H) r.y = -rnd() * 200
    // The flicker is a lit glyph that hops along the column, a recolor; the glyphs themselves
    // stay fixed from the start, since each text change costs a layout pass.
    r.swap -= dt
    if (r.swap <= 0) {
      r.swap = 0.08 + rnd() * 0.2
      r.lit = rnd() < 0.7 ? 1 + Math.floor(rnd() * (RAIN_LEN - 1)) : -1
    }
  }
  g.shake *= Math.exp(-dt * 7)
  g.flash *= Math.exp(-dt * 9)
  g.kick *= Math.exp(-dt * 5)
  g.comboT += dt
}

/** The wave's formation and the splitters' minis as one list, rebuilt once per step. */
export const foes: Enemy[] = []
export function collectFoes() {
  foes.length = 0
  for (const e of g.enemies) foes.push(e)
  for (const e of g.minis) foes.push(e)
}
