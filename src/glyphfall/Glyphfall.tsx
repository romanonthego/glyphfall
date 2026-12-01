import { memo, useCallback, useEffect, useRef } from 'react'
import { GestureRecognizerState, PanGestureRecognizer, Text, View, type ViewRef, useSafeAreaInsets } from 'react-nitro-renderer'
import { BOSS_SIZE, COLS, RAIN_LEN, INTRO_SIZE, ORANGE, ROW_COLORS, SHIP, STORY_COLOR, STORY_SIZE, hex, type Hud, RAIN_FAR, draw, boss, bossKind, g, isBossWave, multiplier, reset, setSfx, step, installMonoCanvas, type Label, Slot, bridge, slots } from 'glyphfall-engine'
import mono from '../assets/fonts/DroidSansMono.ttf'
import { sfx } from '../sound/sfx'

setSfx(sfx)

// GLYPHFALL: an original typographic arcade shooter used as a renderer stress test.
// Everything on screen is a monospace glyph in a fixed pool, mounted once. A single
// requestAnimationFrame loop moves, recolors, rescales and swaps the text of every
// glyph through refs, so React never re-renders after mount.
//
// Effects without rotation:
//   tilt   - a perspective projection (rows converge and shrink toward the top, plus a roll)
//   glow   - a blurred text shadow (patched Text.textShadow) on enemies, bullets, bursts and the ship
//   trails - every moving thing drops glyphs that fade white -> hue -> dark (comet ribbons)
//   CRT    - static scanlines, a rolling bright band and an edge vignette
//   shake  - the whole playfield is translated by a decaying random offset

// ----- view tree -----

type Shadow = { readonly radius: number; readonly color: string }
const shadow = (radius: number, color: number): Shadow => ({ radius, color: hex(color) })

// Mounted once; memo keeps a stray parent render from walking ~1,200 leaves.
const Glyph = memo(function Glyph({ slot, size, color = '#ffffff', lines = 1, glow, align = 'center' }: { slot: Slot; size: number; color?: string; lines?: number; glow?: Shadow; align?: 'start' | 'center' }) {
  return (
    <Text
      ref={slot.ref as never}
      font={mono}
      fontSize={size}
      color={color}
      textAlign={align}
      numberOfLines={lines}
      textShadow={glow}
      layout={{ position: 'absolute', left: 0, top: 0, width: slot.w, height: slot.h }}
      style={HIDDEN}
    />
  )
})
const HIDDEN = { opacity: 0 }

const withAlpha = (c: number, a: number) => ((c & 0xffffff00) | Math.round(a * 255)) >>> 0
const RAIN_COLOR = hex(RAIN_FAR)
const ROW_GLOW = ROW_COLORS.map((c) => shadow(8, withAlpha(c, 0.9)))
const BURST_GLOW = ROW_COLORS.map((c) => shadow(14, withAlpha(c, 0.95)))
const PBULLET_GLOW = shadow(6, 0x5ff3ffe6)
const EBULLET_GLOW = shadow(6, 0xffe14ae6)
const MOTHER_GLOW = shadow(10, 0xff2fb0aa)
const BOSS_GLOW = shadow(8, 0xff2fb099)
const ARMOUR_GLOW = shadow(8, 0x7ff6ffaa)
// The ship is left-aligned and inset to sit centred: a centred line on iOS leaves its trailing
// NBSP padding out of the width, which skewed the rows apart. The box stays wider than the art
// so the glow isn't clipped. DroidSansMono advances 0.6 em; the art is 7 columns at 13 px.
const SHIP_INSET = (slots.ship.w - 7 * 13 * 0.6) / 2
const STORY_HEX = hex(STORY_COLOR)

