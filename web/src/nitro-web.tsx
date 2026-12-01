import { createContext, useCallback, useContext, useRef, type CSSProperties, type ReactNode, type Ref } from 'react'

// A small stand-in for the parts of react-nitro-renderer that Glyphfall uses, drawn with the DOM.
// Vite aliases `react-nitro-renderer` to this file, so the game's screen file runs unchanged:
// View and Text become absolutely laid-out divs, and a ref is a handle with the same imperative
// setters (opacity, text, color, setTranslation, setScale, getFrame) the native views have.
// Moves and scales go through a translate3d transform, so they stay on the compositor.

// Measured in Chrome: a plain 2D translate plus `contain: strict` on fixed-size glyphs ran
// about 10% faster than translate3d (which makes every moving glyph its own layer).
// ?t=3d and ?c=0 switch back, for comparing.
const PARAMS = new URLSearchParams(location.search)
const MODE = PARAMS.get('t') ?? '2d'
const CONTAIN = PARAMS.get('c') !== '0'

type Color = number | string
const colorCss = (c: Color) =>
  typeof c === 'string' ? c : `rgba(${c >>> 24},${(c >>> 16) & 255},${(c >>> 8) & 255},${((c & 255) / 255).toFixed(3)})`

export class ViewHandle {
  private tx = 0
  private ty = 0
  private sx = 1
  private sy = 1
  private o = 1
  private t = ''
  private c: Color = 0
  constructor(readonly el: HTMLElement) {}
  get opacity() {
    return this.o
  }
  set opacity(v: number) {
    this.o = v
    this.el.style.opacity = String(v)
  }
  get text() {
    return this.t
  }
  set text(v: string) {
    this.t = v
    this.el.textContent = v
  }
  get color() {
    return this.c
  }
  set color(v: Color) {
    this.c = v
    this.el.style.color = colorCss(v)
  }
  setBackgroundColor(c: Color) {
    this.el.style.backgroundColor = colorCss(c)
  }
  setTranslation(x: number, y: number, _z: number) {
    this.tx = x
    this.ty = y
    this.transform()
  }
  setScale(x: number, y: number, _z: number) {
    this.sx = x
    this.sy = y
    this.transform()
  }
  private transform() {
    this.el.style.transform = MODE === '2d' ? `translate(${this.tx}px,${this.ty}px) scale(${this.sx},${this.sy})` : `translate3d(${this.tx}px,${this.ty}px,0) scale(${this.sx},${this.sy})`
  }
  /** In the view's own (unscaled) units, like the native frame. */
  getFrame() {
    return { x: this.el.offsetLeft, y: this.el.offsetTop, width: this.el.offsetWidth, height: this.el.offsetHeight }
  }
}
export type ViewRef = ViewHandle

// ----- gestures -----

export enum GestureRecognizerState {
  Possible,
  Began,
  Changed,
  Ended,
  Cancelled,
  Failed,
}

/**
 * A pan from a pointer (mouse, touch, pen), or from the arrow keys and WASD, which drive a
 * virtual finger. The game only ever sees a pan, so the keyboard needs no game code.
 */
export class PanGestureRecognizer {
  onPan?: (r: PanGestureRecognizer) => void
  state = GestureRecognizerState.Possible
  private dx = 0
  private dy = 0
  private pointer: number | undefined
  private last = { x: 0, y: 0 }
  private keys = new Set<string>()
  private keyFrame = 0

  translation(_inParent: ViewHandle) {
    return { x: this.dx, y: this.dy }
  }

  private fire(state: GestureRecognizerState) {
    this.state = state
    this.onPan?.(this)
  }

