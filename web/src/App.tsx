import { Box, Computed, Realm } from '@frondruntime/sorus'
import { RealmProvider, useValue } from '@frondruntime/sorus-react'
import { memo, useEffect, useRef } from 'react'
import { $fps, $history, $perf, startMeter } from '../../src/perf/meter'
import { Glyphfall } from '../../src/glyphfall/Glyphfall'
import { $muted, SOUND_ENABLED, toggleMuted } from '../../src/sound/sfx'
import { realm } from '../../src/state/realm'
import { SafeAreaProvider } from './nitro-web'
import { $nodes, $stage, watchStage } from './stage'

const $info = Box.make(realm, false, { name: 'web.info' })
const setInfo = (open: boolean) => Realm.update(realm, (_read, write) => write($info, open))
const $mode = Computed.make(realm, (read) => read($stage).mode, { name: 'web.mode' })

export function App() {
  useEffect(() => startMeter(), [])
  useEffect(() => watchStage(), [])
  return (
    <RealmProvider realm={realm}>
      <Page />
    </RealmProvider>
  )
}

function Page() {
  const mode = useValue($mode)
  return (
    <main className={`page ${mode}`}>
      {mode === 'desktop' && (
        <aside className="panel left">
          <About />
        </aside>
      )}
      <Stage />
      {mode === 'desktop' && (
        <aside className="panel right">
          <Perf />
        </aside>
      )}
      {mode === 'desktop' && <Credit />}
    </main>
  )
}

// The game, mounted once at logical size and scaled to fit. Only the wrapper's size and scale
// follow the window; the game polls its own frame and adapts like on a rotating phone.
const Stage = memo(function Stage() {
  const stage = useValue($stage)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Count once the game's pools have mounted.
    const id = requestAnimationFrame(() => {
      const n = box.current?.getElementsByTagName('*').length ?? 0
      Realm.update(realm, (_read, write) => write($nodes, n))
    })
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <div className="stage" style={{ width: stage.w * stage.scale, height: stage.h * stage.scale }}>
      <div ref={box} className="game" style={{ width: stage.w, height: stage.h, transform: `scale(${stage.scale})` }}>
        <SafeAreaProvider value={stage.insets}>
          <Game />
        </SafeAreaProvider>
      </div>
      {SOUND_ENABLED && <SoundButton />}
      {stage.mode === 'mobile' && <MobileOverlay top={stage.insets.top * stage.scale} bottom={stage.insets.bottom * stage.scale} />}
    </div>
  )
})

// Browsers start audio only after a tap or key press, so the sound comes on with the first one.
const SoundButton = memo(function SoundButton() {
  const muted = useValue($muted)
  return (
    <button className={`sound-button ${muted ? 'off' : ''}`} onClick={toggleMuted} aria-label={muted ? 'Turn sound on' : 'Turn sound off'} aria-pressed={!muted}>
      {muted ? 'SOUND OFF' : 'SOUND ON'}
    </button>
  )
})

const Game = memo(function Game() {
  return <Glyphfall />
})

// ----- phone browsers: the interface lives inside the stage -----

function MobileOverlay({ top, bottom }: { top: number; bottom: number }) {
  const open = useValue($info)
  return (
    <>
      <div className="fps-corner" style={{ top: top + 6 }}>
        <Fps />
      </div>
      <button className="info-button" style={{ bottom: bottom + 6 }} onClick={() => setInfo(!open)} aria-label="About Glyphfall">
        ?
      </button>
      {open && (
        <div className="sheet" onClick={() => setInfo(false)}>
          <About />
          <Perf compact />
          <p className="dim">Tap anywhere to close.</p>
          <Credit />
        </div>
      )}
    </>
  )
}

const Fps = memo(function Fps() {
  return <>{useValue($fps)}</>
})

function Credit() {
  return (
    <footer className="credit">
      <a href="https://romanonthego.dev" target="_blank" rel="noreferrer">© 2026 Roman Dubinin</a>
    </footer>
  )
}

// ----- the panels -----

function About() {
  return (
    <div className="about">
      <h1 className="wordmark">GLYPHFALL</h1>
      <p className="lede">A typographic arcade shooter. Every ship, bullet, spark and boss is made of glyphs.</p>
      <h2>Play</h2>
      <ul>
        <li>
          <b>Drag</b> anywhere on the screen to fly. It fires on its own.
        </li>
        <li>
          <b>Arrows</b> or <b>WASD</b> work too.
        </li>
        <li>Let go and it plays itself.</li>
        <li>
          Every fourth wave is a <b>paragraph</b>: shoot its words out one by one.
        </li>
      </ul>
      <h2>Inside</h2>
      <ul>
        <li>The same game code as the native app, on a small DOM stand-in for its renderer.</li>
        <li>
          <a href="https://github.com/chenglou/pretext" target="_blank" rel="noreferrer"><b>pretext</b></a> lays out the paragraph boss and reflows it as words fall out.
        </li>
        <li>
          <a href="https://sorus.frondruntime.dev" target="_blank" rel="noreferrer"><b>Sorus</b></a> holds the frame meter and the stage size you see here.
        </li>
      </ul>
    </div>
  )
}

const BARS = 32

function Perf({ compact = false }: { compact?: boolean }) {
  const perf = useValue($perf)
  const nodes = useValue($nodes)
  const stage = useValue($stage)
  return (
    <div className={`perf ${compact ? 'compact' : ''}`}>
      <div className="fps-big">
        <span className="num">{perf.fps}</span>
        <span className="unit">fps</span>
      </div>
      {!compact && <History />}
      <dl>
        <dt>frame</dt>
        <dd>{perf.frameMs.toFixed(1)} ms</dd>
        <dt>worst</dt>
        <dd>{perf.worstMs} ms</dd>
        <dt>long frames</dt>
        <dd>{perf.longTotal}</dd>
        <dt>DOM nodes</dt>
        <dd>{nodes.toLocaleString('en')}</dd>
        <dt>stage</dt>
        <dd>
          {stage.w}×{stage.h} at {stage.scale.toFixed(2)}x
        </dd>
      </dl>
    </div>
  )
}

// Worst frame of each half second, newest on the right; red past two missed vsyncs.
const History = memo(function History() {
  const history = useValue($history)
  const tail = history.slice(-BARS)
  return (
    <div className="history" aria-hidden>
      {Array.from({ length: BARS }, (_, i) => {
        const ms = tail[i - (BARS - tail.length)]
        const h = ms === undefined ? 0 : Math.max(2, Math.min(100, (ms / 50) * 100))
        return <i key={i} style={{ height: `${h}%` }} className={ms !== undefined && ms > 33 ? 'bad' : ''} />
      })}
    </div>
  )
})
