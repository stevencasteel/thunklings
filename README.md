# Thunklings

![Thunklings key art](promo/key-art.jpg)

**Play it:** [itch.io](https://stevencasteel.itch.io/thunklings) · [GitHub Pages](https://stevencasteel.github.io/thunklings/)

A single-screen, bonk-from-below arena platformer: the *Mario Bros.* (1983) /
*Bonkheads* (1997) formula distilled into one realm, 12 waves and a boss, with
modern game feel. Painted art comes from `assets/` (generated with Nano Banana, see
`assets/PROMPTS.md`). Sound and music are synthesized in code. UI fonts are Lilita One
(Juan Montoreano) and Nunito (The Nunito Project Authors), SIL Open Font License 1.1, in
`assets/fonts/`. If any image is
missing, the game falls back to its built-in procedural art for that piece.

## Run it

No build step. Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

then visit http://localhost:8000.

## Controls

| | Player 1 | Player 2 |
|---|---|---|
| Move | A / D | ← / → |
| Jump | W / Space / J | ↑ / Enter |

In solo play either layout works. Gamepads are supported (pad 1 = P1, pad 2 = P2).
`Esc`/`P` pauses, `M` mutes.

## How to play

* Critters crawl out of the top burrows and work down the ledges.
* Jump into the ledge **under** a critter to bonk it, then touch it to **kick** it off.
* If you wait too long, flipped critters wake up angrier and faster. Critters that
  reach the floor burrows come back out at the top, faster.
* A kicked critter knocks out anything it hits. Chained kicks score ×2, ×4, ×8.
* The **Quake Stone** in the center flips every grounded critter (3 charges).
* Gorgemaw, the Hollow King, telegraphs every leap; from phase II, watch the ceiling.
* Collect glimmers and spend them in the shop after waves 3, 8 and 11.

## Publishing

* **GitHub Pages** serves `main` from the repo root, so pushing `main` updates it.
* **itch.io**: build the upload zip and replace the HTML5 file on the itch edit page:

```bash
zip -qr promo/thunklings-html5.zip index.html favicon.png src assets -x '*.DS_Store' -x 'assets/PROMPTS.md'
```

`promo/` holds the itch theme images (`itch-banner.png`, `itch-bg.jpg`, `itch-embed-bg.jpg`;
itch shows them at native size), the itch cover (`itch-cover.jpg`, 630×500 @2x), the social preview
(`og-image.jpg`), the key art and 1920×1080 screenshots.

## Layout

```
index.html        canvas + script tags (plain scripts, works from file://)
src/qa.js         ?qa=1 test bridge (inert otherwise): seeded RNG, scenarios, telemetry
src/config.js     all tunables: physics, enemies, waves, difficulty (+ guarded storage)
src/events.js     tiny event bus: logic emits ('kick', 'bossFlip', ...), presentation listens
src/audio.js      WebAudio synth SFX + generative music
src/input.js      keyboard + gamepad
src/level.js      arena geometry, bump waves, ice, wrap-aware physics
src/entities.js   Player, Enemy (all types), Boss, Pickup, Wisp
src/art.js        procedural drawing (fallback art)
src/sprites.js    loads assets/, draws painted sprites, tier/flash tints
src/fx.js         particles, dust, puffs, ambient motes, flash, vignette, camera shake
src/ui.js         HUD, banners, floating score text, cards, shop, title, help, end screens
src/render.js     world-layer draw order
src/game.js       state machine, wave flow, combat rules, shop logic
src/main.js       fixed-timestep loop, pixel-perfect scaling, auto-pause
assets/           processed game art as WebP (+ PROMPTS.md provenance)
tools/            chroma-key / sheet-split / seamless-strip / webp scripts (Pillow + numpy + scipy)
tools/qa/         verification gate + deterministic screenshot/telemetry harness
DESIGN.md         research notes, design decisions, wave table
```

Game logic runs in a 480×270 logical space. The world and UI are drawn straight at
display resolution, scaled up by whole-number steps, so painted sprites stay sharp.

## QA harness

`index.html?qa=1` turns on a deterministic test bridge (`window.QA`): seeded RNG, no realtime
loop, `QA.step(seconds)` fixed-timestep stepping, named scenarios that jump to exact frames
(title, threat card, co-op chain kick, Quake impact, shop, boss leap / belly hit / death, victory,
game over), telemetry snapshots, a perf probe and a randomized all-wave soak.

```bash
cd tools/qa && npm install && cd ../..
node tools/qa/check.js            # syntax + ESLint + headless capture/soak, must be 0 errors
node tools/qa/capture.js qa-out   # just the screenshots (qa-out/NN_*.png) + qa-out/telemetry.json
```

Needs Playwright with Chromium (`npm i -g playwright && npx playwright install chromium`
locally). `tools/qa/RUBRIC.md` is the 100-point rubric the blind critic scores against, and
`tools/qa/GAUNTLET.md` records the rounds (baseline 42 → final 85/100 PASS).
