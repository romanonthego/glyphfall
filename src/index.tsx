import { registerApp } from 'react-nitro-renderer'
import { App } from './App'
import { enableSound } from './sound/sfx'

// The apps start with sound on; the SOUND toggle in the corner mutes it.
enableSound(false)
registerApp(App)
