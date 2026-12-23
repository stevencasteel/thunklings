// The menu, start to finish.
(function () {
  const G = window.G;

  // One new ingredient per course.
  //   goal   food needed for a full belly        pool   what the kitchen sends, by weight
  //   drain  belly lost per second               crowd  how many critters it keeps on the drum
  //   debut  the ingredient introduced here      every  seconds between arrivals
  //   start  how full he begins                  cap    never more than this many of a kind
  G.COURSES = [
    { name: 'MUDGRUB TARTARE', tip: 'Get behind them and thunk', debut: 'grub', pool: { grub: 1 }, goal: 6.5, drain: 0.011, crowd: 4, every: 2.0 },
    { name: 'SPLITBLOB SOUP', tip: 'Hit them hard and they split', debut: 'blob', pool: { blob: 3, grub: 2 }, goal: 15, drain: 0.026, crowd: 5, every: 1.9 },
    { name: 'TUNNELER ROAST', tip: 'Too heavy for a small thunk. Dive from a perch', debut: 'mole', pool: { mole: 3, grub: 3, blob: 1 }, goal: 21, drain: 0.03, crowd: 5, every: 1.9 },
    { name: 'PRICKLY PICKLES', tip: 'One thunk flips them. The next one serves them', debut: 'quill', pool: { quill: 4, grub: 2, blob: 1 }, goal: 24, drain: 0.034, crowd: 6, every: 1.7 },
    { name: 'COLD CUTS', tip: 'Ice stops waves. Eating it freezes the king', debut: 'rime', pool: { rime: 3, grub: 3, mole: 1, blob: 1 }, goal: 27, drain: 0.036, crowd: 6, every: 1.6 },
    { name: 'HONEY-GLAZED STINGWING', tip: 'Lure them past the king', debut: 'sting', pool: { sting: 3, grub: 3, blob: 2, mole: 1 }, goal: 36, drain: 0.042, crowd: 6, every: 1.5, cap: { sting: 2 } },
    { name: 'CINDERWISP FLAMB\u00c9', tip: 'Too spicy! Snuff the flames before he eats one', debut: 'wisp', pool: { wisp: 3, grub: 3, blob: 3, quill: 1 }, goal: 27, drain: 0.032, crowd: 7, every: 1.4, cap: { wisp: 1 } },
    { name: 'MIDNIGHT WINGS', tip: 'Grabbed? Thunk to break free', debut: 'bat', pool: { bat: 2, grub: 3, blob: 2, mole: 2, rime: 1 }, goal: 44, drain: 0.044, crowd: 7, every: 1.4, cap: { bat: 2 } },
    { name: 'THE BOTTOMLESS FEAST', tip: 'He is not asking nicely', pool: { grub: 4, blob: 3, mole: 2, quill: 2, rime: 1, sting: 1, wisp: 1, bat: 1 }, goal: 58, drain: 0.034, crowd: 9, every: 1.1, start: 0, cap: { sting: 1, wisp: 1, bat: 1 }, finale: true },
  ];

  // Past the last course he asks for the feast again, a little more of it every time.
  G.SECONDS = { goal: 8, drain: 0.0015, start: 0.4 };
  G.DUO = { goal: 1.35, crowd: 1, every: 0.75 };   // more hands, more mouths
  G.START_BELLY = 0.45;

  G.HEARTS = { solo: 4, duo: 5, max: 7 };
  G.RANKS = [['LEGENDARY', 150000], ['ROYAL CHEF', 118000], ['HEAD DRUMMER', 85000], ['LINE COOK', 40000], ['SNACK', 0]];
})();
