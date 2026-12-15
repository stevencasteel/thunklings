// Game state machine, wave flow, combat rules, shop/menu logic.
// Drawing lives in render.js (world) and ui.js (HUD/menus); effects in fx.js.
// Every notable moment is announced with G.emit(name, data) so presentation layers can react.
(function () {
  const G = window.G;
  const W = G.W;
  const A = G.Art;
  const sfx = () => G.Audio.sfx;
  const emit = (n, d) => G.emit(n, d);
  // per-run stats for the end screens (kept across loops, reset by newRun)
  const freshStats = () => ({ kicks: 0, bestCombo: 0, kills: 0, glimmers: 0, gems: 0, bonks: 0, wavesCleared: 0, quakes: 0, time: 0 });

  G.Game = {
    state: 'title', t: 0, menuIdx: 0, diffKey: G.DIFF[G.store.get('thunk_diff')] ? G.store.get('thunk_diff') : 'normal',
    nPlayers: 1, players: [], enemies: [], pickups: [], wisps: [], boss: null,
    // boss-arena stalactites: { x, y, w, h, vy, state: 'warn'|'fall', t (time in state), age,
    // warnDur, groundY (top of the surface it will hit) }; removed when they shatter
    drops: [], dropT: 0,
    lives: 4, coins: 0, quake: 3, upgrades: { swift: 0, boots: 0, heavy: 0 }, seen: {}, wave: 0, loop: 0,
    waveT: 0, spawnQ: [], spawnT: 0, spawnSide: 0, hitstop: 0, shake: 0, flashT: 0, bannerT: 0,
    cards: [], toastT: 0, toast: '', paused: false, musicBoost: 0,
    hiscore: +G.store.get('thunk_hi', 0) || 0, prevHi: 0, newBest: false,
    stats: freshStats(), reachedWave: 0, reachedTitle: '',
    get diff() { return G.DIFF[this.diffKey]; },
    get teamScore() { return this.players.reduce((s, p) => s + p.score, 0); },

    init() {
      G.Level.build();
      this.bg = A.buildBackground();
      G.FX.init();
      G.Audio.music('title');
    },

    // ------------------------------------------------------------ run / wave flow
    newRun(n) {
      G.FX.clear(); G.UI.clear();
      this.nPlayers = n;
      this.players = Array.from({ length: n }, (_, i) => new G.Player(i));
      if (n === 1) this.players[0].reset(204, G.FLOOR_Y - G.PLAYER.h);
      this.lives = this.diff.lives;
      this.coins = 0; this.quake = 3; this.upgrades = { swift: 0, boots: 0, heavy: 0 };
      this.seen = {}; this.loop = 0; this.shieldNext = false; this.bought = {};
      this.stats = freshStats();
      this.prevHi = this.hiscore; this.newBest = false;
      this.reachedWave = 0; this.reachedTitle = '';
      this.hitstop = 0; this.shake = 0; this.flashT = 0; this.paused = false;
      this.drops = [];
      G.level.quake.hidden = false;
      this.startWave(0);
    },
    startWave(i) {
      this.wave = i;
      const def = G.WAVES[i];
      this.def = def;
      this.enemies = []; this.wisps = []; this.pickups = []; this.boss = null;
      this.drops = []; this.dropT = G.DROPS.every[0];
      this.spawnQ = def.spawn ? def.spawn.slice() : [];
      this.spawnT = G.SPAWN.first; this.spawnSide = 0; this.waveT = 0; this.wispT = 0;
      this.bossSlain = false; this.hitstop = 0;
      this.flawless = true; this.bannerT = 2.6; this.musicBoost = this.loop * 6;
      G.Level.clearIce();
      G.level.quake.hidden = this.quake <= 0;
      this.players.forEach((p, idx) => {
        // shared lives: a partner who ran out rejoins as soon as the team has a life to spare
        if (p.out && this.lives > 0) { p.out = false; this.lives--; }
        if (p.out) return;
        const x = this.nPlayers === 1 ? 204 : idx === 0 ? 170 : 298;
        p.reset(x, G.FLOOR_Y - p.h);
        if (this.shieldNext) p.shield = true;
      });
      this.shieldNext = false;
      if (def.bonus) {
        this.bonusT = 20; this.bonusGot = 0;
        const spots = [[30, 96], [100, 96], [170, 96], [310, 96], [380, 96], [450, 96], [30, 146], [240, 146], [450, 146], [90, 196], [390, 196], [240, 190], [20, 246], [460, 246]];
        for (const [x, y] of spots) this.pickups.push(new G.Pickup('coin', x, y - 9, 0, 0, true));
        this.bonusTotal = spots.length;
      }
      if (def.boss) this.bossDelay = 2.4;
      const fresh = [...new Set(this.spawnQ)].filter((t) => !this.seen[t] && G.ENEMIES[t].tip);
      if (def.boss && !this.seen.boss) fresh.push('boss');
      this.cards = fresh;
      this.state = this.cards.length ? 'card' : 'play';
      this.cardT = 0;
      G.Audio.music(def.boss ? 'boss' : def.bonus ? 'bonus' : 'play');
      sfx().waveStart();
      emit('waveStart', { wave: i, def, loop: this.loop });
    },
    endWave() {
      this.state = 'clear'; this.clearT = 2.6;
      this.stats.wavesCleared++;
      for (const w of this.wisps) { w.dead = true; this.burst(w.cx, w.y, 6, ['#ffb347']); }
      // bonus round over: any glimmers still floating fade away (none left behind the shop)
      if (this.def.bonus) for (const k of this.pickups) if (k.float && !k.dead) { k.dead = true; this.burst(k.cx, k.y + 4, 3, ['#ffd34a', '#fff6c0']); }
      for (const e of this.enemies) if (e.state !== 'kicked') { e.state = 'kicked'; e.vx = (Math.random() - 0.5) * 200; e.vy = -260; }
      if (this.flawless && !this.def.bonus) {
        this.players.filter((p) => p.alive).forEach((p) => this.award(p, 1000, p.cx, p.y - 10, 'FLAWLESS'));
      }
      if (this.def.boss) sfx().fanfare(0.55); else sfx().clear();
      emit('waveClear', { wave: this.wave, def: this.def, flawless: this.flawless });
    },
    nextAfterClear() {
      if (this.def.boss) { this.state = 'victory'; this.victoryT = 0; this.musicBoost = 0; this.saveHi(); G.Audio.music(null); emit('victory', { loop: this.loop }); return; }
      if (G.SHOP_AFTER.includes(this.wave)) { this.openShop(); return; }
      this.startWave(this.wave + 1);
    },

    // ------------------------------------------------------------ spawning
    spawnNext() {
      const type = this.spawnQ.shift();
      const e = new G.Enemy(type, { tier: Math.min(3, this.loop) });
      if (type === 'bat') {
        e.perch = this.pickPerch();
        e.x = e.perch.x - e.w / 2; e.y = -16; e.state = 'flyin';
      } else {
        const right = this.spawnSide++ % 2 === 1;
        e.dir = right ? -1 : 1;
        e.x = right ? W - e.w - 2 : 2;
        e.y = G.TOP_TIER_Y - e.h;
        this.dust(right ? W - 18 : 18, G.TOP_TIER_Y, 7, '#8a6a4f');
        sfx().burrow();
      }
      this.enemies.push(e);
      this.spawnT = G.SPAWN.gap / (1 + this.loop * 0.2);
      emit('spawn', { enemy: e });
    },
    pickPerch() {
      const opts = G.level.plats.filter((p) => !p.isFloor && !p.isQuake && p.w > 40);
      const p = opts[(Math.random() * opts.length) | 0];
      let x = p.x + 14 + Math.random() * (p.w - 28);
      // the strip above the Quake Stone can't be bonked once the stone is spent: never perch there
      if (p === G.level.center && x > 222 && x < 258) x = x < 240 ? 222 : 258;
      return { p, x };
    },
    recycle(e) {
      // into the floor burrow, out the top burrow on the same side, angrier
      const left = e.dir < 0;
      e.tier = Math.min(3, e.tier + 1);
      e.dir = left ? 1 : -1;
      e.x = left ? 2 : W - e.w - 2;
      e.y = G.TOP_TIER_Y - e.h; e.vy = 0;
      e.setState('emerge');
      emit('recycle', { enemy: e });
    },
    split(e) {
      e.dead = true;
      sfx().splat();
      this.burst(e.cx, e.y + 6, 10, ['#5fd49a', '#a5d85a']);
      for (const d of [-1, 1]) {
        const m = new G.Enemy('mini', { tier: e.tier });
        m.x = e.cx - 5; m.y = e.y + e.h - m.h; m.dir = d; m.vy = -200; m.vx = d * 60; m.state = 'walk';
        this.enemies.push(m);
      }
      this.pop(e.cx, e.y - 6, 'SPLIT!', '#a5d85a');
      emit('split', { enemy: e });
    },
    bossSpit(b) {
      const type = b.phase >= 3 ? (Math.random() < 0.5 ? 'quill' : 'mini') : b.phase >= 2 ? 'mini' : 'grub';
      const e = new G.Enemy(type);
      e.dir = b.dir; e.x = b.cx + b.dir * 26 - e.w / 2; e.y = b.y + 8; e.vy = -160; e.state = 'walk';
      this.enemies.push(e);
      sfx().splat();
      emit('bossSpit', { boss: b, enemy: e });
    },

    // ------------------------------------------------------------ combat rules
    headHit(player, plat, x) {
      // the bonker squashes hard against the ledge and holds it for a beat so the bump reads
      player.sx = 1.3; player.sy = 0.72; player.sqHold = 0.12;
      if (plat.isQuake) { if (this.quake > 0) plat.bump(x, 1.5); this.useQuake(player); return; }
      if (!plat.bumpable) return;
      plat.bump(x);
      sfx().bump();
      this.shake = Math.max(this.shake, 0.06);
      G.FX.debris(x, plat.y + plat.h, 4);
      emit('bump', { player, plat, x });
      const mega = player.megaT > 0;
      const r = mega ? 999 : G.BUMP_RADIUS * (1 + 0.6 * this.upgrades.heavy);
      let hit = false;
      for (const e of this.enemies) {
        if (e.canBonk(plat, x, r) && e.bonk(this, player)) {
          hit = true; this.stats.bonks++;
          this.burst(e.cx, e.y, 5, ['#ffd166', '#fff']);
          this.addScore(player, 10);
          emit('bonk', { player, enemy: e, x });
        }
      }
      if (hit) sfx().bonk();
      for (const k of this.pickups) {
        const onIt = (k.onGround && k.plat === plat) || (k.float && Math.abs(k.y + k.h - plat.y) < 14 && G.overlapX(k, plat));
        if (onIt && Math.abs(G.dxWrap(k.cx, x)) < r + 8) this.collect(player, k);
      }
      for (const q of this.players) {
        if (q !== player && q.alive && q.onGround && q.plat === plat && Math.abs(G.dxWrap(q.cx, x)) < r + 8) { q.vy = -230; q.onGround = false; }
      }
      for (const w of this.wisps) {
        if (Math.abs(G.dxWrap(w.cx, x)) < r + 6 && w.y + w.h >= plat.y - 8 && w.y + w.h <= plat.y + 3) this.snuff(w, player);
      }
      const b = this.boss;
      if (b && b.onGround && b.plat === plat && Math.abs(G.dxWrap(b.cx, x)) < r + b.w / 2) b.crackHit(1, this);
    },
    useQuake(player) {
      if (this.quake <= 0) return;
      this.quake--; this.stats.quakes++;
      const F = G.FEEL;
      this.shake = Math.max(this.shake, F.quakeShake); this.flashT = Math.max(this.flashT, F.quakeFlash); this.hitstop = Math.max(this.hitstop, F.quakeStop);
      sfx().quake();
      emit('quake', { player, charges: this.quake });
      for (const e of this.enemies) e.quakeHit(this, player);
      for (const w of this.wisps) this.snuff(w, player);
      if (this.boss && this.boss.onGround) this.boss.crackHit(this.diff.crack, this); // instant full crack
      for (const p of G.level.plats) if (!p.isFloor && !p.isQuake) for (let x = p.x + 8; x < p.x + p.w; x += 40) p.bump(x, 1.4);
      if (this.quake <= 0) { G.level.quake.hidden = true; this.burst(240, 207, 20, ['#625b86', '#ffb347']); }
    },
    // chained: knocked out by another kicked critter rather than by the player's boot
    kick(player, e, chained = false) {
      e.setState('kicked');
      e.kicker = player;
      const d = Math.sign(G.dxWrap(e.cx, player.cx)) || player.facing;
      e.vx = d * 200; e.vy = -170;
      player.combo = player.comboT > 0 ? player.combo + 1 : 1;
      player.comboT = 1.8;
      const mult = Math.min(8, Math.pow(2, player.combo - 1));
      const st = this.stats;
      if (!chained) st.kicks++;
      st.kills++; st.bestCombo = Math.max(st.bestCombo, mult);
      // bigger links freeze and shake harder
      const F = G.FEEL, link = Math.min(player.combo, 8) - 1;
      this.hitstop = Math.max(this.hitstop, Math.min(F.kickStopMax, F.kickStop + F.kickStopStep * link));
      this.shake = Math.max(this.shake, Math.min(F.kickShakeMax, F.kickShake + F.kickShakeStep * link));
      this.award(player, e.def.score * mult, e.cx, e.y - 4, mult > 1 ? `x${mult}` : null);
      sfx().kick(player.combo);
      emit('kick', { player, enemy: e, dir: d, combo: player.combo, mult, chained: !!chained });
      this.burst(e.cx, e.y + e.h / 2, 8, ['#fff', '#ffd166']);
      this.pickups.push(new G.Pickup('coin', e.cx, e.y, -d * 40, -220));
      if (player.combo >= 3 || Math.random() < 0.08) {
        const kind = G.GEMS[(Math.random() * G.GEMS.length) | 0];
        this.pickups.push(new G.Pickup(kind, e.cx, e.y, d * 30, -260));
      }
    },
    shatter(e, player) {
      e.dead = true; this.stats.kills++;
      sfx().shatter();
      emit('shatter', { player, enemy: e });
      this.burst(e.cx, e.y + 4, 14, ['#bff0ff', '#fff', '#8fe3ff']);
      this.award(player, e.def.score, e.cx, e.y - 4);
      this.pickups.push(new G.Pickup('coin', e.cx, e.y, 0, -200));
    },
    snuff(w, player) {
      if (w.dead) return;
      w.dead = true; sfx().snuff();
      G.FX.puff(w.cx, w.y + w.h);
      emit('snuff', { player, wisp: w });
      this.burst(w.cx, w.y + 5, 10, ['#ffb347', '#ff6b5a', '#666']);
      if (player) this.award(player, G.WISP.score, w.cx, w.y - 4);
    },
    collect(player, k) {
      if (k.dead) return;
      k.dead = true;
      emit('collect', { player, pickup: k });
      if (k.kind === 'coin') {
        this.coins++; this.stats.glimmers++; this.addScore(player, 100); sfx().coin();
        this.burst(k.cx, k.y + 4, 4, ['#ffd34a', '#fff6c0']);
        if (this.def.bonus) { this.bonusGot++; this.pop(k.cx, k.y - 4, '+1', '#ffd34a'); }
        return;
      }
      sfx().gem(); this.stats.gems++;
      const labels = { shield: 'SHIELD!', swift: 'SWIFT!', mega: 'MEGA BONK!', quake: 'QUAKE +1' };
      this.pop(k.cx, k.y - 6, labels[k.kind], A.gemColor[k.kind]);
      if (k.kind === 'shield') player.shield = true;
      if (k.kind === 'swift') player.swiftT = 10;
      if (k.kind === 'mega') player.megaT = 10;
      if (k.kind === 'quake') { this.quake = Math.min(3, this.quake + 1); G.level.quake.hidden = false; }
    },
    hurt(p) {
      if (p.invuln > 0 || p.dead) return;
      if (p.shield) { p.shield = false; p.invuln = 1.2; sfx().shield(); this.burst(p.cx, p.y + 9, 12, ['#8fd8ff', '#fff']); emit('shieldPop', { player: p }); return; }
      p.dead = true; p.deathT = 0; p.vy = -300;
      this.flawless = false;
      sfx().hurt();
      this.shake = Math.max(this.shake, 0.3); this.hitstop = Math.max(this.hitstop, 0.15);
      emit('hurt', { player: p });
    },
    respawn(p) {
      if (this.lives > 0) {
        this.lives--;
        p.reset(W / 2 - p.w / 2, 18);
        p.invuln = G.PLAYER.respawnInvuln;
        this.burst(p.cx, p.y + 8, 14, ['#fff', A.playerPalette[p.idx].light]);
        emit('respawn', { player: p });
      } else {
        p.out = true; p.dead = false;
        if (this.players.every((q) => q.out)) this.gameOver();
      }
    },
    stomp(b) {
      for (const p of this.players) if (p.alive && p.onGround) { p.stunT = 0.7; p.vy = -90; }
      for (const e of this.enemies) if (e.state === 'walk' && e.onGround) e.vy = -120;
      emit('bossStomp', { boss: b });
    },
    gameOver() {
      this.state = 'gameover'; this.goT = 0; this.drops = [];
      this.reachedWave = this.wave + 1; this.reachedTitle = this.def ? this.def.title : '';
      this.saveHi();
      G.Audio.music(null); sfx().gameOver();
      emit('gameOver', {});
    },
    saveHi() {
      if (this.teamScore > this.hiscore) this.hiscore = this.teamScore;
      if (this.newBest) G.store.set('thunk_hi', this.hiscore);
    },
    // called by the boss on the killing blow (the KNOCKOUT freeze-frame)
    onKnockout() {
      G.Audio.music(null); // the stinger lands in silence
      this.musicBoost = 0;
      this.saveHi();
      // the ceiling calms: anything still hanging or falling crumbles where it is (silently)
      for (const d of this.drops) emit('dropShatter', { drop: d, x: d.x + d.w / 2, y: d.y + d.h, cleared: true });
      this.drops = [];
      // the arena is safe for the death throes: minions are bowled away, wisps snuffed
      for (const w of this.wisps) if (!w.dead) { w.dead = true; this.burst(w.cx, w.y, 6, ['#ffb347']); }
      for (const e of this.enemies) if (e.state !== 'kicked') { e.setState('kicked'); e.vx = (Math.random() - 0.5) * 240; e.vy = -280; }
    },
    retry() { sfx().select(); this.newRun(this.nPlayers); },
    // every score change goes through here so no 50k extra-life threshold is ever skipped
    addScore(p, pts) {
      const before = Math.floor(p.score / 50000);
      p.score += pts;
      // the HUD's HI follows a record-breaking run live; newBest flags it for the end screens
      const team = this.teamScore;
      if (team > this.hiscore) this.hiscore = team;
      if (!this.newBest && team > this.prevHi) this.newBest = true;
      if (Math.floor(p.score / 50000) > before) { this.lives++; sfx().oneUp(); this.pop(p.cx, p.y - 20, '1UP!', '#7dffb0'); emit('oneUp', { player: p }); }
    },
    award(p, pts, x, y, tag) {
      this.addScore(p, pts);
      this.pop(x, y, tag ? `${pts} ${tag}` : `${pts}`, tag ? '#ffd166' : '#fff');
      emit('score', { player: p, pts, x, y, tag });
    },
    // presentation helpers kept here so logic code can stay terse
    pop(x, y, str, col) { G.UI.pop(x, y, str, col); },
    burst(x, y, n, cols) { G.FX.burst(x, y, n, cols); },
    dust(x, y, n, col) { G.FX.dust(x, y, n, col); },

    // ------------------------------------------------------------ boss-arena stalactites
    // Phase II+: every leap wind-up cracks 2 (3 in phase III) loose, a phase change sheds 3-4,
    // and from phase III one more falls every 6-8 s. Each hangs at the ceiling as a warning
    // for warnDur, then falls and shatters on the first ledge top it reaches (or the floor),
    // hurting any player it lands on. Enemies and the boss are never harmed by them.
    leapDrops(b) {
      const D = G.DROPS;
      this.spawnDrops(D.perLeap[Math.min(D.perLeap.length - 1, b.phase - 1)], true);
    },
    onBossPhase(d) {
      const b = d.boss || this.boss;
      if (!b || b !== this.boss || this.state !== 'play') return;
      const D = G.DROPS, ph = d.phase || b.phase;
      this.shake = Math.max(this.shake, 0.5);
      if (ph >= 2) this.spawnDrops(D.onPhase[Math.min(D.onPhase.length - 1, ph - 2)], false);
      this.dropT = D.every[0];
    },
    dropWarnDur(i, n) {
      const D = G.DROPS;
      let base = Math.max(D.warnMin, D.warn - D.warnLoop * this.loop);
      if (this.diffKey === 'easy') base *= D.warnEasy;
      // a volley cracks loose in a ripple: the last one (the aimed one) gets the longest warning
      return Math.max(D.warnMin, base * (n > 1 ? 0.8 + 0.2 * i / (n - 1) : 1));
    },
    // a fair, uncluttered column: on screen, spaced out, clear of the boss and its landing spot,
    // and never right on top of a player who just respawned (or is about to, at the top centre)
    dropOk(x, xs, avoid) {
      const D = G.DROPS;
      if (x < D.edge || x > W - D.edge) return false;
      for (const d of this.drops) if (Math.abs(d.x + d.w / 2 - x) < D.gap) return false;
      for (const o of xs) if (Math.abs(o - x) < D.gap) return false;
      for (let i = 0; i < avoid.length; i += 2) if (x > avoid[i] && x < avoid[i + 1]) return false;
      for (const p of this.players) {
        if (p.alive && p.invuln > 0 && Math.abs(G.dxWrap(p.cx, x)) < 24) return false;
        if (p.dead && !p.out && Math.abs(x - W / 2) < 24) return false;
      }
      return true;
    },
    spawnDrops(n, aimed) {
      const D = G.DROPS, b = this.boss;
      n = Math.min(n, D.cap - this.drops.length);
      if (n <= 0) return;
      const avoid = [];
      if (b) {
        avoid.push(b.x - 8, b.x + b.w + 8);
        if (b.leap) avoid.push(b.leap.x1 - 8, b.leap.x1 + b.w + 8);
      }
      const xs = [];
      let aimX = null;
      if (aimed) {
        const prey = this.players.filter((p) => p.alive && p.invuln <= 0);
        if (prey.length) {
          const p = prey[(Math.random() * prey.length) | 0];
          for (let i = 0; i < 10 && aimX === null; i++) {
            const x = p.cx + (Math.random() - 0.5) * (16 + 14 * i);
            if (this.dropOk(x, xs, avoid)) aimX = x;
          }
        }
      }
      if (aimX !== null) n--;
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 24; k++) {
          const x = D.edge + Math.random() * (W - 2 * D.edge);
          if (this.dropOk(x, aimX === null ? xs : xs.concat(aimX), avoid)) { xs.push(x); break; }
        }
      }
      if (aimX !== null) xs.push(aimX);
      xs.forEach((x, i) => this.addDrop(x, this.dropWarnDur(i, xs.length)));
    },
    addDrop(x, warnDur) {
      const D = G.DROPS;
      const d = {
        x: x - D.w / 2, y: D.hangY, w: D.w, h: D.h, vy: 0, state: 'warn', t: 0, age: 0,
        warnDur, groundY: G.Level.surfaceBelow(x, D.hangY + D.h),
      };
      this.drops.push(d);
      sfx().dropWarn();
      emit('dropWarn', { drop: d });
      return d;
    },
    updateDrops(dt) {
      const D = G.DROPS, b = this.boss;
      // phase III+: the ceiling keeps shedding on its own (paused while the boss is flipped)
      if (this.state === 'play' && b && !b.dead && b.phase >= D.everyPhase && (b.state === 'walk' || b.state === 'spit' || b.state === 'windup' || b.state === 'leap')) {
        if ((this.dropT -= dt) <= 0) {
          this.dropT = D.every[0] + Math.random() * (D.every[1] - D.every[0]);
          this.spawnDrops(1, Math.random() < 0.6);
        }
      }
      if (!this.drops.length) return;
      let j = 0;
      for (const d of this.drops) {
        d.t += dt; d.age += dt;
        if (d.state === 'warn') {
          if (d.t >= d.warnDur) { d.state = 'fall'; d.t = 0; d.vy = 0; sfx().dropFall(); emit('dropFall', { drop: d }); }
          this.drops[j++] = d;
          continue;
        }
        const bot0 = d.y + d.h;
        d.vy = Math.min(D.maxFall, d.vy + D.grav * dt);
        d.y += d.vy * dt;
        const cx = d.x + d.w / 2, bot = d.y + d.h;
        let hitY = null;
        for (const p of G.level.plats) {
          if (p.hidden || cx < p.x || cx > p.x + p.w) continue;
          if (bot0 <= p.y + 0.5 && bot >= p.y && (hitY === null || p.y < hitY)) hitY = p.y;
        }
        // it cracks on the boss's back rather than passing through it (no damage either way)
        if (hitY === null && b && !b.dead && G.overlap(d, b, 2)) hitY = Math.max(b.y, bot0);
        if (hitY === null) {
          for (const p of this.players) {
            if (p.alive && G.overlap(p, d, 1.5)) { this.hurt(p); hitY = Math.min(bot, p.y + 2); break; }
          }
        }
        if (hitY !== null) {
          d.y = hitY - d.h;
          this.shake = Math.max(this.shake, 0.1);
          sfx().dropShatter();
          emit('dropShatter', { drop: d, x: cx, y: hitY });
          continue;
        }
        this.drops[j++] = d;
      }
      this.drops.length = j;
    },

    // ------------------------------------------------------------ shop
    openShop() {
      this.state = 'shop'; this.shopIdx = 0; this.shopCol = 0; this.shopMsg = ''; this.shopT = 0; this.musicBoost = 0;
      this.pickups = []; this.wisps = [];
      G.Audio.music('shop');
    },
    shopItems() {
      const u = this.upgrades, b = this.bought;
      return [
        { name: 'EXTRA LIFE', desc: '+1 team life', cost: 10 + 6 * (b.life || 0), ok: true, buy: () => { this.lives++; b.life = (b.life || 0) + 1; } },
        { name: 'QUAKE CHARGE', desc: 'Recharge the Quake Stone (max 3)', cost: 6, ok: this.quake < 3, buy: () => { this.quake++; G.level.quake.hidden = false; } },
        { name: 'BUBBLE SHIELD', desc: 'Everyone starts next wave shielded', cost: 7, ok: !this.shieldNext, buy: () => (this.shieldNext = true) },
        { name: 'SWIFT FEET', desc: 'Permanent +12% run speed', cost: 12 + 8 * u.swift, ok: u.swift < 2, buy: () => u.swift++ },
        { name: 'SPRING CAP', desc: 'Permanent higher jump', cost: 14, ok: u.boots < 1, buy: () => u.boots++ },
        { name: 'HEAVY HEAD', desc: 'Permanent wider bonk', cost: 15 + 10 * u.heavy, ok: u.heavy < 2, buy: () => u.heavy++ },
        { name: 'CONTINUE', desc: 'Onward into the Hollow', cost: 0, ok: true, done: true },
      ];
    },
    updateShop(m, dt) {
      // brief input grace: jump presses carried over from the wave must not buy anything
      this.shopT += dt;
      if (this.shopT < 0.4) return;
      const items = this.shopItems();
      // the shop is a 3x2 grid of item cards (row-major 0-5) with CONTINUE (6) below it
      const COLS = 3, GRID = items.length - 1, i = this.shopIdx, col = i % COLS;
      let n = i;
      if (m.left) n = i === GRID ? GRID - 1 : (i + GRID - 1) % GRID;
      if (m.right) n = i === GRID ? 0 : (i + 1) % GRID;
      if (m.up) n = i === GRID ? GRID - COLS + this.shopCol : i >= COLS ? i - COLS : GRID;
      if (m.down) n = i === GRID ? this.shopCol : i < GRID - COLS ? i + COLS : GRID;
      if (n !== i) { if (n < GRID) this.shopCol = n % COLS; else this.shopCol = col; this.shopIdx = n; sfx().select(); }
      if (G.Input.key('Backspace')) { this.startWave(this.wave + 1); return; }
      if (m.confirm) {
        const it = items[this.shopIdx];
        if (it.done) { this.startWave(this.wave + 1); return; }
        if (!it.ok) { sfx().deny(); this.shopMsg = 'Already maxed.'; return; }
        if (this.coins < it.cost) { sfx().deny(); this.shopMsg = 'Not enough glimmers.'; return; }
        this.coins -= it.cost; it.buy(); sfx().buy(); this.shopMsg = `Bought ${it.name}!`;
        emit('buy', { item: it.name });
      }
    },

    // ------------------------------------------------------------ main update
    update(dt) {
      G.Input.poll();
      this.t += dt;
      const m = G.Input.menu();
      if (G.Input.key('KeyM')) { const mu = G.Audio.toggleMute(); this.toast = mu ? 'SOUND OFF' : 'SOUND ON'; this.toastT = 1.2; }
      this.toastT -= dt;
      this.shake = Math.max(0, this.shake - dt);
      // a freeze-frame holds its flash; it fades once the world moves again
      const live = (this.state === 'play' && !this.paused) || this.state === 'clear';
      if (!(live && this.hitstop > 0)) this.flashT = Math.max(0, this.flashT - dt);
      if (live) this.stats.time += dt;

      if (this.state !== 'play' || !this.paused) G.FX.ambient(dt, this.t);

      switch (this.state) {
        case 'title': this.updateTitle(m); break;
        case 'help':
          if (m.confirm || m.back) { this.state = 'title'; sfx().select(); }
          break;
        case 'card':
          this.cardT += dt;
          if ((m.confirm && this.cardT > 0.35) || this.cardT > 6) {
            this.seen[this.cards.shift()] = true; this.cardT = 0; sfx().select();
            if (!this.cards.length) this.state = 'play';
          }
          break;
        case 'play':
          if (m.pause) { this.paused = !this.paused; sfx().pause(); }
          if (this.paused) { if (G.Input.key('KeyQ')) { this.paused = false; this.saveHi(); this.toTitle(); } break; }
          this.updateWorld(dt);
          break;
        case 'clear':
          this.updateWorld(dt);
          this.clearT -= dt;
          if (this.clearT <= 0) this.nextAfterClear();
          break;
        case 'shop': this.updateShop(m, dt); break;
        case 'gameover':
          // JUMP retries the same run setup; Esc / Backspace goes back to the title
          this.goT += dt;
          this.updateParticles(dt); // let dust and score pops settle behind the panel
          if (this.goT > 1.2) {
            if (m.back) { sfx().select(); this.toTitle(); } else if (m.confirm || m.jump) this.retry();
          }
          break;
        case 'victory':
          this.victoryT += dt;
          if (this.victoryT > 1.2) G.Audio.music('victory'); // after the fanfare has rung out
          this.updateParticles(dt);
          if (this.victoryT > 2 && m.back) { sfx().select(); this.saveHi(); this.toTitle(); break; }
          if (this.victoryT > 2 && (m.confirm || m.jump)) {
            this.loop++; this.saveHi(); G.FX.clear(); G.UI.clear();
            this.players.forEach((p) => { if (p.out && this.lives > 0) { p.out = false; this.lives--; } });
            this.startWave(0);
          }
          break;
      }
      G.Input.endFrame();
    },
    toTitle() {
      this.state = 'title'; this.menuIdx = 0; this.paused = false; this.musicBoost = 0;
      this.hitstop = 0; this.shake = 0; this.flashT = 0; this.drops = [];
      G.FX.clear(); G.UI.clear(); G.Audio.music('title');
    },
    updateTitle(m) {
      const n = 4;
      if (m.up) { this.menuIdx = (this.menuIdx + n - 1) % n; sfx().select(); }
      if (m.down) { this.menuIdx = (this.menuIdx + 1) % n; sfx().select(); }
      const cycleDiff = (d) => {
        const keys = Object.keys(G.DIFF);
        this.diffKey = keys[(keys.indexOf(this.diffKey) + d + keys.length) % keys.length];
        G.store.set('thunk_diff', this.diffKey); sfx().select();
      };
      if (this.menuIdx === 2 && (m.left || m.right)) cycleDiff(m.left ? -1 : 1);
      if (m.confirm) {
        if (this.menuIdx === 0) this.newRun(1);
        else if (this.menuIdx === 1) this.newRun(2);
        else if (this.menuIdx === 2) cycleDiff(1);
        else if (this.menuIdx === 3) { this.state = 'help'; sfx().select(); }
      }
    },

    updateWorld(dt) {
      if (this.hitstop > 0) { this.hitstop = Math.max(0, this.hitstop - dt); return; }
      this.waveT += dt;
      this.bannerT -= dt;
      G.Level.update(dt);
      const solo = this.nPlayers === 1;
      this.players.forEach((p, i) => p.update(dt, G.Input.player(i, solo), this));

      if (this.state === 'play') {
        if (this.spawnQ.length && (this.spawnT -= dt) <= 0) this.spawnNext();
        if (this.def.boss && !this.boss && this.bossDelay > 0 && (this.bossDelay -= dt) <= 0) { this.boss = new G.Boss(this); this.seen.boss = true; }
      }
      for (const e of this.enemies) e.update(dt, this);
      if (this.drops.length || this.boss) this.updateDrops(dt);
      if (this.boss) {
        this.boss.update(dt, this);
        if (this.boss.dead) {
          const killer = this.boss.killer && !this.boss.killer.out ? this.boss.killer : this.players.find((p) => p.alive) || this.players[0];
          this.award(killer, 20000, this.boss.cx, this.boss.y, 'KING SLAIN');
          emit('bossDead', { boss: this.boss });
          this.boss = null; this.bossSlain = true;
          this.saveHi();
          this.endWave();
        }
      }
      for (const w of this.wisps) w.update(dt);
      for (const k of this.pickups) k.update(dt);

      // --- collisions
      for (const p of this.players) {
        if (!p.alive) continue;
        for (const e of this.enemies) {
          if (e.dead || e.state === 'kicked') continue;
          if (e.state === 'dazed') { if (G.overlap(p, e)) this.kick(p, e); }
          else if (e.harmful && G.overlap(p, e, 2.5)) this.hurt(p);
        }
        for (const w of this.wisps) if (!w.dead && G.overlap(p, w, 2.5)) this.hurt(p);
        for (const k of this.pickups) if (!k.dead && G.overlap(p, k)) this.collect(p, k);
        const b = this.boss;
        if (b && G.overlap(p, b, 4)) {
          if (b.state === 'dazed') b.hurt(this, p);
          else if (b.harmful) this.hurt(p);
        }
      }
      // kicked enemies bowl over others
      for (const k of this.enemies) {
        if (k.state !== 'kicked' || !k.kicker) continue;
        for (const o of this.enemies) {
          if (o === k || o.dead || o.state === 'kicked' || o.state === 'under') continue;
          if (G.overlap(k, o)) this.kick(k.kicker, o, true);
        }
        if (this.boss && !k.hitBoss && G.overlap(k, this.boss)) { k.hitBoss = true; this.boss.crackHit(1, this); }
      }

      // last-enemy frenzy
      const live = this.enemies.filter((e) => !e.dead && e.state !== 'kicked');
      if (this.state === 'play' && !this.def.boss && !this.def.bonus && !this.spawnQ.length && live.length === 1 && !live[0].frenzy) {
        live[0].frenzy = true; live[0].flash = 0.6;
        this.toast = 'LAST ONE IS FRENZIED!'; this.toastT = 1.8; sfx().angry();
        emit('frenzy', { enemy: live[0] });
      }
      // anti-stall wisps
      const stall = this.def.boss ? (this.boss && this.boss.phase >= 3 ? 10 : 45) : 30;
      const dying = this.boss && this.boss.state === 'dying';
      if (this.state === 'play' && !this.def.bonus && !dying && this.waveT > stall && (this.wispT -= dt) <= 0) {
        this.wispT = this.def.boss ? 9 : 15;
        const w = new G.Wisp(Math.random() < 0.5 ? 0 : 1, 40 + Math.random() * 150, this);
        this.wisps.push(w);
        emit('wisp', { wisp: w });
        if (!this.seen.wisp) { this.seen.wisp = true; this.toast = 'CINDERWISP! BONK FROM BELOW TO SNUFF IT'; this.toastT = 2.5; }
      }

      this.enemies = this.enemies.filter((e) => !e.dead);
      this.wisps = this.wisps.filter((w) => !w.dead);
      this.pickups = this.pickups.filter((k) => !k.dead);
      this.updateParticles(dt);

      if (this.state === 'play') {
        if (this.def.bonus) {
          this.bonusT -= dt;
          if (this.bonusGot >= this.bonusTotal) {
            this.players.filter((p) => p.alive).forEach((p) => this.award(p, 3000, p.cx, p.y - 12, 'PERFECT'));
            this.coins += 5; this.stats.glimmers += 5; this.endWave();
          } else if (this.bonusT <= 0) this.endWave();
        } else if (!this.def.boss && !this.spawnQ.length && live.length === 0 && this.waveT > 1) this.endWave();
      }
    },
    updateParticles(dt) { G.FX.update(dt); G.UI.update(dt); },

    // ------------------------------------------------------------ rendering (delegated)
    drawWorld(c) { G.Render.drawWorld(c); },
    drawUI(c) { G.UI.draw(c); },
  };

  // a boss phase change jolts the arena and shakes stalactites loose (also fired by QA scenarios)
  G.on('bossPhase', (d) => G.Game.onBossPhase(d));
})();
