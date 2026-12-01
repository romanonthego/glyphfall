import { RealmProvider, useValue } from '@frondruntime/sorus-react'
import { memo, useEffect } from 'react'
import { TapGestureRecognizer, Text, View, useSafeAreaInsets } from 'react-nitro-renderer'
import mono from './assets/fonts/DroidSansMono.ttf'
import { Glyphfall } from './glyphfall/Glyphfall'
import { $fps, startMeter } from './perf/meter'
import { $muted, SOUND_ENABLED, toggleMuted } from './sound/sfx'
import { realm } from './state/realm'

// The game full screen, with a sound toggle and the frame rate as small text in the corner.
export function App() {
  return (
    <RealmProvider realm={realm}>
      <View layout={{ flex: 1 }} style={{ background: '#020308' }}>
        <Glyphfall />
        <Fps />
      </View>
    </RealmProvider>
  )
}

const Fps = memo(function Fps() {
  useEffect(() => startMeter(), [])
  const insets = useSafeAreaInsets()
  return (
    <View layout={{ position: 'absolute', right: 10, top: insets.top + 8, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {SOUND_ENABLED && <SoundToggle />}
      <FpsText />
    </View>
  )
})

// Its own leaf, so only the number rerenders when the rounded fps changes.
const FpsText = memo(function FpsText() {
  const fps = useValue($fps)
  return (
    <Text fontSize={11} font={mono} color="#c8f26b99">
      {String(fps)}
    </Text>
  )
})

const muteGestures = () => {
  const tap = new TapGestureRecognizer()
  tap.onTap = toggleMuted
  return [tap]
}

const SoundToggle = memo(function SoundToggle() {
  const muted = useValue($muted)
  return (
    <View gestureRecognizers={muteGestures} layout={{ padding: 6, margin: -6 }}>
      <Text fontSize={11} font={mono} color={muted ? '#c8f26b44' : '#c8f26b99'}>
        {muted ? 'SOUND OFF' : 'SOUND ON'}
      </Text>
    </View>
  )
})