  /** Wire to an element; returns the detach. */
  attach(el: HTMLElement) {
    // Pointer deltas arrive in screen px; the stage may be CSS-scaled, so convert to view units.
    const unit = () => el.offsetWidth / (el.getBoundingClientRect().width || 1)
    const down = (e: PointerEvent) => {
      if (this.pointer !== undefined) return
      this.pointer = e.pointerId
      el.setPointerCapture(e.pointerId)
      this.endKeys()
      this.dx = this.dy = 0
      this.last = { x: e.clientX, y: e.clientY }
      this.fire(GestureRecognizerState.Began)
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== this.pointer) return
      const k = unit()
      this.dx += (e.clientX - this.last.x) * k
      this.dy += (e.clientY - this.last.y) * k
      this.last = { x: e.clientX, y: e.clientY }
      this.fire(GestureRecognizerState.Changed)
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId !== this.pointer) return
      this.pointer = undefined
      this.fire(e.type === 'pointercancel' ? GestureRecognizerState.Cancelled : GestureRecognizerState.Ended)
    }
    const MOVES: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
      KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1],
    }
    const SPEED = 300 // view units per second, before the game's own 1.2x
    let lastT = 0
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastT) / 1000)
      lastT = now
      let vx = 0
      let vy = 0
      for (const k of this.keys) {
        vx += MOVES[k]![0]
        vy += MOVES[k]![1]
      }
      this.dx += vx * SPEED * dt
      this.dy += vy * SPEED * dt
      this.fire(GestureRecognizerState.Changed)
      this.keyFrame = requestAnimationFrame(tick)
    }
    const keydown = (e: KeyboardEvent) => {
      if (!MOVES[e.code] || this.pointer !== undefined) return
      e.preventDefault()
      if (this.keys.has(e.code)) return
      if (this.keys.size === 0) {
        this.dx = this.dy = 0
        this.fire(GestureRecognizerState.Began)
        lastT = performance.now()
        this.keyFrame = requestAnimationFrame(tick)
      }
      this.keys.add(e.code)
    }
    const keyup = (e: KeyboardEvent) => {
      if (!this.keys.delete(e.code) || this.keys.size > 0) return
      this.endKeys(GestureRecognizerState.Ended)
    }
    const blur = () => this.endKeys(GestureRecognizerState.Cancelled)
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', blur)
    return () => {
      this.endKeys()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', blur)
    }
  }

  private endKeys(state?: GestureRecognizerState) {
    if (this.keys.size === 0 && !this.keyFrame) return
    this.keys.clear()
    cancelAnimationFrame(this.keyFrame)
    this.keyFrame = 0
    if (state !== undefined) this.fire(state)
  }
}

type Recognizers = (view: ViewHandle) => PanGestureRecognizer[]

// ----- safe area -----

export type EdgeInsets = { top: number; right: number; bottom: number; left: number }
const SafeArea = createContext<EdgeInsets>({ top: 0, right: 0, bottom: 0, left: 0 })
export const SafeAreaProvider = SafeArea.Provider
export const useSafeAreaInsets = () => useContext(SafeArea)

// ----- fonts -----

// A font prop is the URL Vite gives a .ttf import; each URL becomes one FontFace.
const families = new Map<string, string>()
function family(url: string | undefined) {
  if (!url) return undefined
  let name = families.get(url)
  if (!name) {
    name = `glyph-font-${families.size}`
    families.set(url, name)
    const face = new FontFace(name, `url(${url})`)
    document.fonts.add(face)
    void face.load()
  }
  return `${name}, ui-monospace, monospace`
}

// ----- props -> CSS -----

type Gradient = { type: 'linear-gradient'; colors: string[]; locations?: number[]; start?: { x: number; y: number }; end?: { x: number; y: number } }
type Layout = Record<string, number | string | undefined>
type Style = { background?: string | Gradient; opacity?: number; cornerRadius?: number; borderColor?: string }

function gradientCss(g: Gradient) {
  const s = g.start ?? { x: 0.5, y: 0 }
  const e = g.end ?? { x: 0.5, y: 1 }
  const deg = (Math.atan2(e.x - s.x, -(e.y - s.y)) * 180) / Math.PI
  const stops = g.colors.map((c, i) => (g.locations ? `${c} ${g.locations[i]! * 100}%` : c))
  return `linear-gradient(${deg}deg, ${stops.join(', ')})`
}

