import { createRoot } from 'react-dom/client'
import mono from '../../src/assets/fonts/DroidSansMono.ttf'
import { enableSound } from '../../src/sound/sfx'
import { App } from './App'
import './app.css'

// The page's own type is the game's font.
const face = new FontFace('Droid Sans Mono', `url(${mono})`)
document.fonts.add(face)
void face.load()

// Sound starts off; the SOUND button turns it on.
enableSound(true)

createRoot(document.getElementById('root')!).render(<App />)
