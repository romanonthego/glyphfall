# Glyphfall

A typographic arcade shooter. Every ship, bullet, spark and boss is a monospace glyph: about
1,200 text views mounted once, then moved, recoloured and rewritten by one
`requestAnimationFrame` loop through refs, so React never re-renders after mount. Every fourth
wave is a paragraph boss, laid out by [pretext](https://github.com/chenglou/pretext) and
reflowed as you shoot its words out.

The same game code runs in two places:

- **Native**, as a React Nitro app on Android and iOS.
- **Web**, in `web/`, a Vite page that swaps `react-nitro-renderer` for a small DOM stand-in
  (`web/src/nitro-web.tsx`) and imports the game from `../src` unchanged.

## Play

Drag anywhere to fly; it fires on its own. On the web, arrows and WASD work too. Let go for
four seconds and it plays itself (autoplay is on from the start).

## Layout

- `src/glyphfall/`: the game. `config.ts` (tuning, colours, text), `game.ts` (simulation),
  `draw.ts` (writes the frame to the glyph pool), `slots.ts` (the pool), `prose.ts` (pretext
  layout for the paragraph boss), `Glyphfall.tsx` (the view tree, mounted once).
- `src/App.tsx`: the native app, the game full screen with an fps number in the corner.
- `src/perf/meter.ts`, `src/state/realm.ts`: the frame meter, kept in
  [Pinna](https://pinna.frondruntime.dev).
- `web/`: the browser page, with an about panel and a live frame meter beside the game.
- `src/sound/sfx.ts`: the sound effects, each a short list of synthesized tones, and the mute
  switch.
- `Modules/Sfx/`: an app-local Nitro module that plays those tones. `play(tones)` mixes them on
  the fly (no samples, no loading): an `AudioTrack` on Android, `AVAudioEngine` on iOS.
- `patches/`: a patch to `react-nitro-renderer` that adds `Text.textShadow` on Android and
  iOS. The glow on enemies, bullets and the ship uses it.

## Native

Needs [Bun](https://bun.sh), plus Android Studio (SDK and NDK) or Xcode. `bun install` applies
the renderer patch and prepares `.nitro/`, which the Gradle and Xcode projects read.

```sh
bun install
bun run start                           # dev server
bun run android                         # debug build on a device or emulator
bun run release:android <adb-serial>    # release build, install and launch
bun run release:ios <device-or-simulator-id>
```

`release:android:build` builds only arm64-v8a; for an x86_64 emulator use
`bunx react-nitro android --build-only --release --abi x86_64`.

The app id is `com.example.glyphfall`. Release builds are signed with the bundled debug
keystore (`android/app/debug.keystore`); use your own before handing an APK to anyone.

## Web

```sh
cd web
bun install
bun run dev      # http://localhost:5199
bun run build    # static site in web/dist
```

The build uses relative URLs, so `web/dist` can be served from any path. `?t=3d` and `?c=0`
switch the stand-in to `translate3d` and turn off CSS containment, for comparing.

## Sound

Every effect is generated: a tone is a wave (sine, square, sawtooth, triangle or noise), a
pitch that glides from `freq` to `freqEnd`, and a volume that decays over `duration`. Effects
are tables of tones in `src/sound/sfx.ts`. On the web, `web/src/sfx-web.ts` plays the same
tones with Web Audio oscillators, starting on the first tap or key press as browsers require.
SOUND ON / OFF in the corner mutes it. The iOS mixer has not been compiled yet.

## Font

`src/assets/fonts/DroidSansMono.ttf` is Droid Sans Mono by Steve Matteson, Apache License 2.0.