function layoutCss(layout: Layout | undefined, out: CSSProperties) {
  if (!layout) return out
  const o = out as Record<string, unknown>
  for (const [k, v] of Object.entries(layout)) {
    if (v === undefined) continue
    switch (k) {
      case 'flex':
        o.flex = `${v} ${v} 0%`
        break
      case 'paddingHorizontal':
        o.paddingLeft = o.paddingRight = v
        break
      case 'paddingVertical':
        o.paddingTop = o.paddingBottom = v
        break
      case 'marginHorizontal':
        o.marginLeft = o.marginRight = v
        break
      case 'marginVertical':
        o.marginTop = o.marginBottom = v
        break
      case 'borderWidth':
        o.borderWidth = v
        o.borderStyle = 'solid'
        break
      default:
        o[k] = v
    }
  }
  return out
}

function styleCss(style: Style | undefined, out: CSSProperties) {
  if (!style) return out
  const { background, opacity, cornerRadius, borderColor } = style
  if (typeof background === 'string') out.backgroundColor = background
  else if (background) out.backgroundImage = gradientCss(background)
  if (opacity !== undefined) out.opacity = opacity
  if (cornerRadius !== undefined) out.borderRadius = cornerRadius
  if (borderColor !== undefined) out.borderColor = borderColor
  return out
}

const BASE: CSSProperties = { display: 'flex', flexDirection: 'column', position: 'relative', boxSizing: 'border-box', flexShrink: 0 }

/** The callback ref that hands the caller a ViewHandle, and wires gesture recognizers. */
function useHandleRef(ref: Ref<ViewHandle | null> | undefined, gestures: Recognizers | undefined) {
  const handle = useRef<ViewHandle | null>(null)
  return useCallback(
    (el: HTMLElement | null) => {
      if (!el) return
      const h = (handle.current = new ViewHandle(el))
      if (typeof ref === 'function') ref(h)
      else if (ref) ref.current = h
      const detach = gestures?.(h).map((r) => r.attach(el))
      return () => {
        detach?.forEach((d) => d())
        if (typeof ref === 'function') ref(null)
        else if (ref) ref.current = null
      }
    },
    [ref, gestures],
  )
}

type Shared = {
  ref?: Ref<ViewHandle | null>
  layout?: Layout
  style?: Style
  isUserInteractionEnabled?: boolean
  gestureRecognizers?: Recognizers
}

export function View({ ref, layout, style, isUserInteractionEnabled, gestureRecognizers, children }: Shared & { children?: ReactNode }) {
  const setRef = useHandleRef(ref, gestureRecognizers)
  const css = styleCss(style, layoutCss(layout, { ...BASE }))
  if (isUserInteractionEnabled === false) css.pointerEvents = 'none'
  return (
    <div ref={setRef} style={css}>
      {children}
    </div>
  )
}

type TextProps = Shared & {
  font?: string
  fontSize?: number
  lineHeight?: number
  color?: Color
  textAlign?: 'start' | 'center' | 'end' | 'left' | 'right'
  numberOfLines?: number
  textShadow?: { offsetX?: number; offsetY?: number; radius: number; color: Color }
  children?: string | string[]
}

export function Text({ ref, layout, style, isUserInteractionEnabled, gestureRecognizers, font, fontSize = 17, lineHeight, color = 0x000000ff, textAlign, numberOfLines, textShadow, children }: TextProps) {
  const setRef = useHandleRef(ref, gestureRecognizers)
  const css = styleCss(style, layoutCss(layout, { ...BASE, display: 'block' }))
  css.fontFamily = family(font)
  css.fontSize = fontSize
  if (lineHeight !== undefined) css.lineHeight = `${lineHeight}px`
  css.color = colorCss(color)
  if (textAlign) css.textAlign = textAlign
  css.whiteSpace = numberOfLines === undefined || numberOfLines === 1 ? 'pre' : 'pre-wrap'
  if (numberOfLines && numberOfLines > 1) css.overflow = 'hidden'
  if (textShadow) css.textShadow = `${textShadow.offsetX ?? 0}px ${textShadow.offsetY ?? 0}px ${textShadow.radius}px ${colorCss(textShadow.color)}`
  if (isUserInteractionEnabled === false || !gestureRecognizers) css.pointerEvents = 'none'
  // A pooled glyph has a fixed box, so a text change can lay out and paint only that box.
  if (CONTAIN && layout?.width !== undefined && layout?.height !== undefined) css.contain = 'strict'
  return (
    <div ref={setRef} style={css}>
      {Array.isArray(children) ? children.join('') : children}
    </div>
  )
}
