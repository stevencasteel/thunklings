// The stage. Distances are logical px, times are seconds, wave power is px of crest.
(function () {
  const G = window.G;

  G.W = 432;
  G.H = 243;

  // The drum: one springy stone skin stretched between two hollow logs.
  G.GROUND = { left: 32, right: 400, y: 203 };
  G.WAVES = {
    speed: 190,                      // px/s along the skin
    echoKeep: 0.45,                  // strength kept when a wave bounces off a log
    underKing: 0.6,                  // strength kept when a wave passes under the king
    faintest: 1.4,                   // waves weaker than this vanish
    reach: 90, reachPerPower: 9,     // how far one carries before it has faded to a third
    toss: 4,                         // power needed to toss a critter of weight 1
    bop: 5.5,                        // power that knocks a standing thunkling into the air
  };
  // Two mossy perches hanging over the drum: safe to stand on, great to dive from.
  G.PERCH_SPOTS = [{ x: 101, y: 147, w: 54 }, { x: 331, y: 147, w: 54 }];
})();
