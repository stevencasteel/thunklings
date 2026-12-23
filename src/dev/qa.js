// The QA bridge: window.QA lets tools/qa play the real game step by step and photograph exact frames.
// Inert unless the address has ?qa=1. It loads first so it can seed Math.random, and then the
// realtime loop in app/main.js never starts.
(function () {
  const params = new URLSearchParams(location.search);
  if (params.get('qa') !== '1') return;
  window.QA_MODE = true;
  const G = (window.G = {});
  const SEED = +params.get('seed') || 1337, STEP = 1 / 120;
  const round = (v, places) => Math.round(v * 10 ** places) / 10 ** places;

  // ---------------------------------------------------------------- the same dice every time
  let dice = 0;
  const seed = (s) => { dice = (s >>> 0) || 1; };
  Math.random = function () {
    dice = (dice + 0x6d2b79f5) | 0;
    let t = Math.imul(dice ^ (dice >>> 15), 1 | dice);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  seed(SEED);

  // ---------------------------------------------------------------- everything that goes wrong
  const log = { consoleErrors: [], consoleWarnings: [], pageErrors: [] };
  addEventListener('error', (e) => log.pageErrors.push(String((e.error && e.error.stack) || e.message)));
  addEventListener('unhandledrejection', (e) => log.pageErrors.push('unhandledrejection: ' + String(e.reason)));
  for (const [method, list] of [['error', log.consoleErrors], ['warn', log.consoleWarnings]]) {
    const print = console[method].bind(console);
    console[method] = (...args) => { list.push(args.map((x) => (x && x.stack) || String(x)).join(' ')); print(...args); };
  }
  const errorCount = () => log.consoleErrors.length + log.pageErrors.length;

  // ---------------------------------------------------------------- driving
  const held = new Set();
  function key(code, down) {
    if (down) held.add(code); else held.delete(code);
    dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }));
  }
  const releaseAll = () => { for (const code of [...held]) key(code, false); };
  const tick = () => G.Main.tick(), render = () => G.Main.render();
  const step = (seconds) => { for (let i = 0, n = Math.max(1, Math.round(seconds / STEP)); i < n; i++) tick(); };
  function until(happens, longest = 6) {
    for (let i = 0, n = Math.round(longest / STEP); i < n; i++) { if (happens()) return true; tick(); }
    return !!happens();
  }

  // ---------------------------------------------------------------- staging
  // back to a clean title screen with fresh dice
  function restore(s = SEED) {
    const g = G.Game;
    releaseAll();
    seed(s);
    G.Storage.set = () => {};
    G.Records.best = 41250;
    G.Autopilot.skill = 1;
    g.autopilot = false;
    g.t = 0;
    g.toTitle();
  }
  // start a run at a course (0-based) with the kitchen closed: scenarios put their own critters down
  function begin(course, players = 1, { belly = 0.6, score = 0, gifts = {} } = {}) {
    const g = G.Game;
    g.newRun(players);
    g.king.growTo(course);
    g.king.shownHeight = g.king.height;
    g.startCourse(course);
    g.kitchen.close();
    Object.assign(g, { lesson: null, courseT: 5, belly, score, gifts });
    G.Messages.clear();
    G.Hud.sync();
    return g;
  }
  function put(type, x, dir = 1, state = {}) {
    const e = G.Critter.create(type, x, dir);
    if (e.state === 'enter') { e.state = 'walk'; e.t = 2; e.y = G.Drum.y(x); }
    if (type === 'wisp') { e.state = 'hop'; e.vy = -120; e.y -= 14; }
    G.Game.critters.push(Object.assign(e, state));
    return e;
  }
  const air = (p, x, y, vy = 0) => Object.assign(p, { x, y, vy, vx: 0, grounded: false, perch: null, state: 'ok', airTime: 0.1, coyote: 0, jumpCut: true });

  // ---------------------------------------------------------------- the photo album
  const SCENARIOS = {
    '00_title': {
      note: 'Title: logo, tagline, 1/2 player choice; attract mode plays itself on the drum below.',
      run() {
        step(5.2);
      },
    },
    '01_first_minute': {
      note: 'Start of course 1: a small king, grubs walking in from the logs, the first tutorial line.',
      run() {
        G.Game.newRun(1);
        step(5.4);
      },
    },
    '02_dive': {
      note: 'P1 diving head-first; the ground lights up as far as the wave would toss a grub.',
      run() {
        const g = begin(1);
        put('grub', 160);
        put('grub', 178, -1);
        put('blob', 196, -1);
        air(g.players[0], 140, 112);
        g.players[0].startDive();
        step(0.15);
      },
    },
    '03_thunk': {
      note: 'Just after impact: two crests roll outward through the stone, tossing critters toward the king.',
      run() {
        const g = begin(1);
        for (const [t, x] of [['grub', 128], ['grub', 146], ['blob', 166]]) put(t, x, 1);
        air(g.players[0], 104, 108);
        g.players[0].startDive();
        until(() => g.players[0].state === 'stuck', 1);
        step(0.26);
      },
    },
    '04_mouthful': {
      note: 'One lash, many catches: the tongue zigzags through everything airborne.',
      run() {
        const g = begin(4, 1, { score: 21400 });
        for (const [t, x] of [['grub', 108], ['grub', 121], ['blob', 134], ['grub', 146], ['blob', 158]]) put(t, x, 1);
        air(g.players[0], 88, 90);
        g.players[0].startDive();
        until(() => g.king.tongue && g.king.tongue.caught.length >= 4, 2);
      },
    },
    '05_on_the_menu': {
      note: 'P1 has been airborne inside the king\'s reach too long: the lock-on ring is almost closed.',
      run() {
        const g = begin(3, 1, { score: 14800 });
        put('quill', 90, 1);
        put('grub', 350, -1);
        g.king.dir = -1;
        air(g.players[0], 150, 150, -330);
        g.players[0].jumpCut = false;
        key('KeyW', true);
        until(() => g.players[0].aim > 0.86, 2);
      },
    },
    '06_swallowed': {
      note: 'Too late. The king reels P1 in.',
      run() {
        const g = begin(3, 1, { score: 14800 });
        put('grub', 350, -1);
        air(g.players[0], 140, 140, -340);
        g.players[0].jumpCut = false;
        key('KeyW', true);
        until(() => g.king.tongue && g.king.tongue.caught.length, 2);
        step(0.05);
      },
    },
    '07_hangry': {
      note: 'Belly empty: the king goes HANGRY, the cave turns red and he winds up a leap at P1 (landing mark on the drum).',
      run() {
        const g = begin(5, 1, { belly: 0.002, score: 30900 });
        put('grub', 120);
        put('blob', 310, -1);
        until(() => g.king.hangry, 2);
        g.players[0].x = 120;
        until(() => g.king.state === 'windup' && g.king.t > 0.4, 4);
      },
    },
    '08_tidal_wave': {
      note: 'Rampage landing: red crests race outward and critters fly; P1 hops the wave.',
      run() {
        const g = begin(5, 1, { belly: 0.002, score: 30900 });
        for (const x of [100, 130, 300, 340]) put(x % 20 ? 'blob' : 'grub', x);
        until(() => g.king.hangry, 2);
        g.players[0].x = 70;
        until(() => g.king.state === 'leap', 4);
        until(() => g.king.state !== 'leap', 2);
        step(0.16);
        g.players[0].state === 'ok' && g.players[0].jump(g);
        step(0.12);
      },
    },
    '09_burp': {
      note: 'Belly full: an arena-clearing burp before the next course.',
      run() {
        const g = begin(4, 1, { belly: 0.97, score: 26000 });
        for (const x of [80, 126, 300, 350]) put('grub', x);
        g.fullBelly();
        until(() => g.phase === 'burp', 3);
        step(0.22);
      },
    },
    '10_gifts': {
      note: 'He burps up three bubbles between courses; jump into one to keep it.',
      run() {
        const g = begin(4, 1, { belly: 0.97, score: 26000, gifts: { skull: 1, spring: 1 } });
        g.fullBelly();
        until(() => g.phase === 'gift', 5);
        step(1.4);
      },
    },
    '11_coop_rush': {
      note: '2-player, course 8, bots playing: danglers, tunnelers, frost and crossing waves.',
      run() {
        const g = G.Game;
        g.newRun(2);
        g.king.level = 7;
        g.king.shownHeight = g.king.height;
        g.startCourse(7);
        g.lesson = null;
        g.autopilot = true;
        g.score = 58200;
        G.Hud.sync();
        g.hearts = 4;
        step(9.4);
        const [a, b] = g.players, seen = (p) => (p.state === 'ok' || p.state === 'slam') && p.aim < 0.3;
        until(() => G.Drum.waves.length >= 2 && seen(a) && seen(b) && Math.abs(a.x - b.x) > 110 && g.critters.some((e) => e.state === 'air') && g.phase === 'eat' && !g.king.hangry, 60);
      },
    },
    '12_the_king_sleeps': {
      note: 'Win: fed to a standstill, flat on his back and snoring.',
      run() {
        const g = begin(8, 1, { belly: 0.98, score: 87650 });
        Object.assign(g.stats, { eaten: 148, bestMouthful: 8, thunks: 231, swallowed: 2, time: 402 });
        g.fullBelly();
        until(() => g.state === 'won', 9);
        step(2.4);
      },
    },
    '13_still_hungry': {
      note: 'Game over.',
      run() {
        const g = begin(5, 1, { score: 33420 });
        Object.assign(g.stats, { eaten: 63, bestMouthful: 5, thunks: 118, swallowed: 4, time: 214 });
        g.hearts = 1;
        put('grub', 366, 1);
        air(g.players[0], 160, 140, -340);
        g.players[0].jumpCut = false;
        key('KeyW', true);
        until(() => g.state === 'over', 8);
        step(2.2);
      },
    },
  };

  // ---------------------------------------------------------------- measuring
  function snapshot() {
    const g = G.Game, { king } = g;
    return {
      state: g.state, phase: g.phase, course: g.course + 1, belly: round(g.belly, 2), hearts: g.hearts, score: g.score, gifts: g.gifts,
      players: g.players.map((p) => ({ x: round(p.x, 1), y: round(p.y, 1), state: p.state, grounded: p.grounded, aim: round(p.aim, 2) })),
      critters: g.critters.map((e) => ({ type: e.type, state: e.state, x: round(e.x, 1), y: round(e.y, 1) })),
      king: { x: round(king.x, 1), state: king.state, level: king.level, hangry: king.hangry, caught: king.tongue ? king.tongue.caught.length : null, reach: round(king.reach, 1) },
      waves: G.Drum.waves.map((w) => ({ x: round(w.x, 1), dir: w.dir, power: round(w.power, 1), kind: w.kind })), rocks: g.rocks.length, effects: G.Effects.counts,
    };
  }
  function summarise(times) {
    const sorted = times.slice().sort((a, b) => a - b);
    return { avg: round(times.reduce((a, b) => a + b, 0) / times.length, 2), p95: round(sorted[Math.floor(0.95 * sorted.length)], 2), max: round(sorted[sorted.length - 1], 2) };
  }
  // the cost of a 60 Hz frame: two steps, then a render (reading a pixel back makes the browser finish drawing)
  function perf(frames = 240) {
    const update = [], draw = [], c = G.Main.canvas.getContext('2d');
    for (let i = 0; i < 30; i++) { tick(); tick(); render(); }
    c.getImageData(0, 0, 1, 1);
    for (let i = 0; i < frames; i++) {
      const start = performance.now();
      tick(); tick();
      const updated = performance.now();
      render();
      c.getImageData(0, 0, 1, 1);
      update.push(updated - start);
      draw.push(performance.now() - updated);
    }
    const total = update.map((ms, i) => ms + draw[i]);
    return { frames, updateMs: summarise(update), renderMs: summarise(draw), frameMs: summarise(total), framesOver16ms: total.filter((ms) => ms > 16.7).length };
  }
  // the autopilot plays whole runs, rendering now and then: catches errors, dead ends and runaway counts
  function soak(runs = 4) {
    const played = [], before = errorCount();
    for (let r = 0; r < runs; r++) {
      restore(500 + r);
      const g = G.Game;
      g.newRun(1 + (r % 2));
      Object.assign(g, { autopilot: true, hearts: 60 });
      G.Autopilot.skill = r < 2 ? 1 : 0.35;
      let maxCritters = 0, maxParticles = 0;
      for (let i = 0; i < 1200 / STEP && g.state === 'play'; i++) {
        tick();
        if (i % 240 === 0) render();
        maxCritters = Math.max(maxCritters, g.critters.length);
        maxParticles = Math.max(maxParticles, G.Effects.counts.particles);
      }
      const { time, eaten, bestMouthful, swallowed, rampages } = g.stats;
      played.push({ players: g.playerCount, skill: G.Autopilot.skill, end: g.state, course: g.course + 1, seconds: Math.round(time), score: g.score, eaten, bestMouthful, swallowed, rampages, maxCritters, maxParticles });
    }
    restore();
    return { errorsDuringSoak: errorCount() - before, runs: played };
  }

  window.QA = {
    log, seed, key, releaseAll, step, until, restore, begin, put, air, snapshot, perf, soak, render,
    scenarios: () => Object.keys(SCENARIOS).map((name) => ({ name, note: SCENARIOS[name].note })),
    // resolves once every image and font has arrived (or given up)
    async ready() {
      while (!G.Images || !G.Images.ready) await new Promise((done) => setTimeout(done, 25));
      if (document.fonts) await document.fonts.ready;
      return G.Images.report;
    },
    run(name) {
      const scenario = SCENARIOS[name];
      if (!scenario) throw new Error('unknown scenario ' + name);
      restore();
      scenario.run();
      releaseAll();
      render();
      return { scenario: name, note: scenario.note, ...snapshot() };
    },
  };
})();
