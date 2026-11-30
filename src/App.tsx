import { RealmProvider, useValue } from '@frondruntime/pinna-react'
import { memo, useEffect } from 'react'
import { Text, View, useSafeAreaInsets } from 'react-nitro-renderer'
import mono from './assets/fonts/DroidSansMono.ttf'
import { Glyphfall } from './glyphfall/Glyphfall'
import { $fps, startMeter } from './perf/meter'
import { realm } from './state/realm'

// The game full screen, with the frame rate as a small number in the corner.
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
    <View layout={{ position: 'absolute', right: 10, top: insets.top + 8 }}>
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
