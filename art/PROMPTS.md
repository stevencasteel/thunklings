# Asset provenance

All painted assets were generated with **Nano Banana 2.1** (Google AI Studio),
4K output (5504×3072, 16:9), in one multi-turn chat so the style stays consistent.
4K originals are kept in `art-source/` (git-ignored, ~55 MB). Processed with `tools/art/`:

* `tools/art/sheet.py raw.jpg outdir name1,name2,… size` keys out the green screen,
  splits the sheet into sprites (reading order), crops and resizes them
  (`FIT=1` = fit each sprite in a size×size box; otherwise one scale for the whole sheet).
* `tools/art/strips.py` cuts the ledge/floor strips and cross-fades their ends so they tile.

Files are in `assets/`, without their extension:

| File | Source | Processed to |
|---|---|---|
| `world/cave` | background plate | 1920×1080 JPEG |
| `p1/*`, `p2/*` | heroes sheet (2×4 poses) | 160 px tall idle, shared scale |
| `critters/*/` | creature sheet (2×4) | fit 128 px |
| `king/*` | boss | fit 480 px |
| `world/log`, `ui/bubble`, `icons/*` | prop sheet (2×4) | fit 128 px |
| `world/ledge` | strip sheet | 112 / 220 px tall, seamless |
| `ui/logo` | title logo | 1200 px wide |

## Prompts (abridged)

Every sprite prompt asked for: *same art style, flat solid pure green (#00FF00) chroma-key
background, no gradient, no shadows, no text, evenly spaced, side view facing RIGHT,
thick dark outline.*

1. **Background**: vast underground cavern "The Hollow", indigo/violet walls, stalactites
   with teal and magenta crystals, bioluminescent mushrooms along the bottom, hand-painted
   indie style, dark and low-contrast in the center, no platforms, characters, or text.
2. **Heroes**: "Thunklings", stocky cave-goblin kids with oversized round heads and a flat
   stone helmet. Row 1 amber/cream (idle, run, jump with fists up, knocked out),
   row 2 teal/mint with a red-brown helmet, same poses.
3. **Creatures**: Mudgrub caterpillar, Quillback hedgehog, Stingwing bee, Tunneler mole,
   Rimecrawler ice beetle, Dangler bat, Splitblob slime, Cinderwisp fireball.
4. **Boss**: Gorgemaw, a giant warty olive cave toad-beast with a toothy maw, amber eyes,
   cream belly, and a crown of teal/violet crystals.
5. **Props**: hollow mossy log (burrow), Quake Stone tablet with an orange spiral rune,
   gold glimmer coin, soap-bubble shield, sapphire/silver-winged/violet/orange gems.
6. **Strips**: full-width seamless mossy brick ledge (thin) and three-row mauve brick floor.
7. **Logo**: "THUNKLINGS" in chunky amber stone letters, purple outline, crystals,
   stone helmet resting on the U.

## Animation frames

Generated in a second chat ("Hero Animation Sprite Sheet Design"), attaching the
original sheets from `art-source/ref/` as design references. Same green-screen rules.

| Sheet | Frames | Split with |
|---|---|---|
| P1 hero | run ×4, idle ×2 (breath/blink), jump, fall | uniform scale, 170 px |
| P2 hero | "redraw the same sheet recolored teal" | same |
| Grub + Quillback | walk ×4, dazed (belly-up) each | `ROWFIT=1`, 128 px |
| Stingwing + Tunneler | fly ×4 / walk ×4, dazed | `ROWFIT=1` |
| Dangler + Splitblob | fly ×4 + hang (upside-down perch) / squash-hop ×4 + dazed puddle | `ROWFIT=1` |
| Rimecrawler + Cinderwisp | walk ×4 + dazed / flame flicker ×4 + smoke puff | `ROWFIT=1` |
| Gorgemaw | walk ×3, spit, leap, dazed | uniform scale, then ×0.7 |

Notes: the hero "run1" frame came back as a standing pose, so the run cycle is
`run2, run3, run4, run3` from the sheet (renamed 1-4). The bat's hang frame had a
perch stick drawn above it, which was cropped off. The blob's size reference is
`walk2` (walk1 is the squashed pose).

`art/unused/` holds painted art the current game no longer draws (floor strip, Quake Stone, coin,
single-pose fallbacks), and `art/unused/promo/` the original painted key art and itch images, which
show the first version of the game. None of it is loaded, and it can be left out of builds.

Made from the painted art, not generated: `p1/hat` and `p2/hat` are cut from the idle frames, and
`logo.webp` had the grey fringe around its outline removed.
