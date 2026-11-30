import { layoutNextLine, prepareWithSegments, type LayoutCursor, type PreparedTextWithSegments } from '@chenglou/pretext'

// Pretext for Glyphfall. The game draws everything in Droid Sans Mono, so a string's width is
// its length times one advance (1229/2048 em) and the stand-in canvas needs no native measuring
// pass. Other fonts go to whatever canvas stand-in was installed before (the reflow screens').

const FAMILY = 'GlyphMono'
const ADVANCE = 1229 / 2048
export const monoFont = (size: number) => `${size}px ${FAMILY}`
export const cw = (size: number) => size * ADVANCE

type Ctx = { font: string; letterSpacing: string; measureText(text: string): { width: number } }
type CanvasClass = (new (w: number, h: number) => { getContext(kind: string): Ctx | null }) & { glyphMono?: true }

export function installMonoCanvas() {
  const G = globalThis as { OffscreenCanvas?: CanvasClass }
  if (G.OffscreenCanvas?.glyphMono) return
  const prev = G.OffscreenCanvas
  class MonoCanvas {
    static glyphMono = true as const
    getContext() {
      let inner: Ctx | null = null
      let innerOf: CanvasClass | undefined
      return {
        font: '',
        letterSpacing: '0px',
        measureText(text: string) {
          if (this.font.includes(FAMILY)) {
            const size = parseFloat(this.font) || 12
            const width = Array.from(text).length * cw(size)
            return { width, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width, actualBoundingBoxAscent: size * 0.8, actualBoundingBoxDescent: size * 0.2 }
          }
          // Pretext makes one context for the app's life, so this one stays in charge after a
          // reflow screen installs its own canvas; other fonts go to the newest such canvas.
          const current = G.OffscreenCanvas
          const Other = current && !current.glyphMono ? current : prev
          if (Other !== innerOf) {
            innerOf = Other
            inner = Other ? new Other(1, 1).getContext('2d') : null
          }
          if (!inner) return { width: text.length * 7 }
          inner.font = this.font
          return inner.measureText(text)
        },
      }
    }
  }
  G.OffscreenCanvas = MonoCanvas as unknown as CanvasClass
}

export type BlockLine = { text: string; width: number; /** Offset of the line's first char in the block's text. */ at: number }

/**
 * A run of words laid out by pretext into lines of given widths, from which single words can be
 * shot out. Removing a word re-prepares the text and the next flow closes the gap.
 */
export class WordBlock {
  words: string[] = []
  lines: BlockLine[] = []
  private text = ''
  private starts: number[] = []
  private prepared: PreparedTextWithSegments | null = null
  constructor(
    readonly size: number,
    readonly lineH: number,
  ) {}

  get cw() {
    return cw(this.size)
  }

  set(words: readonly string[]) {
    this.words = [...words]
    this.prepare()
  }

  private prepare() {
    this.text = this.words.join(' ')
    this.starts = []
    let at = 0
    for (const w of this.words) {
      this.starts.push(at)
      at += w.length + 1
    }
    this.prepared = this.text ? prepareWithSegments(this.text, monoFont(this.size)) : null
  }

  /** Lay the words into lines; widthAt(i) gives line i's width, undefined to stop. */
  flow(widthAt: (i: number) => number | undefined) {
    this.lines = []
    if (!this.prepared) return this.lines
    let cursor: LayoutCursor | undefined
    let offset = 0
    for (let i = 0; ; i++) {
      const w = widthAt(i)
      if (w === undefined) break
      const line = layoutNextLine(this.prepared, w, cursor)
      if (!line) break
      cursor = line.end
      const text = line.text.trimEnd()
      const at = Math.max(offset, this.text.indexOf(text, offset))
      offset = at + text.length
      this.lines.push({ text, width: text.length * this.cw, at })
    }
    return this.lines
  }

  /** The word under column col of line i, or the nearest one on that line. */
  wordAt(i: number, col: number) {
    const line = this.lines[i]
    if (!line || this.words.length === 0) return -1
    const c = Math.max(0, Math.min(line.text.length - 1, col))
    const pos = line.at + c
    let best = -1
    let bestD = Infinity
    for (let k = 0; k < this.words.length; k++) {
      const s = this.starts[k]!
      const e = s + this.words[k]!.length
      if (e < line.at || s > line.at + line.text.length) continue
      const d = pos < s ? s - pos : pos >= e ? pos - e + 1 : 0
      if (d < bestD) {
        bestD = d
        best = k
      }
    }
    return best
  }

  remove(k: number) {
    const [w] = this.words.splice(k, 1)
    this.prepare()
    return w ?? ''
  }
}

