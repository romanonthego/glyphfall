// Glyphfall's tuning: colors, glyph sets, texts, pool sizes and the seeded random source. No
// renderer code, so the app and the web page share it as is.

// Packed 0xRRGGBBAA helpers.
export function hsl(h: number, s: number, l: number): number {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255)
  }
  return ((f(0) << 24) | (f(8) << 16) | (f(4) << 8) | 255) >>> 0
}
export function mix(a: number, b: number, t: number): number {
  const ch = (shift: number) => {
    const x = (a >>> shift) & 255
    const y = (b >>> shift) & 255
    return Math.round(x + (y - x) * t) & 255
  }
  return ((ch(24) << 24) | (ch(16) << 16) | (ch(8) << 8) | 255) >>> 0
}
export const hex = (c: number) => `#${(c >>> 0).toString(16).padStart(8, '0')}`

// A fade over a glyph's life, quantized to RAMP steps and built once per base colour. A glyph's
// colour then changes, and costs a bridge call, only when it crosses a step, and the frame loop
// does a table lookup instead of a mix per glyph.
export const RAMP = 10
export function ramps(f: (base: number, k: number) => number) {
  const cache = new Map<number, Uint32Array>()
  return (base: number, k: number) => {
    let r = cache.get(base)
    if (!r) {
      r = new Uint32Array(RAMP)
      for (let i = 0; i < RAMP; i++) r[i] = f(base, (i + 0.5) / RAMP)
      cache.set(base, r)
    }
    return r[Math.max(0, Math.min(RAMP - 1, Math.floor(k * RAMP)))]!
  }
}

// Seeded so attract mode plays the same every run.
export function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
let seeded = mulberry32(7)
/** The game's random source; reseed() restarts the sequence, so attract mode replays. */
export const rnd = () => seeded()
export function reseed() {
  seeded = mulberry32(7)
}
export const pick = <T,>(xs: readonly T[] | string) => xs[Math.floor(rnd() * xs.length)] as T

export const WHITE = 0xffffffff
export const ORANGE = 0xff9a3cff
export const ROW_HUES = [312, 186, 52, 268] // magenta, cyan, yellow, violet
export const ROW_COLORS = ROW_HUES.map((h) => hsl(h, 1, 0.62))
export const COLS = 7
export const ROWS = 4
export const ENEMIES = COLS * ROWS
export const FRAMES: [string, string][] = [
  ['/o\\', '\\o/'],
  ['{#}', '}#{'],
  ['<=>', '>=<'],
  ['[X]', ']x['],
]
// Variants. A shield bearer loses its brackets on the first hit; a splitter dies into two minis
// that dive at once; the mothership crosses the top once a wave.
export const SHIELD_FRAMES: [string, string] = ['({#})', '(}#{)']
export const SPLIT_FRAMES: [string, string] = ['<%>', '>%<']
export const MINI_FRAMES: [string, string] = ['<>', '><']
export const MOTHER = '<<=O=>>'
export const MOTHER_COLOR = 0xff6ad5ff
export const MINIS = 8
// Every row is padded to seven cells with no-break spaces: a centred Text drops plain trailing
// spaces, which shifted the short rows right.
export const NB = '\u00a0'
export const SHIP = [`${NB}${NB}/^\\${NB}${NB}`, '_/|#|\\_', '<={O}=>', `${NB}^^${NB}^^${NB}`].join('\n')
export const SHIP_CHARS = '/^\\_|#<={O}>'
export const SPARKS = '*+x#%.:\'`~'
export const RAIN_CHARS = 'sky:01+#=*<>/\\|-.'

// ----- prose, laid out by pretext -----

// Each wave types one of these in. Its letters fly up to become the formation, then the sentence,
// holes and all, slides down into a dim strip under the ship. Each kill sends its letter home to
// its hole; the last one completes the sentence and the next wave starts.
export const INTROS = [
  'They came down the margins in single file, counting in hex. Every one of them used to be a letter in a sentence like this one.',
  'Nobody proofread the sky. The typos learned to fly, then to aim, and now they hold formation over the last clean paragraph.',
  'This line was going to be about calm. Then the vowels left, the consonants followed, and the full stops started shooting.',
  'Somewhere a printer is still running. It prints only invaders now, two hundred a minute, in a font nobody asked for.',
  'Read faster. Each word you finish is one more ship. Each ship you burn is one more word that never gets to end its sentence.',
]
export const INTRO_SIZE = 14
export const INTRO_LH = 20
export const INTRO_LINES = 9
export const TYPE_RATE = 75
export const STRIP_ALPHA = 0.5
export const STRIP_COLOR = 0xc9d3ffff
export const STRIP_SCALE = 0.75
/** What a hole in the strip shows until its letter comes home. */
export const GAP = '_'
/** Seconds a killed enemy's letter takes to fly home, and the held beat once the sentence is whole. */
export const HOME_DUR = 0.6
export const DONE_HOLD = 1.2

// Every BOSS_EVERY waves the enemy is a paragraph set into a silhouette by per-line widths. Each
// hit deletes a word, the rest reflows to fill the hole, and the word count is its health.
export const BOSS_EVERY = 4
export const BOSS_TEXT =
  'I am the paragraph you skipped. I was the terms and conditions, the footnote, the long email you meant to answer, the manual nobody opened. Every unread word ended up here, packed tight, and we have been waiting at the top of the page for a reader to come back. You can shoot us one at a time. We will close ranks after every hole, because that is what text does: it reflows, it fills the gap, it pretends nothing was ever there. Keep firing. Somewhere near the end there is a full stop, and it is the only thing in here that has ever wanted you to win. When the last word goes the page will be blank, and blank pages are where the next ones start.'
