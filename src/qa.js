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
  const r1 = (v) => Math.round(v * 10) / 10;
  const r2 = (v) => Math.round(v * 100) / 100;
  const held = new Set();

  function key(code, down) {
    if (down) held.add(code); else held.delete(code);
    dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }));
  }
  function releaseAll() { for (const c of [...held]) key(c, false); }

  // ---------------------------------------------------------------- god mode (players can't die)
  let godOn = false, realHurt = null;
  function god(on) {
    const g = G().Game;
    if (on && !godOn) { realHurt = g.hurt; g.hurt = function () {}; godOn = true; }
    if (!on && godOn) { g.hurt = realHurt; godOn = false; }
  }

  // ---------------------------------------------------------------- state helpers
  function allSeen() {
    const s = {};
    for (const k of Object.keys(G().ENEMIES)) s[k] = true;
    s.boss = true; s.wisp = true;
    return s;
  }
  // Hard reset to a clean title screen with a fresh RNG stream.
  function restoreState(s = SEED) {
    const g = G().Game;
    releaseAll(); god(false); seed(s);
    G().store.set = function () {}; // never write the player's real hi-score/settings from QA runs
    G().Level.build();
    if (G().FX.clear) G().FX.clear();
    if (G().UI.clear) G().UI.clear();
    Object.assign(g, {
      players: [], enemies: [], pickups: [], wisps: [], boss: null, spawnQ: [],
      paused: false, shake: 0, hitstop: 0, flashT: 0, toastT: 0, bannerT: 0, t: 0, loop: 0, wave: 0,
      lives: g.diff.lives, coins: 0, quake: 3, upgrades: { swift: 0, boots: 0, heavy: 0 }, seen: {}, cards: [],
      musicBoost: 0, menuIdx: 0, diffKey: 'normal', hiscore: 120000,
    });
    g.def = G().WAVES[0];
    g.toTitle();
    G().emit('qaReset', {});
  }
  // Start a run straight into wave `waveIdx` (0-based) with every intro card already seen.
  function begin(waveIdx, n = 1, o = {}) {
    const g = G().Game;
    g.diffKey = o.diff || 'normal';
    g.newRun(n);
    g.seen = o.seen || allSeen();
    if (o.loop) g.loop = o.loop;
    g.startWave(waveIdx);
    if (o.coins != null) g.coins = o.coins;
    return g;
  }
  function step(sec) { const n = Math.max(1, Math.round(sec / STEP)); for (let i = 0; i < n; i++) G().Game.update(STEP); }
  function stepUntil(pred, maxSec = 5) {
    const n = Math.round(maxSec / STEP);
    for (let i = 0; i < n; i++) { if (pred()) return true; G().Game.update(STEP); }
    return !!pred();
  }
  // Put an enemy on a ledge (or the floor) at centre x, walking.
  function put(type, x, platY, o = {}) {
    const g = G().Game;
    const e = new (G().Enemy)(type, { tier: o.tier || 0 });
    e.x = x - e.w / 2; e.y = platY - e.h; e.dir = o.dir || 1; e.state = 'walk'; e.t = 1; e.onGround = true;
    if (o.angry) e.angry = true;
    g.enemies.push(e);
    return e;
  }
  // scenario score seeding that keeps the game's live hi-score bookkeeping consistent
  function seedScore(p, n) {
    const g = G().Game;
    p.score = n;
    const team = g.teamScore;
    if (team > g.hiscore) g.hiscore = team;
    if (team > g.prevHi) g.newBest = true;
  }
  function placePlayer(p, x, y) { p.x = x - p.w / 2; p.y = y - p.h; p.vx = 0; p.vy = 0; p.onGround = true; p.invuln = 0; }
  const ledgeY = { top: 96, mid: 146, low: 196, floor: 246 };

  // ---------------------------------------------------------------- scenarios (shot list)
  const SCENARIOS = {
    '00_title': {
      note: 'Title screen: logo, main menu (1 PLAYER selected), critter parade along the floor and the P1 hero bouncing (attract mode).',
      run() { step(3.2); },
    },
    '01_threat_card': {
      note: 'First appearance of a new enemy type (STINGWING) — the intro card shown before wave 4.',
      run() { const seen = allSeen(); delete seen.sting; begin(3, 1, { seen }); step(1.0); },
    },
    '02_wave_intro': {
      note: 'Opening of wave 1: wave banner up while the first critter starts crawling out of the top-left burrow (spawn tell on the log); solo player on the floor.',
      run() { begin(0, 1); stepUntil(() => G().Game.enemies.length > 0, 4); step(0.3); },
    },
    '03_combat_chain': {
      note: '2-player co-op, late wave 10. P1 has just kicked a flipped critter into others (chain combo, impact frame of the latest link); at the same instant P2 head-bumps the low-left ledge right under a critter. Also in frame: a flipped quill on the right mid ledge about to wake up, and a Dangler perched under the top-right ledge, primed to dive.',
      run() {
        const setup = () => {
          const g = begin(9, 2); god(true);
          g.spawnQ = []; g.bannerT = 0; g.waveT = 20; g.coins = 23;
          const [p1, p2] = g.players;
          seedScore(p1, 41210); seedScore(p2, 39550);
          const a = put('grub', 150, ledgeY.floor, { dir: 1 });
          put('quill', 196, ledgeY.floor, { dir: -1, angry: true });
          const c = put('blob', 236, ledgeY.floor, { dir: -1 });
          const target = put('grub', 64, ledgeY.low, { dir: 1, tier: 1 });
          put('rime', 360, ledgeY.low, { dir: -1 });
          put('sting', 300, ledgeY.mid, { dir: -1 });
          put('mole', 210, ledgeY.mid, { dir: 1, tier: 2 });
          put('quill', 90, ledgeY.top, { dir: 1 });
          put('grub', 330, ledgeY.top, { dir: -1, tier: 3 });
          const bat = put('bat', 400, ledgeY.top + 8);
          bat.perch = { p: G().level.plats.find((p) => p.y === ledgeY.top && p.x > 200), x: 400 };
          bat.state = 'perch'; bat.cool = 99;
          const low = G().level.plats.find((p) => p.y === ledgeY.low && p.x > 200);
          for (let x = 330; x < 390; x += 8) low.freeze(x);
          const waker = put('quill', 448, ledgeY.mid, { dir: -1 });
          step(0.05);
          a.daze(); c.daze(); waker.daze(); step(0.45);
          waker.dazeT = 0.75; // about to wake: its warning should be on screen
          bat.cool = 0.3;     // primed: will dive as soon as a player passes below
          placePlayer(p1, 128, ledgeY.floor); p1.facing = 1;
          placePlayer(p2, 40, ledgeY.floor); p2.facing = 1;
          return { g, p1, p2, a, target };
        };
        // pass 1 (same seed, identical sim): record which ticks move the players until link 3 lands
        let S = setup();
        S.g.kick(S.p1, S.a);
        const active = [];
        while (S.p1.combo < 3 && active.length < 120) { active.push(S.g.hitstop <= 0); S.g.update(STEP); }
        const n = active.length;
        // pass 2: P2 jumps so its head-bump wave peaks on the tick the latest chain link lands
        restoreState(); S = setup();
        S.g.kick(S.p1, S.a);
        let pressAt = n, need = Math.round(0.17 / STEP);
        while (pressAt > 0 && need > 0) { pressAt--; if (active[pressAt]) need--; }
        for (let i = 0; i < n; i++) {
          if (i === pressAt) {
            S.p2.x = S.target.cx - S.p2.w / 2 + 6; key('ArrowUp', true);
            S.p2.vy = G().PLAYER.jumpV; S.p2.onGround = false; S.p2.cut = false; S.p2.coyote = 0;
          }
          S.g.update(STEP);
        }
        step(0.03); key('ArrowUp', false);
      },
    },
    '04_quake_impact': {
      note: 'Wave 6: P1 head-bumps the Quake Stone, flipping every grounded critter on every ledge at once (peak impact frame).',
      run() {
        const g = begin(5, 1); god(true);
        g.spawnQ = []; g.bannerT = 0; g.waveT = 20; g.coins = 11;
        seedScore(g.players[0], 61280);
        put('grub', 80, ledgeY.top, { dir: 1 }); put('rime', 360, ledgeY.top, { dir: -1 });
        put('quill', 30, ledgeY.mid, { dir: 1 }); put('sting', 250, ledgeY.mid, { dir: -1 });
        put('grub', 120, ledgeY.low, { dir: 1, tier: 1 }); put('quill', 380, ledgeY.low, { dir: -1, tier: 2 });
        put('grub', 60, ledgeY.floor, { dir: 1 });
        step(0.1);
        placePlayer(g.players[0], 240, ledgeY.floor);
        key('KeyW', true);
        stepUntil(() => g.quake < 3, 0.6);
        key('KeyW', false);
        stepUntil(() => g.hitstop <= 0, 0.3);
        step(0.09); // ledge bump waves at their peak
      },
    },
    '05_shop': {
      note: "Between-wave shop, reached through the real flow (bonus round ends -> clear -> shop), 19 glimmers to spend, cursor on SWIFT FEET.",
      run() {
        const g = begin(2, 1); seedScore(g.players[0], 22400); g.quake = 1;
        step(0.5); g.bonusT = 0;
        stepUntil(() => g.state === 'shop', 5);
        g.coins = 19; g.shopIdx = 3; step(0.6);
      },
    },
    '06_boss_windup': {
      note: 'Final wave, boss in PHASE II: GORGEMAW crouched in the wind-up before a leap. Its landing marker is already on the floor where it will come down, and the ceiling has cracked loose stalactites (warning marks on the ledges below them).',
      run() {
        const g = begin(11, 1); god(true);
        seedScore(g.players[0], 168400); g.coins = 8;
        stepUntil(() => g.boss && g.boss.state === 'walk', 8);
        g.boss.hp = g.boss.maxHp - 1; // phase II
        G().emit('bossPhase', { boss: g.boss, phase: g.boss.phase });
        step(3.0);
        if (g.boss.state !== 'walk') stepUntil(() => g.boss.state === 'walk' && g.boss.onGround && g.boss.plat === G().level.center, 6);
        put('grub', 90, ledgeY.low, { dir: 1 }); put('quill', 400, ledgeY.low, { dir: -1 });
        step(0.3);
        placePlayer(g.players[0], 300, ledgeY.floor);
        g.boss.act(g, 'leap');
        stepUntil(() => g.boss.state === 'windup', 0.5);
        stepUntil(() => g.boss.state !== 'windup' || g.boss.t > (g.boss.windupDur || 0.45) * 0.75, 1);
      },
    },
    '07_boss_leap': {
      note: 'Final wave, boss in PHASE II (one hit already taken): GORGEMAW mid-leap from its centre ledge down onto the floor (after its wind-up; the landing stomp stuns grounded players), minions roaming.',
      run() {
        const g = begin(11, 1); god(true);
        seedScore(g.players[0], 172900); g.coins = 8;
        stepUntil(() => g.boss && g.boss.state === 'walk', 8);
        g.boss.hp = g.boss.maxHp - 1; // phase II
        G().emit('bossPhase', { boss: g.boss, phase: g.boss.phase });
        step(3.0); // let the phase-change banner play out
        if (g.boss.state !== 'walk') stepUntil(() => g.boss.state === 'walk' && g.boss.onGround && g.boss.plat === G().level.center, 6);
        put('grub', 90, ledgeY.low, { dir: 1 }); put('quill', 400, ledgeY.low, { dir: -1 });
        put('grub', 60, ledgeY.top, { dir: 1, tier: 1 });
        step(0.3);
        placePlayer(g.players[0], 300, ledgeY.floor);
        g.boss.act(g, 'leap');
        stepUntil(() => g.boss.state === 'leap', 1.5);
        stepUntil(() => g.boss.state !== 'leap' || g.boss.t > g.boss.leap.dur * 0.7, 2);
      },
    },
    '08_boss_flipped': {
      note: 'GORGEMAW cracked and flipped belly-up on the floor (its vulnerable window, crack meter full); P1 is running in toward its belly a moment before the hit.',
      run() {
        const g = begin(11, 1); god(true);
        seedScore(g.players[0], 181400); g.coins = 6;
        stepUntil(() => g.boss && g.boss.state === 'walk', 8);
        placePlayer(g.players[0], 420, ledgeY.floor);
        const b = g.boss;
        b.leap = { x0: b.x, y0: b.y, x1: 150, y1: G().FLOOR_Y - b.h, arc: 60, dur: 0.85, plat: G().level.floor, stomp: false };
        b.onGround = false; b.setState('leap');
        stepUntil(() => b.state === 'walk', 2.5);
        put('grub', 400, ledgeY.low, { dir: -1 });
        b.crackHit(G().Game.diff.crack, g);
        stepUntil(() => b.onGround && b.state === 'dazed', 1.5); step(0.35);
        const p = g.players[0]; placePlayer(p, 226, ledgeY.floor); p.facing = -1;
        key('ArrowLeft', true);
        stepUntil(() => p.x - (b.x + b.w) < 7, 0.6);
        key('ArrowLeft', false);
      },
    },
    '09_boss_death': {
      note: 'Killing blow landed: GORGEMAW in its death throes (dying state, ~0.6 s after the final hit).',
      run() {
        const g = begin(11, 1); god(true);
        seedScore(g.players[0], 201900);
        stepUntil(() => g.boss && g.boss.state === 'walk', 8);
        placePlayer(g.players[0], 400, ledgeY.floor);
        const b = g.boss; b.hp = 1;
        b.crackHit(99, g);
        stepUntil(() => b.onGround && b.state === 'dazed', 1.5); step(0.2);
        const p = g.players[0]; placePlayer(p, b.cx, b.y + b.h); p.x = b.x + 10; p.y = b.y + b.h - p.h;
        stepUntil(() => b.state === 'dying', 0.5);
        step(0.6);
      },
    },
    '10_victory': {
      note: 'Realm cleared screen after the boss dies. Score and run stats are seeded by the scenario to represent a full 12-wave run (the scenario itself starts at wave 12).',
      run() {
        const g = begin(11, 1); god(true);
        seedScore(g.players[0], 226900);
        if (g.stats) Object.assign(g.stats, { kicks: 118, bestCombo: 8, kills: 141, glimmers: 63, gems: 9, bonks: 212, wavesCleared: 11, quakes: 5, time: 912 });
        stepUntil(() => g.boss && g.boss.state === 'walk', 8);
        const b = g.boss; b.hp = 1; b.crackHit(99, g);
        stepUntil(() => b.onGround && b.state === 'dazed', 1.5);
        const p = g.players[0]; p.x = b.x + 10; p.y = b.y + b.h - p.h;
        stepUntil(() => g.state === 'victory', 8);
        step(2.6);
      },
    },
    '11_game_over': {
      note: 'Game over screen after the last life is lost on wave 7. Score and run stats are seeded by the scenario to represent the waves played before it.',
      run() {
        const g = begin(6, 1); g.lives = 0; seedScore(g.players[0], 88150);
        if (g.stats) Object.assign(g.stats, { kicks: 52, bestCombo: 4, kills: 61, glimmers: 27, gems: 3, bonks: 96, wavesCleared: 6, quakes: 2, time: 431 });
        step(1.0);
        g.hurt(g.players[0]);
        stepUntil(() => g.state === 'gameover', 5);
        step(1.8);
      },
    },
  };

  // ---------------------------------------------------------------- telemetry
  function snapshot() {
    const g = G().Game, FX = G().FX, UI = G().UI;
    const counts = {};
    for (const e of g.enemies) counts[e.state] = (counts[e.state] || 0) + 1;
    const fxArrays = {};
    for (const [k, v] of Object.entries(FX)) if (Array.isArray(v)) fxArrays[k] = v.length;
    const pick = {};
    for (const k of g.pickups) pick[k.kind] = (pick[k.kind] || 0) + 1;
    return {
      state: g.state, paused: !!g.paused, wave: g.wave + 1, waveTitle: g.def ? g.def.title : null, loop: g.loop,
      t: r1(g.t), difficulty: g.diffKey, nPlayers: g.nPlayers, lives: g.lives, coins: g.coins, quakeCharges: g.quake,
      spawnQueue: g.spawnQ ? g.spawnQ.length : 0, bannerVisible: g.state === 'play' && g.bannerT > 0,
      toast: g.toastT > 0 ? g.toast : null,
      players: g.players.map((p) => ({ idx: p.idx, x: r1(p.x), y: r1(p.y), alive: p.alive, dead: p.dead, out: p.out, onGround: p.onGround, score: p.score, combo: p.combo, shield: !!p.shield, stunned: p.stunT > 0 })),
      enemies: g.enemies.map((e) => Object.assign({ type: e.type, state: e.state, tier: e.tier, angry: !!e.angry, frenzy: !!e.frenzy, x: r1(e.x), y: r1(e.y) },
        e.state === 'dazed' ? { wakesIn: r2(e.dazeT) } : {}, e.aim ? { aim: { x: r1(e.aim.x), y: r1(e.aim.y) } } : {})),
      drops: (g.drops || []).map((d) => ({ state: d.state, x: r1(d.x + d.w / 2), y: r1(d.y), groundY: d.groundY })),
      enemyStates: counts,
      boss: g.boss ? { state: g.boss.state, hp: g.boss.hp, maxHp: g.boss.maxHp, crack: g.boss.crack, crackNeeded: g.boss.crackNeed || g.diff.crack, phase: g.boss.phase, x: r1(g.boss.x), y: r1(g.boss.y), onGround: g.boss.onGround, invulnerable: g.boss.invuln > 0, vyLeap: r1(g.boss.vyLeap || 0), leapTarget: g.boss.leap ? { x: r1(g.boss.leap.x1), y: r1(g.boss.leap.y1 + g.boss.h) } : null } : null,
      pickups: pick, wisps: g.wisps.length,
      fx: Object.assign({ floaters: UI.floaters ? UI.floaters.length : 0, shake: r2(g.shake), hitstop: r2(g.hitstop), flash: r2(g.flashT) }, fxArrays, FX.stats ? FX.stats() : {}),
      shop: g.state === 'shop' ? g.shopItems().map((i) => ({ name: i.name, cost: i.cost, available: i.ok })) : undefined,
      hiscore: g.hiscore, newBest: !!g.newBest, prevHi: g.prevHi, stats: g.stats || null,
      reachedWave: g.reachedWave, reachedTitle: g.reachedTitle, bossSlain: !!g.bossSlain,
    };
  }

  function assetReport() {
    const a = G().ASSETS || {};
    return { total: a.total || 0, loaded: a.loaded || 0, failed: (a.failed || []).slice() };
  }

  // per-frame cost of the real game loop (2 fixed updates + 1 render ≈ one 60 Hz frame)
  function perf(frames = 240) {
    const up = [], rd = [];
    for (let i = 0; i < 30; i++) { G().Game.update(STEP); G().Game.update(STEP); G().Main.render(); }
    G().Main.canvas.getContext('2d').getImageData(0, 0, 1, 1); // flush warm-up raster work before timing
    for (let i = 0; i < frames; i++) {
      const a = performance.now();
      G().Game.update(STEP); G().Game.update(STEP);
      const b = performance.now();
      G().Main.render();
      G().Main.canvas.getContext('2d').getImageData(0, 0, 1, 1); // flush: include rasterization
      rd.push(performance.now() - b); up.push(b - a);
    }
    const stat = (xs) => { const s = xs.slice().sort((x, y) => x - y); const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { avg: r2(xs.reduce((x, y) => x + y, 0) / xs.length), p50: r2(q(0.5)), p95: r2(q(0.95)), max: r2(s[s.length - 1]) }; };
    const tot = up.map((u, i) => u + rd[i]);
    return { frames, updateMs: stat(up), renderMs: stat(rd), frameMs: stat(tot), framesOver16ms: tot.filter((x) => x > 16.7).length };
  }

  // Long randomized co-op session on every wave: catches runtime errors and runaway growth.
  function soak(secPerWave = 40) {
    const out = [];
    const before = log.consoleErrors.length + log.pageErrors.length;
    let kicks = 0, bonks = 0, quakes = 0, flips = 0;
    const offs = [G().on('kick', () => kicks++), G().on('bonk', () => bonks++), G().on('quake', () => quakes++), G().on('bossFlip', () => flips++)];
    for (let w = 0; w < G().WAVES.length; w++) {
      restoreState(1000 + w);
      const g = begin(w, 2); god(true);
      let maxEnemies = 0, maxParticles = 0, maxPickups = 0;
      const keys = [['KeyA', 'KeyD', 'KeyW'], ['ArrowLeft', 'ArrowRight', 'ArrowUp']];
      const n = Math.round(secPerWave / STEP);
      for (let i = 0; i < n; i++) {
        if (i % 30 === 0) {
          for (const [l, r, j] of keys) {
            const d = Math.random();
            key(l, d < 0.4); key(r, d > 0.6); key(j, Math.random() < 0.35);
          }
        }
        if (g.state === 'card') key('Space', i % 2 === 0);
        if (g.state === 'shop') { g.startWave(g.wave + 1); }
        g.update(STEP);
        maxEnemies = Math.max(maxEnemies, g.enemies.length);
        maxParticles = Math.max(maxParticles, G().FX.particles.length);
        maxPickups = Math.max(maxPickups, g.pickups.length);
      }
      releaseAll();
      out.push({ wave: w + 1, endState: g.state, waveNow: g.wave + 1, enemiesLeft: g.enemies.length, boss: g.boss ? { hp: g.boss.hp, state: g.boss.state } : null, maxEnemies, maxParticles, maxPickups });
    }
    offs.forEach((f) => f());
    god(false);
    const errs = log.consoleErrors.length + log.pageErrors.length - before;
    restoreState();
    return { secondsPerWave: secPerWave, totalSimSeconds: secPerWave * G().WAVES.length, errorsDuringSoak: errs, events: { kicks, bonks, quakes, bossFlips: flips }, waves: out };
  }

  window.QA = {
    log, seed, key, releaseAll, god, step, stepUntil, restoreState, begin, put, snapshot, perf, soak, assetReport,
    scenarios: () => Object.keys(SCENARIOS).map((k) => ({ name: k, note: SCENARIOS[k].note })),
    render() { G().Main.render(); },
    ready() {
      return new Promise((res) => {
        const chk = () => {
          const a = G() && G().ASSETS;
          if (a && a.loaded + a.failed.length >= a.total) {
            (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => res(assetReport()));
          } else setTimeout(chk, 25);
        };
        chk();
      });
    },
    // Reset, run a named scenario, render the exact frame and return its telemetry.
    run(name) {
      const sc = SCENARIOS[name];
      if (!sc) throw new Error('unknown scenario ' + name);
      restoreState();
      sc.run();
      releaseAll();
      G().Main.render();
      return Object.assign({ scenario: name, note: sc.note }, snapshot());
    },
  };
})();
