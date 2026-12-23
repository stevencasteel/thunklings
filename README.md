# Thunklings

![Thunklings](promo/screens/mouthful.jpg)

**The ground is a drum. Your king is a toad. Anything airborne is dinner, including you.**

You are a Thunkling: small, loyal, rock on your head. Your king, Gorgemaw, is always hungry, and his
tongue takes anything that leaves the ground. So jump, flip, and dive skull-first into the springy
stone. The *thunk* rolls out as a real wave and tosses critters into the air for him to eat. Just
don't hang around up there yourself.

**Play it:** [itch.io](https://stevencasteel.itch.io/thunklings) · [GitHub Pages](https://stevencasteel.github.io/thunklings/)

1 or 2 players, about 7 minutes a run, then endless seconds.

## Controls

| | Player 1 | Player 2 | Gamepad | Touch |
|---|---|---|---|---|
| Move | A / D | ← / → | stick / d-pad | drag the left half |
| Jump | W / Space / J | ↑ / Enter | A | tap the right half |
| **Dive** | jump again in the air, or S | jump again in the air, or ↓ | A again / down | tap again |

Hold jump as you land a dive to spring off your own recoil. Hold down on the ground to brace against
someone else's wave. In solo play either layout works. `Esc` pauses, `M` mutes.

## How it plays

* **Higher dive, bigger wave.** The ground lights up to show how far it will toss a grub. Use the
  hanging perches, your own rebound, or the king's back (he's a trampoline).
* **Waves are physical.** They fade, bounce off the logs, stop at ice, and *clap* when two meet.
* **One lash, many catches.** His tongue leaps from bite to bite, so herd a crowd, then thunk once.
  Bigger mouthfuls are worth much more.
* **Nothing hurts you.** Hazards only knock you into the air. The air is what's dangerous.
* **Let his belly run dry and he goes HANGRY:** he hunts you, and every landing is a tidal wave.
* Nine courses, one new ingredient each. Fill him up and he burps you a gift.

## Run it

No build step. Open `index.html`, or serve the folder:

```bash
python3 -m http.server 8000
```

## Publishing

* **GitHub Pages** serves `main` from the repo root, so pushing `main` updates it.
* **itch.io**: build the upload zip and replace the HTML5 file on the itch edit page:

```bash
zip -qr promo/thunklings-html5.zip index.html favicon.png src assets -x '*.DS_Store'
```

## Layout

Plain scripts on one global, `G`, loaded in order by `index.html`. No bundler, and it works from `file://`.
The rules never call the presentation: they emit events, and sound, effects and interface listen.

```
index.html       the canvas, and every script in load order
src/core/        event bus, maths, lists, storage
src/config/      every number you might tune: arena, actors, courses, gifts
src/sim/         the rules. No drawing, no sound, runs headless
  drum             the elastic ground: waves, echoes, claps, ice
  thunkling        the player
  critters/        what they share, then one file per species
  king, tongue     appetite, catching, rampage
  kitchen          what walks in, and when
  gift-table       gifts between courses
  game             ties it together: courses, belly, hearts, score
  autopilot        plays the title screen and the balance runs
src/input/       keyboard, pointer (touch and mouse), gamepads, combined in controls
src/audio/       synth (voices), sounds (one per event), score (the music), audio (on, off, mute)
src/render/      surface, images, sprites, light; actors/ and world/ painters; scene (draw order)
src/effects/     particles, camera, and which event causes what
src/ui/          text, icons, messages, hud, screens
src/app/         session (pause, menus) and main (the loop)
src/dev/qa.js    test bridge, inert unless the address has ?qa=1
assets/          the art the game loads. A picture's name in code is its path: 'king/walk1'
art/             how the art was made, and painted art the game no longer uses
tools/qa/        the checks    tools/art/ image processing    tools/promo.js store pictures
DESIGN.md        why it is the way it is
```

### Where to change things

| To... | go to |
|---|---|
| tune anything | `src/config/` |
| add a critter | a spec in `config/actors.js`, a file in `sim/critters/`, its art in `render/actors/critter.js`, a place in a course |
| add a gift | `config/gifts.js`, then ask `game.giftLevel('id')` where it matters |
| add a sound or an effect | a function named after the event, in `audio/sounds.js` or `effects/effects.js` |
| add a script | its folder, and a line in `index.html` (`check.js` tells you if you forget) |

## Tests

```bash
cd tools/qa && npm install && cd ../..
node tools/qa/check.js             # lint, rules, 14 screenshots, bots playing whole runs, balance (about 20 s)
node tools/qa/balance.js 1 0.4 20  # headless balance: players, bot skill, runs
```

`check.js` needs Playwright with Chromium (`npm i -g playwright && npx playwright install chromium`).

## Credits

Painted art made with Nano Banana, see `art/PROMPTS.md`. Fonts: Lilita One (Juan Montoreano) and
Nunito (The Nunito Project Authors), SIL Open Font License 1.1, in `assets/fonts/`. Everything you
hear is synthesised in `src/audio/`.
