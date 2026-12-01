# Glyphfall

![Glyphfall: a typographic arcade shooter where every ship, bullet, spark and boss is a glyph](.github/social-preview.png)

Play it in the browser at **[glyphfall.romanonthego.dev](https://glyphfall.romanonthego.dev)**.

A typographic arcade shooter. Every ship, bullet, spark and boss is a monospace glyph: about
1,200 text views mounted once, then moved, recoloured and rewritten by one
`requestAnimationFrame` loop through refs, so React never re-renders after mount. Each wave
types out a sentence whose letters fly off to become the enemies, and every fourth wave is a
paragraph boss, laid out by [pretext](https://github.com/chenglou/pretext) and reflowed as you
shoot its words out.

The same game code runs in two places:

- **Native**, as an app on Android and iOS.
- **Web**, in `web/`, a Vite page that swaps the native renderer for a small DOM stand-in
  (`web/src/nitro-web.tsx`) and imports the game unchanged.

## Play

Drag anywhere to fly; the ship fires on its own. On the web, the arrow keys and WASD work too.
Let go for four seconds and it plays itself.

## Layout

- `Modules/Engine/`: the game engine, the `glyphfall-engine` workspace package.
  - `config.ts`: tuning, colours and text.
  - `game.ts`: the simulation.
  - `draw.ts`: writes each frame into the glyph pool.
  - `slots.ts`: the pool. Each slot remembers what it last wrote and skips writes that would
    change nothing.
  - `prose.ts`: pretext layout for the wave sentences and the paragraph boss.
- `src/glyphfall/Glyphfall.tsx`: the view tree, mounted once.
- `src/App.tsx`: the native app, with the game full screen and the frame rate in a corner.
- `src/perf/meter.ts` and `src/state/realm.ts`: the frame meter, kept in
  [Sorus](https://sorus.frondruntime.dev) (`@frondruntime/sorus`).
- `src/sound/sfx.ts`: the sound effects. Each one is a short list of synthesized tones.
- `Modules/Sfx/`: an app-local native module that plays those tones. It mixes them on the
  fly, with no samples and no loading: an `AudioTrack` on Android, `AVAudioEngine` on iOS.
- `web/`: the browser page, with an about panel and a live frame meter beside the game.
- `patches/`: two patches to the framework's packages.
  - The renderer patch adds `Text.textShadow` on Android and iOS, which draws the glow on
    enemies, bullets and the ship.
  - The bundler patch adds `glyphfall-engine` to the packages that Static Hermes compiles to
    native code in release builds, so the engine runs compiled rather than as bytecode.

## Native

You need [Bun](https://bun.sh) and either Android Studio (with the SDK and NDK) or Xcode.
`bun install` applies the patches and prepares `.nitro/`, which the Gradle and Xcode projects
read.

```sh
bun install
bun run start                           # dev server
bun run android                         # debug build on a device or emulator
bun run release:android <adb-serial>    # release build, install and launch
bun run release:ios <device-or-simulator-id>
```

`release:android:build` builds only for arm64-v8a.

The app id is `com.example.glyphfall`. Release builds are signed with the bundled debug
keystore (`android/app/debug.keystore`), so sign with your own before you hand an APK to
anyone.

Android pins the system font size to 100% (`MainActivity.kt`). The game places glyphs on a
fixed grid of 0.6 em cells, and a larger system font would push text off that grid.

## Web

```sh
cd web
bun install
bun run dev      # http://localhost:5199
bun run build    # static site in web/dist
```

The web page also imports the engine package and the app's `src/`, so the root needs its
dependencies too. Run `bun install --ignore-scripts` at the root once; it skips the native
prepare step.

The build uses relative URLs, so you can serve `web/dist` from any path. Two query flags help
when comparing renderers: `?t=3d` switches the stand-in to `translate3d`, and `?c=0` turns off
CSS containment.

### Deploying to Vercel

`web/vercel.json` holds the settings. In the Vercel project:

- Set the Root Directory to `web`.
- Leave "Include files outside the root directory" on, because the build reads `../src` and
  `../Modules`.

`.vercelignore` at the root uploads only what the web build reads, which keeps a CLI deploy
under Vercel's file limit.

The install command runs `bun install --ignore-scripts` at the root and then `bun install` in
`web/`. The build command is `bun run build`, and the output is `dist`.

## Sound

The native apps start with sound on, and the SOUND toggle in the corner mutes it. On the web,
sound starts muted and the SOUND button turns it on. `enableSound()` in `src/sound/sfx.ts`
switches sound on for a platform and sets whether it starts muted; `src/index.tsx` calls it for
the apps and `web/src/main.tsx` for the web page.

Every effect is generated. A tone is a wave (sine, square, sawtooth, triangle or noise), a pitch
that glides from `freq` to `freqEnd`, and a volume that decays over `duration`. The effects are
tables of tones in `src/sound/sfx.ts`. On the web, `web/src/sfx-web.ts` plays the same tones
with Web Audio and starts on the first tap or key press, as browsers require.

## License

The code is under the MIT License (`LICENSE`).

## Font

`src/assets/fonts/DroidSansMono.ttf` is Droid Sans Mono by Steve Matteson, under the Apache
License 2.0.