const Field = memo(function Field() {
  return (
    <>
      {slots.story.map((s, i) => (
        <Glyph key={`y${i}`} slot={s} size={STORY_SIZE} color={STORY_HEX} align="start" />
      ))}
      {slots.rainCol.map((col, c) => (
        <View key={`rc${c}`} ref={col.ref as never} layout={{ position: 'absolute', left: 0, top: 0, width: col.w, height: col.h }} style={HIDDEN}>
          {slots.rain.slice(c * RAIN_LEN, (c + 1) * RAIN_LEN).map((s, i) => (
            <Glyph key={`r${i}`} slot={s} size={13} color={RAIN_COLOR} />
          ))}
        </View>
      ))}
      {slots.grid.map((s, i) => (
        <View
          key={`g${i}`}
          ref={s.ref as never}
          layout={{ position: 'absolute', left: 0, right: 0, top: 0, height: 1 }}
          style={{ opacity: 0, background: { type: 'linear-gradient', colors: ['#ff2fb000', '#ff2fb0', '#5ff3ff', '#ff2fb0', '#ff2fb000'], start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 } } }}
        />
      ))}
      {slots.trail.map((s, i) => (
        <Glyph key={`t${i}`} slot={s} size={13} />
      ))}
      {slots.burst.map((s, i) => (
        <Glyph key={`b${i}`} slot={s} size={30} glow={BURST_GLOW[Math.floor(i / 3)]} />
      ))}
      {slots.ring.map((s, i) => (
        <View
          key={`o${i}`}
          ref={s.ref as never}
          layout={{ position: 'absolute', left: 0, top: 0, width: s.w, height: s.h, borderWidth: 1.5 }}
          style={{ opacity: 0, cornerRadius: s.w / 2, borderColor: '#ffffffcc' }}
        />
      ))}
      {slots.intro.map((s, i) => (
        <Glyph key={`i${i}`} slot={s} size={INTRO_SIZE} color="#c9d3ff" />
      ))}
      {slots.cover.map((s, i) => (
        <View key={`c${i}`} ref={s.ref as never} layout={{ position: 'absolute', left: 0, top: 0, width: s.w, height: s.h }} style={{ opacity: 0, background: '#020308' }} />
      ))}
      {slots.boss.map((s, i) => (
        <Glyph key={`x${i}`} slot={s} size={BOSS_SIZE} glow={BOSS_GLOW} />
      ))}
      {slots.bossCap.map((s, i) => (
        <Glyph key={`xc${i}`} slot={s} size={BOSS_SIZE} glow={ARMOUR_GLOW} />
      ))}
      <Glyph slot={slots.bossCrown} size={BOSS_SIZE} glow={ARMOUR_GLOW} />
      <Glyph slot={slots.bossJaw} size={BOSS_SIZE} glow={ARMOUR_GLOW} />
      {slots.enemy.map((s, i) => (
        <Glyph key={`e${i}`} slot={s} size={17} glow={ROW_GLOW[Math.floor(i / COLS)]} />
      ))}
      {slots.enemyB.map((s, i) => (
        <Glyph key={`eb${i}`} slot={s} size={17} glow={ROW_GLOW[Math.floor(i / COLS)]} />
      ))}
      {slots.mini.map((s, i) => (
        <Glyph key={`m${i}`} slot={s} size={13} glow={ROW_GLOW[2]} />
      ))}
      {slots.miniB.map((s, i) => (
        <Glyph key={`mb${i}`} slot={s} size={13} glow={ROW_GLOW[2]} />
      ))}
      <Glyph slot={slots.mother} size={15} glow={MOTHER_GLOW} />
      {slots.pbullet.map((s, i) => (
        <Glyph key={`p${i}`} slot={s} size={15} glow={PBULLET_GLOW} />
      ))}
      {slots.ebullet.map((s, i) => (
        <Glyph key={`q${i}`} slot={s} size={15} glow={EBULLET_GLOW} />
      ))}
      {slots.spark.map((s, i) => (
        <Glyph key={`s${i}`} slot={s} size={14} />
      ))}
      {slots.popup.map((s, i) => (
        <Glyph key={`u${i}`} slot={s} size={12} />
      ))}
      {slots.home.map((s, i) => (
        <Glyph key={`h${i}`} slot={s} size={INTRO_SIZE} />
      ))}
      {slots.wait.map((s, i) => (
        <Glyph key={`w${i}`} slot={s} size={INTRO_SIZE} />
      ))}
      <Text
        ref={slots.ship.ref as never}
        font={mono}
        fontSize={13}
        lineHeight={15}
        color={hex(ORANGE)}
        textAlign="start"
        numberOfLines={4}
        textShadow={{ radius: 10, color: '#ff8a2ae6' }}
        layout={{ position: 'absolute', left: 0, top: 0, width: slots.ship.w, height: slots.ship.h, paddingLeft: SHIP_INSET }}
        style={{ opacity: 0 }}
      >
        {SHIP}
      </Text>
    </>
  )
})

