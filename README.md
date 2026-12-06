# Thunklings

![Thunklings key art](promo/key-art.jpg)

**Play it:** [itch.io](https://stevencasteel.itch.io/thunklings) · [GitHub Pages](https://stevencasteel.github.io/thunklings/)

A single-screen, bonk-from-below arena platformer: the *Mario Bros.* (1983) /
*Bonkheads* (1997) formula distilled into one realm, 12 waves and a boss, with
modern game feel. Painted art comes from `assets/` (generated with Nano Banana, see
`assets/PROMPTS.md`). Sound and music are synthesized in code. If any image is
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
src/config.js     all tunables: physics, enemies, waves, difficulty
src/audio.js      WebAudio synth SFX + generative music
src/input.js      keyboard + gamepad
src/level.js      arena geometry, bump waves, ice, wrap-aware physics
src/entities.js   Player, Enemy (all types), Boss, Pickup, Wisp
src/art.js        procedural drawing (fallback art)
src/sprites.js    loads assets/, draws painted sprites, tier/flash tints
assets/           processed game art (+ PROMPTS.md provenance)
tools/            chroma-key / sheet-split / seamless-strip scripts (Pillow + numpy + scipy)
src/game.js       state machine, wave flow, combat rules, HUD, shop, menus
src/main.js       fixed-timestep loop, pixel-perfect scaling
DESIGN.md         research notes, design decisions, wave table
```

Game logic runs in a 480×270 logical space. The world and UI are drawn straight at
display resolution, scaled up by whole-number steps, so painted sprites stay sharp.
