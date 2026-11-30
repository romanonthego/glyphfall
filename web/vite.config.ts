import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The game's code lives in the native app (../src) and is imported as is. Its one native import,
// react-nitro-renderer, is swapped for the DOM stand-in, and the shared packages are pinned to
// this folder's copies so the page runs one React, one Pinna and one pretext.
export default defineConfig({
  plugins: [react()],
  // Relative asset URLs, so the build can be served from any path (a subfolder of a site too).
  base: './',
  resolve: {
    alias: { 'react-nitro-renderer': fileURLToPath(new URL('./src/nitro-web.tsx', import.meta.url)) },
    dedupe: ['react', 'react-dom', '@frondruntime/pinna', '@frondruntime/pinna-react', '@chenglou/pretext'],
  },
  server: { port: 5199, fs: { allow: ['..'] } },
})
