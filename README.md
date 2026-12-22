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
zip -qr promo/thunklings-html5.zip index.html favicon.png src assets -x '*.DS_Store' -x 'assets/PROMPTS.md' -x 'assets/shelf/*'
```

## Layout

```
index.html       canvas + script tags (plain scripts, works from file://)
src/config.js    every tunable: waves, critters, king, courses, gifts
src/events.js    tiny event bus: rules emit, presentation listens
src/drum.js      the elastic ground: travelling pulses, echoes, claps, ice
src/actors.js    Thunklings, critters, falling rocks
src/king.js      Gorgemaw: tongue, appetite, rampage
src/game.js      courses, belly, gifts, scoring, state machine
src/bot.js       small AI: plays the title screen and the balance tests
src/sprites.js   loads and bakes the painted art, draws every actor
src/scene.js     cave, bending stone, perches, warnings, draw order
src/fx.js        particles, light, camera
src/ui.js        HUD, floating words, title and end screens
src/audio.js     drum-circle score and effects, all synthesised
src/input.js     keyboard, gamepad, touch, mouse
src/main.js      fixed-timestep loop and scaling
src/qa.js        ?qa=1 test bridge (inert otherwise)
tools/           art-processing scripts, and promo.js, which stages the store art
tools/qa/        test gate: syntax, lint, screenshots, bot playthroughs
DESIGN.md        why it is the way it is
```

## Tests

```bash
cd tools/qa && npm install && cd ../..
node tools/qa/check.js             # lint, rules, 14 screenshots, bots playing whole runs, balance (about 20 s)
node tools/qa/balance.js 1 0.4 20  # headless balance: players, bot skill, runs
```

`check.js` needs Playwright with Chromium (`npm i -g playwright && npx playwright install chromium`).

## Credits

Painted art made with Nano Banana, see `assets/PROMPTS.md`. Fonts: Lilita One (Juan Montoreano) and
Nunito (The Nunito Project Authors), SIL Open Font License 1.1, in `assets/fonts/`. Everything you
hear is synthesised in `src/audio.js`.
