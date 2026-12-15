# THUNKLINGS — Design Notes

A single-screen "bonk-from-below" arena platformer in the lineage of the 1983
arcade *Mario Bros.* and its 1997 Mac descendant *Bonkheads* (1 A.M. Productions /
Aspyr). This is an **original game built on that mechanical core**: names,
characters, art and audio are all new and generated procedurally in code.

## What the originals did (research summary)

| Source game | Mechanic kept here |
|---|---|
| Mario Bros. (1983) | Enemies emerge from top pipes, walk down the tiers, exit bottom pipes and re-emerge faster |
| Mario Bros. | You can't jump on enemies: bump the platform beneath them, then kick them off while flipped |
| Mario Bros. | Flipped enemies wake up angrier; bumping a flipped enemy rights it again |
| Mario Bros. | POW block (here: **Quake Stone**), limited charges, flips every grounded enemy |
| Mario Bros. | Last enemy of a wave goes into a frenzy; fireballs appear if you stall |
| Mario Bros. | Ice-freezer enemy that makes platforms slippery; two-hit "angry" enemy; airborne hopper |
| Bonkheads | Two-player co-op, Pac-Man style left/right screen wrap |
| Bonkheads | Enemies come from all directions — several animal-type pests, incl. flying ones |
| Bonkheads | Cash collected in play is spent on upgrades; power-up gems |
| Bonkheads | Easy / Medium / Hard; bosses (Bonkheads had three giant bosses across 12 realms) |

Bonkheads spread ~144 levels across 12 themed realms. **Thunklings distills that
into one realm (The Hollow), 12 waves, one boss**, looping at higher speed.

## Wave structure (one loop)

| # | Wave | New threat |
|---|---|---|
| 1 | The Hollow Wakes | Mudgrub (basic walker) |
| 2 | Prickly Neighbors | Quillback (needs 2 bonks) |
| 3 | **Bonus**: Glimmer Hunt → **Shop** | |
| 4 | Wings in the Dark | Stingwing (hopper; only bonkable on landing) |
| 5 | Diggers Below | Tunneler (burrows, invulnerable underground) |
| 6 | The Cold Creep | Rimecrawler (freezes tiles; one bonk shatters) |
| 7 | Danglers | Dangler (hangs under ledges, dive-bombs; bonk its perch) |
| 8 | **Bonus**: Glimmer Rush → **Shop** | |
| 9 | Split Decisions | Splitblob (splits into two Bloblets if it wakes) |
| 10 | The Hollow Hungers | everything |
| 11 | Last Light → **Shop** | everything, more of it |
| 12 | **GORGEMAW, the Hollow King** | boss |

Anti-stall hazard on any wave: **Cinderwisp** bouncing fireball, snuffed by a bonk.

## The boss — Gorgemaw

* Patrols the center ledge, leaps to the floor with a **stomp** (stuns grounded
  players — jump to dodge), spits minions, charges along the floor.
* **Crack meter**: bonk the ledge under it (reachable from the outer ends of the
  low tier) 3 times quickly, kick dazed minions into it (+1), or hit the Quake
  Stone (instant). Full crack → flips belly-up.
* While belly-up, **touch it** to deal damage. 3 HP (4 on Hard). Each hit
  escalates: more minions, Quillbacks, then Cinderwisps.
* **Every leap is telegraphed**: a short wind-up crouch, then a landing marker on the
  target ledge stays up through the jump. From phase II leaps aim at players.
* **Phases change the arena**: from phase II the ceiling drops stalactites (each with
  a warning mark on the ledge below) on every wind-up and phase change, and the ledges
  and floor visibly crack. Phase III adds a timed drip and more breakage.
* **Knockout**: the killing blow freezes the frame, then the boss pops through its
  death throes before the realm-cleared results screen (run stats, new high score).

## Modern improvements over the originals

* **Feel**: coyote time, jump buffering, variable jump height, ledge-corner
  correction on head bonks, air control, squash & stretch, hit-stop, screen shake,
  particles, floating score text.
* **Readability**: wake-up telegraph (shaking + flashing), speed tiers shown by
  color (green → yellow → orange → red), per-enemy intro cards with a one-line tip
  the first time each threat appears.
* **Combo chains**: kicked enemies become projectiles that knock out others;
  score doubles per chained kick (×2, ×4, ×8).
* **Economy**: Glimmers (coins) drop from kicks; shop after waves 3, 8 and 11
  (extra life, Quake charge, shield, permanent upgrades).
* **Power-up gems**: Shield, Swift, Mega-Bonk (whole-ledge bonks), Quake charge.
* **Co-op**: shared lives & purse; bonking under your partner bounces them, never
  hurts them.
* **Painted art, procedural everything else**: painted WebP sprites (procedural
  fallbacks in `art.js`), procedural UI panels and effects, two bundled OFL fonts,
  synthesized SFX and a generative chiptune score.
* **Readability rules**: outlined and rim-lit actors, a background pushed back. Red
  means danger only (dive lines, stalactite marks, boss landing). Tiers use amber,
  orange and violet; a waking critter gets a white countdown ring and "!".
* **Quality gate**: `tools/qa/` drives deterministic screenshots and telemetry through
  the `?qa=1` bridge; see `tools/qa/GAUNTLET.md` for the blind-critic results.

## Hooks for turning this into your own game

* `src/config.js` — every tunable: physics, enemies, waves, difficulty, shop.
* `src/art.js` — all drawing lives here; swap shapes for sprite sheets later.
* `src/audio.js` — synth SFX + music; swap for sampled audio later.
* Enemy behaviours are `switch`ed by type in `src/entities.js`.
