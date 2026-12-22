// QA bridge. Inert unless the page URL has ?qa=1. Loaded first so it can seed Math.random
// before anything else runs. In QA mode main.js does not start the realtime loop: a headless
// driver (tools/qa/capture.js) steps the fixed-timestep simulation explicitly with QA.step(),
// renders with QA.render() and screenshots exact frames. window.QA is the whole interface.
(function () {
  if (!/[?&]qa=1(&|$)/.test(location.search)) return;
  window.QA_MODE = true;

  // ---------------------------------------------------------------- deterministic RNG
  const params = new URLSearchParams(location.search);
  let rs = 0;
  const seed = (s) => { rs = (s >>> 0) || 1; };
  Math.random = function () {
    rs = (rs + 0x6d2b79f5) | 0;
    let t = Math.imul(rs ^ (rs >>> 15), 1 | rs);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const SEED = +params.get('seed') || 1337;
  seed(SEED);

  // ---------------------------------------------------------------- error capture
  const log = { consoleErrors: [], consoleWarnings: [], pageErrors: [] };
  addEventListener('error', (e) => log.pageErrors.push(String((e.error && e.error.stack) || e.message)));
  addEventListener('unhandledrejection', (e) => log.pageErrors.push('unhandledrejection: ' + String(e.reason)));
  const ce = console.error.bind(console), cw = console.warn.bind(console);
  console.error = (...a) => { log.consoleErrors.push(a.map((x) => (x && x.stack) || String(x)).join(' ')); ce(...a); };
  console.warn = (...a) => { log.consoleWarnings.push(a.map(String).join(' ')); cw(...a); };

  const G = () => window.G;
  const STEP = 1 / 120;
  const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
  const held = new Set();
  function key(code, down) {
    if (down) held.add(code); else held.delete(code);
    dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }));
  }
  const releaseAll = () => { for (const c of [...held]) key(c, false); };
  const tick = () => G().Main.tick();
  const step = (sec) => { for (let i = 0, n = Math.max(1, Math.round(sec / STEP)); i < n; i++) tick(); };
  function until(pred, max = 6) { for (let i = 0, n = Math.round(max / STEP); i < n; i++) { if (pred()) return true; tick(); } return !!pred(); }

  // back to a clean title screen with a fresh random stream
  function restore(s = SEED) {
    const g = G().Game;
    releaseAll(); seed(s); G().store.set = function () {};
    g.hi = 41250; g.beaten = false; g.bot = false; g.t = 0; G().Bot.skill = 1; g.toTitle();
  }
  // start a run at course i (0-based) with an empty kitchen: scenarios put their own critters down
  function begin(i, n = 1, o = {}) {
    const g = G().Game;
    g.newRun(n); g.king.level = Math.min(9, i); g.king.shownH = g.king.h; g.startCourse(i); g.hint = null;
    G().UI.banner = null; g.spawnT = 1e9; g.belly = o.belly === undefined ? 0.6 : o.belly; g.courseT = 5; g.score = o.score || 0; G().UI.shown = g.score; G().UI.shownBelly = g.belly;
    if (o.gifts) g.gifts = o.gifts;
    return g;
  }
  function put(type, x, dir = 1, o = {}) {
    const g = G().Game, e = new (G().Critter)(type, x, dir);
    if (e.state === 'enter') { e.state = 'walk'; e.t = 2; }
    e.y = e.state === 'walk' ? G().Drum.y(x) : e.y;
    if (type === 'wisp') { e.state = 'hop'; e.vy = -120; e.y -= 14; }
    Object.assign(e, o); g.critters.push(e);
    return e;
  }
  const air = (p, x, y, vy = 0) => Object.assign(p, { x, y, vy, vx: 0, grounded: false, perch: null, state: 'ok', airT: 0.1, coyote: 0, cut: true });

  const SCENARIOS = {
    '00_title': { note: 'Title: logo, tagline, 1/2 player choice; attract mode plays itself on the drum below.', run() { step(5.2); } },
    '01_first_minute': { note: 'Start of course 1: a small king, grubs walking in from the logs, the first tutorial line.', run() { G().Game.newRun(1); step(5.4); } },
    '02_dive': { note: 'P1 diving head-first; the ground lights up as far as the wave would toss a grub.', run() { const g = begin(1); put('grub', 160); put('grub', 178, -1); put('blob', 196, -1); air(g.players[0], 140, 112); g.players[0].startSlam(g); step(0.15); } },
    '03_thunk': { note: 'Just after impact: two crests roll outward through the stone, tossing critters toward the king.', run() { const g = begin(1); for (const [t, x] of [['grub', 128], ['grub', 146], ['blob', 166]]) put(t, x, 1); air(g.players[0], 104, 108); g.players[0].startSlam(g); until(() => g.players[0].state === 'stuck', 1); step(0.26); } },
    '04_mouthful': { note: 'One lash, many catches: the tongue zigzags through everything airborne.', run() { const g = begin(4, 1, { score: 21400 }); for (const [t, x] of [['grub', 108], ['grub', 121], ['blob', 134], ['grub', 146], ['blob', 158]]) put(t, x, 1); air(g.players[0], 88, 90); g.players[0].startSlam(g); until(() => g.king.tongue && g.king.tongue.caught.length >= 4, 2); } },
    '05_on_the_menu': { note: 'P1 has been airborne inside the king\'s reach too long: the lock-on ring is almost closed.', run() { const g = begin(3, 1, { score: 14800 }); put('quill', 90, 1); put('grub', 350, -1); g.king.dir = -1; air(g.players[0], 150, 150, -330); g.players[0].cut = false; key('KeyW', true); until(() => g.players[0].lock > 0.86, 2); } },
    '06_swallowed': { note: 'Too late. The king reels P1 in.', run() { const g = begin(3, 1, { score: 14800 }); put('grub', 350, -1); air(g.players[0], 140, 140, -340); g.players[0].cut = false; key('KeyW', true); until(() => g.king.tongue && g.king.tongue.caught.length, 2); step(0.05); } },
    '07_hangry': { note: 'Belly empty: the king goes HANGRY, the cave turns red and he winds up a leap at P1 (landing mark on the drum).', run() { const g = begin(5, 1, { belly: 0.002, score: 30900 }); put('grub', 120); put('blob', 310, -1); until(() => g.king.hangry, 2); g.players[0].x = 120; until(() => g.king.state === 'windup' && g.king.t > 0.4, 4); } },
    '08_tidal_wave': { note: 'Rampage landing: red crests race outward and critters fly; P1 hops the wave.', run() { const g = begin(5, 1, { belly: 0.002, score: 30900 }); for (const x of [100, 130, 300, 340]) put(x % 20 ? 'blob' : 'grub', x); until(() => g.king.hangry, 2); g.players[0].x = 70; until(() => g.king.state === 'leap', 4); until(() => g.king.state !== 'leap', 2); step(0.16); g.players[0].state === 'ok' && g.players[0].jump(g); step(0.12); } },
    '09_burp': { note: 'Belly full: an arena-clearing burp before the next course.', run() { const g = begin(4, 1, { belly: 0.97, score: 26000 }); for (const x of [80, 126, 300, 350]) put('grub', x); g.fullBelly(); until(() => g.phase === 'burp', 3); step(0.22); } },
    '10_gifts': { note: 'He burps up three bubbles between courses; jump into one to keep it.', run() { const g = begin(4, 1, { belly: 0.97, score: 26000, gifts: { skull: 1, spring: 1 } }); g.fullBelly(); until(() => g.phase === 'gift', 5); step(1.4); } },
    '11_coop_rush': { note: '2-player, course 8, bots playing: danglers, tunnelers, frost and crossing waves.', run() { const g = G().Game; g.newRun(2); g.king.level = 7; g.king.shownH = g.king.h; g.startCourse(7); g.hint = null; g.bot = true; g.score = 58200; G().UI.shown = g.score; g.hearts = 4; step(9.4); const [a, b] = g.players, seen = (p) => (p.state === 'ok' || p.state === 'slam') && p.lock < 0.3; until(() => G().Drum.pulses.length >= 2 && seen(a) && seen(b) && Math.abs(a.x - b.x) > 110 && g.critters.some((e) => e.state === 'air') && g.phase === 'eat' && !g.king.hangry, 60); } },
    '12_the_king_sleeps': { note: 'Win: fed to a standstill, flat on his back and snoring.', run() { const g = begin(8, 1, { belly: 0.98, score: 87650 }); Object.assign(g.stats, { eaten: 148, chain: 8, thunks: 231, swallowed: 2, time: 402 }); g.fullBelly(); until(() => g.state === 'won', 9); step(2.4); } },
    '13_still_hungry': { note: 'Game over.', run() { const g = begin(5, 1, { score: 33420 }); Object.assign(g.stats, { eaten: 63, chain: 5, thunks: 118, swallowed: 4, time: 214 }); g.hearts = 1; put('grub', 366, 1); air(g.players[0], 160, 140, -340); g.players[0].cut = false; key('KeyW', true); until(() => g.state === 'over', 8); step(2.2); } },
  };

  function snapshot() {
    const g = G().Game, k = g.king;
    return {
      state: g.state, phase: g.phase, course: g.course + 1, belly: r2(g.belly), hearts: g.hearts, score: g.score, gifts: g.gifts,
      players: g.players.map((p) => ({ x: r1(p.x), y: r1(p.y), state: p.state, grounded: p.grounded, lock: r2(p.lock) })),
      critters: g.critters.map((e) => ({ type: e.type, state: e.state, x: r1(e.x), y: r1(e.y) })),
      king: { x: r1(k.x), state: k.state, level: k.level, hangry: k.hangry, tongue: k.tongue ? k.tongue.caught.length : null, reach: r1(k.reach) },
      waves: G().Drum.pulses.map((p) => ({ x: r1(p.x), dir: p.dir, a: r1(p.a), kind: p.kind })), rocks: g.rocks.length, fx: G().FX.stats(),
    };
  }
  function perf(frames = 240) {
    const up = [], rd = [], ctx = G().Main.canvas.getContext('2d');
    for (let i = 0; i < 30; i++) { tick(); tick(); G().Main.render(); }
    ctx.getImageData(0, 0, 1, 1);
    for (let i = 0; i < frames; i++) {
      const a = performance.now(); tick(); tick(); const b = performance.now();
      G().Main.render(); ctx.getImageData(0, 0, 1, 1); rd.push(performance.now() - b); up.push(b - a);
    }
    const stat = (xs) => { const s = xs.slice().sort((x, y) => x - y), q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { avg: r2(xs.reduce((x, y) => x + y, 0) / xs.length), p95: r2(q(0.95)), max: r2(s[s.length - 1]) }; };
    const tot = up.map((u, i) => u + rd[i]);
    return { frames, updateMs: stat(up), renderMs: stat(rd), frameMs: stat(tot), framesOver16ms: tot.filter((x) => x > 16.7).length };
  }
  // bots play whole runs (rendering now and then): catches errors, softlocks and runaway counts
  function soak(runs = 4) {
    const out = [], before = log.consoleErrors.length + log.pageErrors.length;
    for (let r = 0; r < runs; r++) {
      restore(500 + r); const g = G().Game; g.newRun(1 + (r % 2)); g.bot = true; G().Bot.skill = r < 2 ? 1 : 0.35; g.hearts = 60;
      let i = 0, maxC = 0, maxP = 0;
      for (; i < 120 * 1200 && g.state === 'play'; i++) { tick(); if (i % 240 === 0) G().Main.render(); maxC = Math.max(maxC, g.critters.length); maxP = Math.max(maxP, G().FX.parts.length); }
      out.push({ players: g.nPlayers, skill: G().Bot.skill, end: g.state, course: g.course + 1, seconds: Math.round(g.stats.time), score: g.score, eaten: g.stats.eaten, bestMouthful: g.stats.chain, swallowed: g.stats.swallowed, rampages: g.stats.rampages, maxCritters: maxC, maxParticles: maxP });
    }
    restore();
    return { errorsDuringSoak: log.consoleErrors.length + log.pageErrors.length - before, runs: out };
  }

  window.QA = {
    log, seed, key, releaseAll, step, until, restore, begin, put, air, snapshot, perf, soak,
    assetReport: () => { const a = G().ASSETS || {}; return { total: a.total || 0, loaded: a.loaded || 0, failed: (a.failed || []).slice() }; },
    scenarios: () => Object.keys(SCENARIOS).map((k) => ({ name: k, note: SCENARIOS[k].note })),
    render() { G().Main.render(); },
    ready() {
      return new Promise((res) => {
        const chk = () => { const a = G() && G().ASSETS; if (a && a.loaded + a.failed.length >= a.total) (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => res(QA.assetReport())); else setTimeout(chk, 25); };
        chk();
      });
    },
    run(name) {
      const sc = SCENARIOS[name];
      if (!sc) throw new Error('unknown scenario ' + name);
      restore(); sc.run(); releaseAll(); G().Main.render();
      return Object.assign({ scenario: name, note: sc.note }, snapshot());
    },
  };
  const QA = window.QA;
})();