/**
 * Something the story flows around: a circle of radius r, or with hh a box of half-width r and
 * half-height hh.
 */
export type Obstacle = { x: number; y: number; r: number; hh?: number }
export type Placed = { x: number; y: number; text: string; on: boolean }
export type StoryBox = { left: number; right: number; top: number; bottom: number; minSpan: number }

/**
 * Background prose that flows around obstacles, after pretext's own demos, built so that the
 * native labels never change text while it flows: a text change costs a whole-tree layout on
 * this renderer, a move does not.
 *
 * Pretext breaks the story into full-width lines once per screen size. Each line is cut into
 * chunks of a few words, and each chunk keeps its own label and its own text for good. Every flow
 * then packs a line's chunks, in order, into the spans its band leaves free between obstacles;
 * chunks that no longer fit are hidden, so an obstacle pushes words aside and swallows the
 * overflow instead of shifting every later line.
 */
export class Story {
  /** One entry per label: its fixed text and width. */
  chunks: { text: string; width: number; band: number }[] = []
  private width = -1
  private bandCount = -1
  private firstOf: number[] = []
  private blocked: [number, number][] = []
  private spans: [number, number][] = []
  constructor(
    readonly text: string,
    readonly size: number,
    readonly lineH: number,
    /** Most characters in one chunk. */
    readonly chunkChars = 16,
  ) {}

  /** Re-cut the story for a box; returns true when the chunks (and so the labels' text) changed. */
  layout(box: StoryBox, maxChunks: number) {
    const width = box.right - box.left
    const count = Math.floor((box.bottom - box.top) / this.lineH)
    if (width === this.width && count === this.bandCount) return false
    this.width = width
    this.bandCount = count
    const prepared = prepareWithSegments(this.text, monoFont(this.size))
    const k = cw(this.size)
    this.chunks = []
    this.firstOf = []
    let cursor: LayoutCursor | undefined
    for (let b = 0; b < count; b++) {
      this.firstOf.push(this.chunks.length)
      let line = layoutNextLine(prepared, width, cursor)
      if (!line) line = layoutNextLine(prepared, width, (cursor = undefined)) // loop the story
      if (!line) break
      cursor = line.end
      let piece = ''
      for (const word of line.text.trim().split(/\s+/)) {
        if (piece && piece.length + 1 + word.length > this.chunkChars) {
          this.chunks.push({ text: piece, width: piece.length * k, band: b })
          piece = word
        } else piece = piece ? `${piece} ${word}` : word
      }
      if (piece) this.chunks.push({ text: piece, width: piece.length * k, band: b })
      if (this.chunks.length >= maxChunks) {
        this.chunks.length = maxChunks
        break
      }
    }
    this.firstOf.push(this.chunks.length)
    return true
  }

  /** Place every chunk for this frame's obstacles. out[i] is chunk i. */
  flow(out: Placed[], box: StoryBox, obstacles: readonly Obstacle[]) {
    const { blocked, spans, lineH, chunks } = this
    const gap = cw(this.size)
    for (let b = 0; b + 1 < this.firstOf.length; b++) {
      const top = box.top + b * lineH
      blocked.length = 0
      for (const o of obstacles) {
        if (o.hh !== undefined) {
          if (o.y + o.hh > top && o.y - o.hh < top + lineH) blocked.push([o.x - o.r, o.x + o.r])
          continue
        }
        const dy = Math.max(0, top - o.y, o.y - (top + lineH))
        if (dy >= o.r) continue
        const half = Math.sqrt(o.r * o.r - dy * dy)
        blocked.push([o.x - half, o.x + half])
      }
      blocked.sort((p, q) => p[0] - q[0])
      spans.length = 0
      let x = box.left
      for (const [b0, b1] of blocked) {
        if (b0 - x >= box.minSpan) spans.push([x, b0])
        x = Math.max(x, b1)
      }
      if (box.right - x >= box.minSpan) spans.push([x, box.right])
      let si = 0
      let at = spans[0]?.[0] ?? 0
      for (let c = this.firstOf[b]!; c < this.firstOf[b + 1]!; c++) {
        const chunk = chunks[c]!
        while (si < spans.length && at + chunk.width > spans[si]![1]) {
          si++
          at = spans[si]?.[0] ?? 0
        }
        const p = out[c] ?? (out[c] = { x: 0, y: 0, text: '', on: false })
        p.text = chunk.text
        p.y = top
        p.on = si < spans.length
        if (!p.on) continue
        p.x = at
        at += chunk.width + gap
      }
    }
    return chunks.length
  }
}
