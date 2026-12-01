import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The game's code lives in the native app (../src) and is imported as is. Its native imports,
// react-nitro-renderer and the app's Sfx module (app-sfx), are swapped for web stand-ins, and
// the shared packages are pinned to this folder's copies so the page runs one React, one Sorus
// and one pretext.
// Social cards need absolute URLs. On Vercel, VERCEL_PROJECT_PRODUCTION_URL is the production
// domain (a custom one once it is set). SITE_URL overrides it for any other host.
const site = (process.env.SITE_URL ?? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? 'glyphfall.romanonthego.dev'}`).replace(/\/$/, '')

export default defineConfig({
  plugins: [react(), { name: 'site-url', transformIndexHtml: html => html.replaceAll('%SITE_URL%', site) }],
  // Relative asset URLs, so the build can be served from any path (a subfolder of a site too).
  base: './',
  resolve: {
    alias: {
      'react-nitro-renderer': fileURLToPath(new URL('./src/nitro-web.tsx', import.meta.url)),
      'app-sfx': fileURLToPath(new URL('./src/sfx-web.ts', import.meta.url)),
    },
    dedupe: ['react', 'react-dom', '@frondruntime/sorus', '@frondruntime/sorus-react', '@chenglou/pretext'],
  },
  server: { port: 5199, fs: { allow: ['..'] } },
})