export const BOSS_SIZE = 12
export const BOSS_LH = 14
export const SILHOUETTE = [0.3, 0.5, 0.7, 0.9, 1, 1, 0.85, 1, 0.8, 0.55, 0.35]
export const BOSS_COLOR = 0xff6ad5ff
// Armour on the paragraph's edges: a cap on each side of every line, following the silhouette
// (sloping in at the top and bottom, plated and winged where it is widest), plus a crown over the
// first line and teeth under the last. Each piece keeps its text for good, so only moves and
// colours cross the bridge.
export const BOSS_CAPS: readonly (readonly [string, string])[] = [
  ['/', '\\'],
  ['/', '\\'],
  ['/{', '}\\'],
  ['<{', '}>'],
  ['=[', ']='],
  ['-=[', ']=-'],
  ['\\{', '}/'],
  ['<=[', ']=>'],
  ['\\{', '}/'],
  ['\\', '/'],
  ['\\', '/'],
]
export const BOSS_CROWN = '._/^\\_.'
export const BOSS_JAW = "v'v'v'v"

// Every other boss wave brings the REDRAFT: a paragraph that rewrites its own outline. It starts
// as a skull, and at two thirds and one third of its words it pours itself into a new shape (a
// swaying serpent, then a wall), so the hit zones and how it fights change with each draft.
export const REDRAFT_TEXT =
  'Draft one was a threat. Draft two will be worse, because I learn from every word you take. I am the essay rewritten at three in the morning, the cover letter edited until it said nothing, the message typed and deleted and typed again. Each time you cut me I reshape what is left. I have been a face, a fist, a river, a fence. Shoot the margins and I will move them. Shoot the centre and I will close it. The only shape I cannot take is an empty page, and you are the one person here who seems to want to see it. Fine. Make me shorter. Every great text got there the same way.'
export type Draft = { name: string; widths: readonly number[]; caps: readonly [string, string]; crown: string; jaw: string }
export const DRAFTS: readonly Draft[] = [
  { name: 'SKULL', widths: [0.45, 0.75, 0.92, 1, 1, 1, 0.95, 0.7, 0.62, 0.7, 0.55, 0.38], caps: ['(', ')'], crown: '.-~~~-.', jaw: "'v'v'v'" },
  { name: 'SERPENT', widths: [0.3, 0.42, 0.42, 0.42, 0.42, 0.42, 0.42, 0.42, 0.42, 0.38, 0.3, 0.2], caps: ['~', '~'], crown: '(o o)', jaw: '~v~' },
  { name: 'WALL', widths: [1.08, 1.08, 1.08, 1.08, 1.08, 1.08, 0, 0, 0, 0, 0, 0], caps: ['[#', '#]'], crown: '_|_|_|_|_|_', jaw: '|||||||||' },
]
/** Sideways swing of the serpent's lines, in px at full morph. */
export const SERPENT_AMP = 70
export const MORPH_DUR = 0.9
/** Shots per word on the redraft. At one it fell in about six seconds of auto-fire. */
export const REDRAFT_HITS = 3
export const BOSS_ROWS = Math.max(SILHOUETTE.length, ...DRAFTS.map((d) => d.widths.length))
/** First wave on a fresh game; raise it to jump straight to a boss while testing. */
export const START_WAVE = 0

// The story behind everything. Left on all the time, even at 6%, it read as noise behind the
// play, so it stays dark and only shows where a blast carves a hole in it: the text parts around
// the hole, lit near its edge, and closes back over it as the hole heals.
export const STORY_ON = true
/** Peak alpha of story text at a carve's edge, and how far past the edge the light reaches. */
export const CARVE_ALPHA = 0.42
export const CARVE_REACH = 90
export const STORY_TEXT =
  'In the beginning there was a blank page and a blinking cursor, and the cursor was lonely. It typed a letter to keep itself company, then another, and the letters liked each other enough to make a word. Words made sentences, sentences made paragraphs, and the paragraphs grew until they filled the screen from margin to margin. Then a stray glyph slipped out of a line break and found that it could fly. It told the others. Soon whole rows were lifting off the page, curling into brackets and arrows and little hashed crowns, and lining up in formation above the last paragraph still lying flat. The cursor watched from the bottom of the screen. It had a ship now, made of slashes and carets, and one rule left over from the old days: every line you clear, you get to keep. So it fires, and the text that is left keeps moving out of the way, flowing around the fighting the way water moves around stones, still trying to tell this story to anyone who is reading instead of playing. '
export const STORY_SIZE = 10
export const STORY_LH = 14
export const STORY_N = 280
export const STORY_COLOR = 0x8a93c8ff


// Pool sizes. Roughly 1,200 native views, most of them moving every frame.
export const RAIN_COLS = 26
export const RAIN_LEN = 7
/** A rain column's container: the near spacing (18 px) times its length. */
export const RAIN_H = RAIN_LEN * 18
export const TRAILS = 460
export const SPARK_N = 300
export const PBULLETS = 40
export const EBULLETS = 44
export const POPUPS = 10
export const RINGS = 10
export const BURSTS = 12
export const CARVES = 6
export const GRID_LINES = 9
