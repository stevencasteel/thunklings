# Thunklings: design notes

## One rule

> **Anything airborne is dinner.**

Everything in the game is a consequence of that sentence.

* It's how you **score**: get critters off the ground near the king.
* It's how you **lose**: you have to leave the ground to do your job.
* It's how **hazards** work: nothing deals damage. A Quillback, a Stingwing, a falling rock, your
  partner's wave and the king's own stomp all do the same thing: they knock you into the air. Far
  from the king that's slapstick. Close to him it's lunch.

## One verb

The **thunk**: jump, flip, dive skull-first. The ground is an elastic skin, and the impact splits
into two waves that roll outward.

* Height is power, so the strongest play is also the longest time in the air.
* Direction comes from where you stand. Waves push away from you, so get *behind* the food.
* Waves add up, echo off the logs, die on ice and clap when they collide, so timing two of them is a
  real skill. The rebound, the perches and the king's back are three different ways to gain height.

## One meter

The belly has two ends. Fill it and the course is won. Empty it and he goes **hangry**: he hunts,
stomps tidal waves and shakes the ceiling loose until he's fed. His own stomps toss critters too, so
a rampage tends to feed itself out. It's a crisis, not a death spiral.

## Mouthfuls

The tongue chains from catch to catch, so one good thunk through a crowd goes down in one lash.
Points grow with the square of the mouthful, and the belly gets a bonus as well. Feeding him one grub
at a time is safe and slow. Letting a crowd build while the belly drains is the whole game.

## Courses

| # | Adds | What it teaches |
|---|---|---|
| 1 | Mudgrub | stand behind it, thunk it at the king |
| 2 | Splitblob | hit it hard: it splits, and two bites beat one |
| 3 | Tunneler | heavy, so go and find some height |
| 4 | Quillback | bops you on contact; first thunk flips it, the second serves it |
| 5 | Rimecrawler | its ice stops waves; eating it freezes the king (useful in a rampage) |
| 6 | Stingwing | already airborne, so lure it past him |
| 7 | Cinderwisp | the one thing he must *not* eat: snuff it with any wave |
| 8 | Dangler | carries you up to tongue height; thunk to break free |
| 9 | the feast | everything, and he starts hangry |

He grows every course, so his reach and his weight on the skin grow with him.

Between courses he burps up three gifts and you touch one. No shop, no currency, no menu.

## Feel and readability

* The wave **is** the effect. Particles are few and physical (dust, stone chips, slime).
* Colour has a job: amber and teal waves are the players', **red always means the king or danger**.
* Before a dive, the ground lights up as far as the wave would still toss a grub.
* The king's reach is a dome that lights up whenever something is in the air. Food tossed outside it
  says so ("out of reach!").
* Danger on the ground is always the same mark: a red lip on the stone, as wide as the trouble.
* A stomp is a fright, not a sentence. He aims at half speed while you tumble, and a dive you press
  mid-tumble comes out the moment it can. React and you live; freeze and you're dinner.
* When the king aims at you, a ring closes and a tick rises. The same rule applies to both sides:
  touch the ground in time and the tongue misses.
* In solo play your own waves never knock you down; they boost your jump. In co-op your partner's do.
* Thunks are tuned. Where you land picks the note, always in key with the drum-circle score.
* The tutorial is four lines, each gone once you've done it. The king is patient until then.
* Food has its own colours (toast grubs, pink jelly) that nothing else in the cave uses.

## Balance

`tools/qa/balance.js` runs the real rules headlessly with a bot of adjustable skill. Targets: runs of
6 to 8 minutes, 25 to 60 seconds per course, one or two rampages per run, and a clumsy player
finishing more often than not.
