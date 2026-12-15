# Thunklings Gauntlet Loop: results

An adversarial multi-agent quality loop. Parallel builders own disjoint files. A single coordinator
runs the verification gate. After every round, a **fresh-context Blind Critic** scores the build. The
critic sees only the rubric ([RUBRIC.md](RUBRIC.md)), the round's unmodified screenshots and
`telemetry.json`. It never sees the code or the conversation.

**Pass bar:** total ≥ 85/100, **every** dimension ≥ 70%, and 0 console errors, page errors or failed
requests.

**Benchmarks:**
- TowerFall Ascension: arena readability, chunky kill feedback.
- Rayman Legends: painted-2D juice, celebratory UI.
- Cuphead: telegraphs, boss phases, KNOCKOUT spectacle.

## Scores

| Dimension (max) | R0 baseline | R1 | R2 | **R3 final** |
|---|---|---|---|---|
| Silhouette & colour readability (20) | 12 | 15 | 15 | **16** (80%) |
| Telegraph clarity & fairness (15) | 5 | 11 | 12 | **13** (87%) |
| Juice, VFX & kinetic energy (20) | 4 | 13 | 14 | **16** (80%) |
| World / UI cohesion & HUD (15) | 6 | 12 | 12 | **13** (87%) |
| Pacing, escalation & climax (15) | 6 | 11 | 12 | **13** (87%) |
| Technical stability & polish (15) | 9 | 13 | 14 | **14** (93%) |
| **Total** | **42 FAIL** | **75 FAIL** | **79 FAIL** | **85 PASS** |
| Console / page errors, failed requests | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |

Evidence: [round0-baseline-42.jpg](evidence/round0-baseline-42.jpg) and
[round3-final-85.jpg](evidence/round3-final-85.jpg).

The final build is fully deterministic in QA mode: every shot came out pixel-identical across two
independent capture runs. Frame cost at 1080p in headless software raster was 5.6 ms on average,
p95 8.2 ms, max 12.8 ms, with 0 frames over 16 ms. The soak ran 480 s of randomized co-op over
every wave with 0 errors and bounded entity and particle counts.

## What each phase did

**Phase 0: foundation (coordinator plus two read-only audit agents)**
- Split the 700-line `game.js` into logic and three presentation modules (`fx.js`, `ui.js`,
  `render.js`), joined by an event bus (`events.js`), so builders could own disjoint files.
- Added the `?qa=1` bridge (`src/qa.js`): seeded RNG, fixed-step `QA.step()`, named scenarios that
  stop on exact peak frames, telemetry, a perf probe and an all-wave soak. Added `tools/qa/` with
  the headless capture, ESLint and the single `check.js` gate.
- Converted assets to WebP: 4.5 MB down to 1.2 MB, with no visible difference.
- Hardening:
  - storage guards for sandboxed itch iframes;
  - a loop that survives a bad frame;
  - frame sets used only once every frame has loaded;
  - auto-pause, plus audio suspend when the page is hidden;
  - gamepad audio unlock only after a real user gesture;
  - cached background, ledges and vignette.
- Logic fixes:
  - a Dangler softlock;
  - a belly hit that killed the hitter;
  - co-op players who never rejoined;
  - Stingwings climbing tiers;
  - lost 1UPs;
  - a boss farming exploit;
  - shop input carry-over;
  - double-scored rimes;
  - KING SLAIN going to the wrong player.

**Round 1** (42 → 75): four builders.
- **A, core:**
  - boss wind-up state, knockout freeze, run stats, live hi score, retry, pacing;
  - synthesized stingers and a fanfare.
- **B, world:**
  - outlined, rim-lit actors on a pushed-back background;
  - the leap landing marker;
  - the belly-up vulnerable state with crack pips;
  - the boss arena tint.
- **C, VFX:**
  - a particle vocabulary;
  - shockwaves, kick trails, Quake and knockout effects;
  - victory confetti;
  - camera shake.
- **D, UI:**
  - a stone, moss and crystal panel language with bundled OFL fonts;
  - a framed HUD and boss bar;
  - a KNOCKOUT splash, a results panel and a game-over panel.

**Round 2** (75 → 79): four builders.
- Stalactites that fall in phase II and later.
- Dangler dive-aim lines.
- Squash and stretch.
- Per-phase boss looks.
- Kicked critters drawn on top of their own impact flash.
- Running and landing dust.
- A KNOCKOUT that no longer buries the boss.
- Wake and spawn tells.
- A threat card styled as a hanging "wanted poster", and arched or cracked panels for the end screens.

**Round 3** (79 → 85): three builders; gameplay was frozen.
- Painted kick impact stars that escalate per chain link.
- X-ray player silhouettes when a player is hidden.
- Red reserved for danger only: a new tier hue ladder and a white wake countdown.
- The boss's white-hot wind-up crouch.
- Arena breakage from phase II.
- Ledge end caps and per-ledge detail.
- Crystal-chunk knockout.
- A crown-holding hero on the victory screen.
- A card-grid shop.

## Remaining defects (Round 3 critic, ranked by expected gain)

The pass has **no margin**: 85 exactly. These are the next things to fix:
1. **Quake ledge ripple:** the peak frame (04) shows torn, stair-stepped tile chunks. It should be
   one continuous bend. (~2 pts)
2. **Players in climax frames:** the x-ray P1 in 09 reads as a washed-out ghost; draw players on top
   at full saturation. P2's bump pose in 03 is hard to read. (~1.5)
3. **Kicked critters clump** inside the chain burst in 03. They need separation and per-body
   trails, plus a perceptible white impact flash. (~1.5)
4. **Occlusion and colour collisions:**
   - the Stingwing in 03 is hidden behind the tier-3 grub;
   - the tier-1 gold equals the dazed gold;
   - the teal bloblet reads as a pebble.

   (~1–1.5)
5. **Bonk and meter feedback:**
   - the bonk arc under the critter is faint;
   - the empty crack pips are thin;
   - FLIPPED! floats far above the boss.

   (~1)

Also flagged:
- the K.O. HUD label has low contrast;
- the wave ribbon overlaps the ledge end caps;
- the hero pokes out under the threat card;
- the wind-up eyes use the "dazed" star glyph;
- the shop hint should mention ←/→;
- the boss is modest in size, about 17% of screen width.

## Reproduce

```bash
cd tools/qa && npm install && cd ../..
node tools/qa/check.js qa-out     # syntax + lint + 12 shots + telemetry + perf + soak; exits non-zero on any error
tools/qa/packet.sh qa-out judge   # rubric + PNGs + telemetry only: the blind critic's whole world
```
