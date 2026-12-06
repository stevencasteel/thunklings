# Thunklings

A single-screen, bonk-from-below arena platformer: the *Mario Bros.* (1983) /
*Bonkheads* (1997) formula distilled into one realm, 12 waves and a boss, with
modern game feel. Everything (art, background, sound, music) is procedural code:
there are no asset files.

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

## Layout

```
index.html        canvas + script tags (plain scripts, works from file://)
src/config.js     all tunables: physics, enemies, waves, difficulty
src/audio.js      WebAudio synth SFX + generative music
src/input.js      keyboard + gamepad
src/level.js      arena geometry, bump waves, ice, wrap-aware physics
src/entities.js   Player, Enemy (all types), Boss, Pickup, Wisp
src/art.js        all procedural drawing (swap for sprites later)
src/game.js       state machine, wave flow, combat rules, HUD, shop, menus
src/main.js       fixed-timestep loop, pixel-perfect scaling
DESIGN.md         research notes, design decisions, wave table
```

The world renders to a 480×270 canvas that is scaled up by whole-number steps.
UI text is drawn on top at full resolution so it stays sharp.