// RGB-split headline: magenta and cyan copies offset behind a white core.
const Split = memo(function Split({ refs, size, top }: { refs: (ViewRef | null)[]; size: number; top: number }) {
  const at = (i: number) => (v: ViewRef | null) => {
    refs[i] = v
  }
  const common = { font: mono, fontSize: size, textAlign: 'center' as const, numberOfLines: 1 }
  return (
    <View layout={{ position: 'absolute', left: 0, right: 0, top, height: size * 1.4 }}>
      <Text ref={at(0) as never} {...common} color="#ff2fb0cc" layout={{ position: 'absolute', left: -2, right: 2, top: 0 }} />
      <Text ref={at(1) as never} {...common} color="#2ff3ffcc" layout={{ position: 'absolute', left: 2, right: -2, top: 0 }} />
      <Text ref={at(2) as never} {...common} color="#ffffff" layout={{ position: 'absolute', left: 0, right: 0, top: 0 }} />
    </View>
  )
})

// CRT scanlines: 1.5 px dark every 4 px. Hard-stop gradients, ten lines per view, so the
// overlay is 26 views instead of 260 to draw over the playfield every frame.
const SCAN_PER = 10
const SCAN_BANDS = 26
const SCAN_COLORS: string[] = []
const SCAN_STOPS: number[] = []
for (let j = 0; j < SCAN_PER; j++) {
  const at = (px: number) => (j * 4 + px) / (SCAN_PER * 4)
  SCAN_COLORS.push('#00000059', '#00000059', '#00000000', '#00000000')
  SCAN_STOPS.push(at(0), at(1.5), at(1.5), at(4))
}
const SCAN_BG = { background: { type: 'linear-gradient' as const, colors: SCAN_COLORS, locations: SCAN_STOPS } }
const Scanlines = memo(function Scanlines() {
  return (
    <View isUserInteractionEnabled={false} layout={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
      {Array.from({ length: SCAN_BANDS }, (_, i) => (
        <View key={i} layout={{ position: 'absolute', left: 0, right: 0, top: i * SCAN_PER * 4, height: SCAN_PER * 4 }} style={SCAN_BG} />
      ))}
    </View>
  )
})

export function Glyphfall() {
  // The HUD sits under the status bar and the camera cutout.
  const insets = useSafeAreaInsets()
  const root = useRef<ViewRef | null>(null)
  const field = useRef<ViewRef | null>(null)
  const score = useRef<Label | null>(null)
  const hi = useRef<Label | null>(null)
  const lives = useRef<Label | null>(null)
  const auto = useRef<Label | null>(null)
  const combo = useRef<Label | null>(null)
  const flash = useRef<ViewRef | null>(null)
  const band = useRef<ViewRef | null>(null)
  const banner = useRef<(ViewRef | null)[]>([])
  const bossHp = useRef<Label | null>(null)
  const title = useRef<(ViewRef | null)[]>([])

  const gestures = useCallback((view: Parameters<PanGestureRecognizer['translation']>[0]) => {
    const pan = new PanGestureRecognizer()
    pan.onPan = (r) => {
      if (r.state === GestureRecognizerState.Began) {
        g.dragging = true
        g.auto = false
        g.dragX0 = g.px
        g.dragY0 = g.py
      }
      const t = r.translation(view)
      const nx = g.dragX0 + t.x * 1.2
      g.pvx = (nx - g.px) * 30
      g.px = nx
      g.py = g.dragY0 + t.y * 1.2
      g.touchedAt = g.time
      if (r.state === GestureRecognizerState.Ended || r.state === GestureRecognizerState.Cancelled) g.dragging = false
    }
    return [pan]
  }, [])


  useEffect(() => {
    let last = performance.now()
    let started = false
    const cache = { score: '', hi: '', lives: '', auto: -1, flash: -1, banner: -1, bannerText: '', nScore: -1, nHi: -1, nLives: -1, nWave: -1, glitch: NaN, combo: '', comboA: -1, bannerJ: NaN, bannerY: NaN, bossHp: '-' }
    const setText = (v: Label | null, key: 'score' | 'hi' | 'lives', text: string) => {
      if (v && cache[key] !== text) {
        cache[key] = text
        v.text = text
      }
    }
    const hud: Hud = {
      update() {
        if (g.score !== cache.nScore) {
          cache.nScore = g.score
          setText(score.current, 'score', `SCORE ${String(g.score).padStart(6, '0')}`)
        }
        if (g.hi !== cache.nHi) {
          cache.nHi = g.hi
          setText(hi.current, 'hi', `HI ${String(g.hi).padStart(6, '0')}`)
        }
        if (g.lives !== cache.nLives) {
          cache.nLives = g.lives
          setText(lives.current, 'lives', 'A '.repeat(Math.max(0, g.lives)).trim())
        }
        const a = g.auto ? (Math.floor(g.time * 2) % 2 ? 0.9 : 0.35) : 0
        if (auto.current && a !== cache.auto) {
          cache.auto = a
          auto.current.opacity = a
        }
        // combo multiplier next to the score, fading out over the 2 s chain window
        const mult = multiplier()
        const ca = mult > 1 ? Math.round(Math.max(0, 1 - g.comboT / 2) * 20) / 20 : 0
        if (combo.current) {
          const text = `x${mult}`
          if (ca > 0 && text !== cache.combo) {
            cache.combo = text
            combo.current.text = text
          }
          if (ca !== cache.comboA) {
            cache.comboA = ca
            combo.current.opacity = ca
          }
        }
        const f = Math.round(Math.min(0.8, g.flash) * 40) / 40
        if (flash.current && f !== cache.flash) {
          cache.flash = f
          flash.current.opacity = f
        }
        band.current?.setTranslation(0, Math.round(((g.time * 90) % (g.H + 160)) - 120), 0)
        // wave banner for the first 1.8 s of a wave, with a jittering RGB split
        const k = g.waveT / 1.8
        const ba = k < 1 ? Math.min(1, (1 - k) * 3) : 0
        if (g.wave !== cache.nWave) {
          cache.nWave = g.wave
          const text = isBossWave(g.wave) ? (bossKind(g.wave) === 'redraft' ? 'REDRAFT' : 'PARAGRAPH') : `WAVE ${String(g.wave).padStart(2, '0')}`
          for (const v of banner.current) if (v) (v as Label).text = text
        }
        if (ba !== cache.banner) {
          cache.banner = ba
          for (const v of banner.current) if (v) v.opacity = ba
        }
        if (ba > 0) {
          const j = Math.round((2 + Math.sin(g.time * 40) * 1.5) * 2) / 2
          const y = Math.round((1 - Math.min(1, k * 4)) * -40) / 2
          if (j !== cache.bannerJ || y !== cache.bannerY) {
            cache.bannerJ = j
            cache.bannerY = y
            banner.current.forEach((v, i) => v && v.setTranslation(i === 2 ? 0 : i === 0 ? -j : j, y, 0))
          }
        }
        // the boss's health is its word count
        const hp = boss.on ? `WORDS ${boss.block.words.length}/${boss.total}` : ''
        if (bossHp.current && hp !== cache.bossHp) {
          cache.bossHp = hp
          bossHp.current.text = hp
          bossHp.current.opacity = hp ? 1 : 0
        }
        // title: idle RGB jitter, a glitch kick every couple of seconds
        const glitch = g.time % 2.3 < 0.12 ? 5 : 1.2
        const gx = Math.round(Math.max(glitch * (0.6 + 0.4 * Math.sin(g.time * 7)), g.kick * 8) * 2) / 2
        if (gx !== cache.glitch) {
          cache.glitch = gx
          title.current.forEach((v, i) => v && i < 2 && v.setTranslation((i === 0 ? -1 : 1) * gx, 0, 0))
        }
      },
    }
    for (const v of title.current) if (v) (v as Label).text = 'G L Y P H F A L L'

    // The renderer has no per-view layout event, so poll the root's size: every frame until it
    // has one, then every 30 frames to catch a rotation.
    let sinceFrame = 0
    let box: { width: number; height: number } | undefined
    let frame = requestAnimationFrame(function tick(now) {
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      if (!box || box.width === 0 || ++sinceFrame >= 30) {
        sinceFrame = 0
        box = root.current?.getFrame()
      }
      if (box && box.width > 0 && box.height > 0) {
        if (box.width !== g.W || box.height !== g.H) {
          g.W = box.width
          g.H = box.height
          if (!started) {
            started = true
            installMonoCanvas()
            reset()
          }
        }
        const t0 = performance.now()
        step(dt)
        const t1 = performance.now()
        draw(field.current, hud)
        bridge.step += t1 - t0
        bridge.draw += performance.now() - t1
        if (++bridge.frames === 30) {
          const f = bridge.frames
          console.log(`[glyph] slot calls/frame=${Math.round(bridge.calls / f)} step=${(bridge.step / f).toFixed(1)} draw=${(bridge.draw / f).toFixed(1)} story=${(bridge.story / f).toFixed(1)} texts=${Math.round(bridge.texts / f)} colors=${Math.round(bridge.colors / f)} wave=${g.wave} t=${g.waveT.toFixed(1)}`)
          bridge.step = bridge.draw = bridge.story = 0
          bridge.calls = bridge.texts = bridge.colors = 0
          bridge.frames = 0
        }
      }
      frame = requestAnimationFrame(tick)
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <View ref={root} gestureRecognizers={gestures} layout={{ flex: 1, overflow: 'hidden' }} style={{ background: '#020308' }}>
      <View ref={field} layout={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
        <Field />
      </View>

      {/* HUD */}
      <Split refs={title.current} size={15} top={insets.top + 8} />
      <View layout={{ position: 'absolute', left: 14, right: 14, top: insets.top + 34, flexDirection: 'row', justifyContent: 'space-between' }}>
        <View layout={{ flexDirection: 'row', gap: 6 }}>
          <Text ref={score as never} font={mono} fontSize={12} color="#5ff3ff">SCORE 000000</Text>
          <Text ref={combo as never} font={mono} fontSize={12} color="#ffe14a" style={{ opacity: 0 }}>x2</Text>
        </View>
        <Text ref={hi as never} font={mono} fontSize={12} color="#ff6ad5">HI 000000</Text>
      </View>
      <View layout={{ position: 'absolute', left: 0, right: 0, top: insets.top + 34, alignItems: 'center' }}>
        <Text ref={lives as never} font={mono} fontSize={12} color="#ff9a3c">A A A</Text>
      </View>
      <Split refs={banner.current} size={34} top={330} />
      <View layout={{ position: 'absolute', left: 0, right: 0, top: insets.top + 54, alignItems: 'center' }}>
        <Text ref={bossHp as never} font={mono} fontSize={11} color="#ff6ad5" style={{ opacity: 0 }}>WORDS</Text>
      </View>
      {/* under the HUD: the bottom edge belongs to the intro strip */}
      <View layout={{ position: 'absolute', left: 0, right: 0, top: insets.top + 72, alignItems: 'center' }}>
        <Text ref={auto as never} font={mono} fontSize={11} color="#ffe14a">{'- AUTO PLAY -'}</Text>
      </View>

      {/* CRT: flash, rolling band, scanlines, vignette */}
      <View ref={flash} isUserInteractionEnabled={false} layout={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} style={{ opacity: 0, background: '#ffe8f4' }} />
      <View
        ref={band}
        isUserInteractionEnabled={false}
        layout={{ position: 'absolute', left: 0, right: 0, top: 0, height: 120 }}
        style={{ background: { type: 'linear-gradient', colors: ['#7fa8ff00', '#7fa8ff0d', '#7fa8ff00'] } }}
      />
      <Scanlines />
      <View isUserInteractionEnabled={false} layout={{ position: 'absolute', left: 0, right: 0, top: 0, height: 140 }} style={{ background: { type: 'linear-gradient', colors: ['#000000cc', '#00000000'] } }} />
      <View isUserInteractionEnabled={false} layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 120 }} style={{ background: { type: 'linear-gradient', colors: ['#00000000', '#000000aa'] } }} />
      <View isUserInteractionEnabled={false} layout={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 50 }} style={{ background: { type: 'linear-gradient', colors: ['#00000099', '#00000000'], start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 } } }} />
      <View isUserInteractionEnabled={false} layout={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 50 }} style={{ background: { type: 'linear-gradient', colors: ['#00000000', '#00000099'], start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 } } }} />
    </View>
  )
}
