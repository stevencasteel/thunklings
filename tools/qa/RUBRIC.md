# Thunklings — Gauntlet rubric (100 points)

The blind critic scores **only what visibly rendered in the screenshots and what the telemetry
proves**. Code that exists but did not show up earns nothing.

**Pass bar:** total **≥ 85 / 100**, **every** dimension **≥ 70 %** of its points, and **0**
console errors / page errors / failed requests in `telemetry.json`.

## Reference benchmarks

The bar is set by three best-in-class games whose strengths map onto this genre (single-screen
arena platformer, painted 2D art, bonk-from-below combat, boss finale):

1. **TowerFall Ascension** (single-screen arena benchmark): every actor reads instantly against a
   detailed backdrop; kills land with chunky, unmistakable feedback (feather bursts, freeze-frames,
   flashes); screen-wrap and arena framing are always clear; the HUD stays out of the way yet is
   always legible; co-op chaos still reads.
2. **Rayman Legends** (painted-2D juice benchmark): saturated, rim-lit characters pop off a darker,
   softer, less saturated painted background; elastic squash and stretch; generous sparkles, lums and
   collectible bursts; celebratory, typographically confident UI with bespoke framing (not plain
   rectangles); score feedback feels rewarding.
3. **Cuphead** (boss and telegraph benchmark): every attack has a readable wind-up (anticipation
   pose, flash, warning shape or marker) before it lands; phases escalate visibly; hits on the boss
   feel heavy (flash, shake, debris); the knockout is a spectacle with a bold "KNOCKOUT"-style
   moment; menus and cards share one cohesive art direction.

## Dimensions

### 1. Silhouette & colour readability (20)
Observable traits:
- Players, enemies, pickups and hazards separate from the painted background at a glance (value
  contrast, rim light, outline or glow). No actor is camouflaged against ledges or foliage.
- Each enemy archetype is distinct in shape and colour; enemy state is readable (walking, flipped or
  dazed, angry or tier tint, frozen).
- P1 and P2 are clearly different, and the active player is never lost in a crowd.
- Background stays subordinate to gameplay (darker or desaturated), and the arena layout (ledges,
  floor, burrows, Quake Stone) is crisp.

### 2. Telegraph clarity & combat fairness (15)
- Dangerous moments are announced before they hit: boss leap, stomp and spit wind-ups or landing
  markers; enemy wake-up warnings; dive-bomb warnings; hazard spawn tells.
- Bonk interactions read: a visible bump wave or impact under the hit critter, and a clear
  flipped (vulnerable) state.
- The boss's vulnerability window (flipped belly-up) and its crack meter are obvious in the world,
  not only in the HUD.

### 3. Juice, VFX & kinetic energy (20)
- Kicks, chains, Quake, boss hits and boss death produce layered, chunky VFX: impact flashes,
  shockwaves or rings, sparks, debris, trails, screen flash, hit-stop and shake. Tiny 1–2 px square
  specks do not count as layered VFX.
- Chain combos escalate visibly, with each link bigger or brighter than the last.
- Motion is legible in stills: motion trails on kicked critters, squash and stretch, dust on landing.
- The world reacts: ledges flex, light pulses, ambient particles.

### 4. World / UI cohesion & HUD (15)
- HUD is legible, well spaced and framed, with icons instead of bare text where it helps; no overlaps
  or clipping; boss bar framed and readable.
- Menus, cards, shop, pause and end screens share one bespoke art direction (panels, typography,
  colour) that matches the painted world; nothing looks like a debug overlay.
- Typography is consistent with clean outlines and a confident hierarchy.
- No visual artifacts (black borders during shake, z-fighting, misaligned sprites, stray pixels).

### 5. Pacing, escalation & climax spectacle (15)
- The shot sequence shows clear escalation: a calm opening, a busier mid-game, a dense late wave,
  then the boss.
- The boss fight feels like a set piece: dramatic presence, phase escalation cues, arena changes.
- The knockout and victory deliver a celebratory payoff; the game-over screen is dignified and
  informative.
- Wave intros and the new-threat card build anticipation.

### 6. Technical stability & polish (15)
- `telemetry.json`: 0 console or page errors, 0 failed requests, all assets loaded, soak run
  error-free with no runaway entity or particle counts, frame cost comfortably under 16.7 ms.
- Telemetry state matches what is on screen (e.g. a boss bar is visible only when a boss exists,
  and the scenario note matches the frame).
- Clean edges: nothing half-drawn, no placeholder art, no debug text.

## Shot list (captured by `tools/qa/capture.js`, one PNG per scenario)

`00_title`, `01_threat_card`, `02_wave_intro`, `03_combat_chain`, `04_quake_impact`, `05_shop`,
`06_boss_windup`, `07_boss_leap`, `08_boss_flipped`, `09_boss_death`, `10_victory`, `11_game_over`, plus
`telemetry.json` (one entry per shot, a `note` saying what the frame is meant to show, perf, soak).
