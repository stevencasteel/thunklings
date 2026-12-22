// Every tunable lives here. Distances are logical px (432x243), times are seconds.
(function () {
  const G = (window.G = window.G || {});

  // localStorage throws in some sandboxed / third-party iframes (itch embeds), so guard it.
  G.store = {
    get(k, d = null) { try { const v = window.localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { window.localStorage.setItem(k, String(v)); } catch (e) { /* storage unavailable */ } },
  };

  G.W = 432;
  G.H = 243;

  // The drum: one springy stone skin stretched between two hollow logs.
  G.SKIN = { x0: 32, x1: 400, y: 203 };
  G.WAVE = {
    speed: 190,            // px/s along the skin
    echo: 0.45,            // strength kept when a wave bounces off a log
    kingDamp: 0.6,         // strength kept when a wave passes under the king
    min: 1.4,              // waves weaker than this vanish
    toss: 4,               // amplitude needed to toss a critter of weight 1
    bop: 5.5,              // amplitude that knocks a standing thunkling into the air
  };
  // Two mossy perches hanging over the drum: safe to stand on, great to dive from.
  G.PERCHES = [{ x: 101, y: 147, w: 54 }, { x: 331, y: 147, w: 54 }];

  G.PLAYER = {
    w: 13, h: 21,
    run: 124, accel: 1200, airAccel: 860, decel: 1600,
    grav: 1050, maxFall: 420, jumpV: -350, jumpCut: 0.45, coyote: 0.09, buffer: 0.12,
    slamV: 660, hang: 0.09, stuck: 0.14,
    fullDrop: 104,         // diving this far (or more) is a full-power thunk
    ampMin: 5.5, ampMax: 18,
  };

  // weight: how hard they are to toss. food: how much belly one is worth.
  G.CRITTERS = {
    grub:  { name: 'MUDGRUB',     w: 17, h: 12, speed: 21, weight: 1,   food: 1 },
    blob:  { name: 'SPLITBLOB',   w: 19, h: 15, speed: 17, weight: 1.1, food: 1.4 },
    mini:  { name: 'BLOBLET',     w: 11, h: 8,  speed: 30, weight: 0.8, food: 0.8 },
    mole:  { name: 'TUNNELER',    w: 18, h: 14, speed: 15, weight: 2.4, food: 3 },
    quill: { name: 'QUILLBACK',   w: 18, h: 14, speed: 24, weight: 1.1, food: 1.8 },
    rime:  { name: 'RIMECRAWLER', w: 16, h: 12, speed: 26, weight: 1,   food: 1.2 },
    sting: { name: 'STINGWING',   w: 15, h: 12, speed: 40, weight: 1,   food: 1.8 },
    wisp:  { name: 'CINDERWISP',  w: 11, h: 12, speed: 38, weight: 1,   food: -0.7 },
    bat:   { name: 'DANGLER',     w: 15, h: 12, speed: 60, weight: 1,   food: 2 },
  };

  G.KING = {
    baseH: 48, growH: 5.4,          // drawn height, + per course
    baseR: 100, growR: 4.4,          // tongue reach, + per course
    chainHop: 118,                  // how far the tongue can jump from one catch to the next
    react: 0.2,                     // a critter must be airborne this long before he notices
    lock: 0.64, lockHangry: 0.44, lockGrow: 0.012,   // a thunkling airborne in reach this long gets hunted (less, each course)
    lockTumble: 0.5,                // ...but he aims this much slower while you tumble, so a stomp you react to is survivable
    tongueOut: 860, tongueIn: 820, reelPrey: 330,
    hungry: 0.34,                   // below this he gets restless; a rampage ends above it
    windup: 0.62, windupHangry: 0.5,
  };

  // One new ingredient per course. goal: food needed for a full belly. drain: belly lost per second.
  G.COURSES = [
    { name: 'MUDGRUB TARTARE', sub: 'Get behind them and thunk', add: 'grub', pool: { grub: 1 }, goal: 6.5, drain: 0.011, pop: 4, every: 2.0 },
    { name: 'SPLITBLOB SOUP', sub: 'Hit them hard and they split', add: 'blob', pool: { blob: 3, grub: 2 }, goal: 15, drain: 0.026, pop: 5, every: 1.9 },
    { name: 'TUNNELER ROAST', sub: 'Too heavy for a small thunk. Dive from a perch', add: 'mole', pool: { mole: 3, grub: 3, blob: 1 }, goal: 21, drain: 0.03, pop: 5, every: 1.9 },
    { name: 'PRICKLY PICKLES', sub: 'One thunk flips them. The next one serves them', add: 'quill', pool: { quill: 4, grub: 2, blob: 1 }, goal: 24, drain: 0.034, pop: 6, every: 1.7 },
    { name: 'COLD CUTS', sub: 'Ice stops waves. Eating it freezes the king', add: 'rime', pool: { rime: 3, grub: 3, mole: 1, blob: 1 }, goal: 27, drain: 0.036, pop: 6, every: 1.6 },
    { name: 'HONEY-GLAZED STINGWING', sub: 'Lure them past the king', add: 'sting', pool: { sting: 3, grub: 3, blob: 2, mole: 1 }, goal: 36, drain: 0.042, pop: 6, every: 1.5, cap: { sting: 2 } },
    { name: 'CINDERWISP FLAMB\u00c9', sub: 'Too spicy! Snuff the flames before he eats one', add: 'wisp', pool: { wisp: 3, grub: 3, blob: 3, quill: 1 }, goal: 27, drain: 0.032, pop: 7, every: 1.4, cap: { wisp: 1 } },
    { name: 'MIDNIGHT WINGS', sub: 'Grabbed? Thunk to break free', add: 'bat', pool: { bat: 2, grub: 3, blob: 2, mole: 2, rime: 1 }, goal: 44, drain: 0.044, pop: 7, every: 1.4, cap: { bat: 2 } },
    { name: 'THE BOTTOMLESS FEAST', sub: 'He is not asking nicely', pool: { grub: 4, blob: 3, mole: 2, quill: 2, rime: 1, sting: 1, wisp: 1, bat: 1 }, goal: 58, drain: 0.034, pop: 9, every: 1.1, start: 0, cap: { sting: 1, wisp: 1, bat: 1 }, finale: true },
  ];

  // The king burps up three of these between courses. Touch one to keep it.
  G.GIFTS = {
    skull:  { name: 'THICK SKULL', desc: 'Stronger thunks', icon: 'p1_hat', max: 2 },
    feet:   { name: 'QUICK FEET', desc: 'Run faster', icon: 'gem_swift', max: 2 },
    spring: { name: 'SPRINGY KNEES', desc: 'Jump and bounce higher', icon: 'spring', max: 2 },
    after:  { name: 'AFTERSHOCK', desc: 'Every thunk sends a second wave', icon: 'waves', max: 1 },
    echo:   { name: 'LOUD LOGS', desc: 'Waves bounce back at full strength', icon: 'log', max: 1 },
    bubble: { name: 'BITTER BUBBLE', desc: 'The first swallow each course is free', icon: 'gem_shield', max: 1 },
    float:  { name: 'LIGHT LUNCH', desc: 'Tossed critters hang in the air longer', icon: 'balloon', max: 1 },
    heart:  { name: 'EXTRA HEART', desc: 'One more chance', icon: 'heart', max: 9 },
  };

  G.HEARTS = { solo: 4, duo: 5, max: 7 };
})();
