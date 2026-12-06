// Game state machine, wave flow, combat rules, HUD and menus.
(function () {
  const G = window.G;
  const W = G.W, H = G.H;
  const A = G.Art;
  const sfx = () => G.Audio.sfx;

  const FONT = (s, w = 800) => `${w} ${s}px "Trebuchet MS", "Avenir Next", "Segoe UI", sans-serif`;
  function text(c, str, x, y, o = {}) {
    c.font = FONT(o.size || 8, o.weight || 800);
    c.textAlign = o.align || 'left';
    c.textBaseline = o.base || 'top';
    if (o.outline !== false) { c.lineWidth = o.lw || 2.2; c.strokeStyle = o.stroke || '#120a1c'; c.lineJoin = 'round'; c.strokeText(str, x, y); }
    c.fillStyle = o.color || '#fff';
    c.fillText(str, x, y);
  }

  const Game = (G.Game = {
    state: 'title', t: 0, menuIdx: 0, diffKey: localStorage.getItem('thunk_diff') || 'normal',
    nPlayers: 1, players: [], enemies: [], fx: [], pickups: [], wisps: [], particles: [], floaters: [], boss: null,
    lives: 4, coins: 0, quake: 3, upgrades: { swift: 0, boots: 0, heavy: 0 }, seen: {}, wave: 0, loop: 0,
    waveT: 0, spawnQ: [], spawnT: 0, spawnSide: 0, hitstop: 0, shake: 0, flashT: 0, bannerT: 0,
    cards: [], toastT: 0, toast: '', paused: false, musicBoost: 0,
    hiscore: +localStorage.getItem('thunk_hi') || 0,
    get diff() { return G.DIFF[this.diffKey]; },
    get teamScore() { return this.players.reduce((s, p) => s + p.score, 0); },

    init() {
      G.Level.build();
      this.bg = A.buildBackground();
      this.motes = Array.from({ length: 40 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 0.6 + 0.2, ph: Math.random() * 6 }));
      G.Audio.music('title');
    },

    // ------------------------------------------------------------ run / wave flow
    newRun(n) {
      this.nPlayers = n;
      this.players = Array.from({ length: n }, (_, i) => new G.Player(i));
      if (n === 1) this.players[0].reset(204, G.FLOOR_Y - G.PLAYER.h);
      this.lives = this.diff.lives;
      this.coins = 0; this.quake = 3; this.upgrades = { swift: 0, boots: 0, heavy: 0 };
      this.seen = {}; this.loop = 0; this.shieldNext = false; this.bought = {};
      G.level.quake.hidden = false;
      this.startWave(0);
    },
    startWave(i) {
      this.wave = i;
      const def = G.WAVES[i];
      this.def = def;
      this.enemies = []; this.wisps = []; this.pickups = []; this.boss = null;
      this.spawnQ = def.spawn ? def.spawn.slice() : [];
      this.spawnT = 2.2; this.spawnSide = 0; this.waveT = 0; this.wispT = 0;
      this.flawless = true; this.bannerT = 2.6; this.musicBoost = this.loop * 6;
      G.Level.clearIce();
      G.level.quake.hidden = this.quake <= 0;
      this.players.forEach((p, idx) => {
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
    },
    endWave() {
      this.state = 'clear'; this.clearT = 2.6;
      for (const w of this.wisps) { w.dead = true; this.burst(w.cx, w.y, 6, ['#ffb347']); }
      for (const e of this.enemies) if (e.state !== 'kicked') { e.state = 'kicked'; e.vx = (Math.random() - 0.5) * 200; e.vy = -260; }
      if (this.flawless && !this.def.bonus) {
        this.players.filter((p) => p.alive).forEach((p) => this.award(p, 1000, p.cx, p.y - 10, 'FLAWLESS'));
      }
      sfx().clear();
    },
    nextAfterClear() {
      if (this.def.boss) { this.state = 'victory'; this.victoryT = 0; G.Audio.music('title'); return; }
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
      }
      this.enemies.push(e);
      this.spawnT = 1.8 / (1 + this.loop * 0.2);
    },
    pickPerch() {
      const opts = G.level.plats.filter((p) => !p.isFloor && !p.isQuake && p.w > 40);
      const p = opts[(Math.random() * opts.length) | 0];
      return { p, x: p.x + 14 + Math.random() * (p.w - 28) };
    },
    recycle(e) {
      // into the floor burrow, out the top burrow on the same side, angrier
      const left = e.dir < 0;
      e.tier = Math.min(3, e.tier + 1);
      e.dir = left ? 1 : -1;
      e.x = left ? 2 : W - e.w - 2;
      e.y = G.TOP_TIER_Y - e.h; e.vy = 0;
      e.setState('emerge');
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
    },
    bossSpit(b) {
      const type = b.phase >= 3 ? (Math.random() < 0.5 ? 'quill' : 'mini') : b.phase >= 2 ? 'mini' : 'grub';
      const e = new G.Enemy(type);
      e.dir = b.dir; e.x = b.cx + b.dir * 26 - e.w / 2; e.y = b.y + 8; e.vy = -160; e.state = 'walk';
      this.enemies.push(e);
      sfx().splat();
    },

    // ------------------------------------------------------------ combat rules
    headHit(player, plat, x) {
      if (plat.isQuake) { plat.bump(x); this.useQuake(player); return; }
      if (!plat.bumpable) return;
      plat.bump(x);
      sfx().bump();
      this.shake = Math.max(this.shake, 0.06);
      for (let i = 0; i < 4; i++) this.particles.push({ x: x + (Math.random() - 0.5) * 8, y: plat.y + plat.h, vx: (Math.random() - 0.5) * 30, vy: 20 + Math.random() * 30, life: 0.4, max: 0.4, col: '#8a6a5a', s: 1.5, g: 300 });
      const mega = player.megaT > 0;
      const r = mega ? 999 : G.BUMP_RADIUS * (1 + 0.6 * this.upgrades.heavy);
      let hit = false;
      for (const e of this.enemies) {
        if (e.canBonk(plat, x, r) && e.bonk(this, player)) {
          hit = true;
          this.burst(e.cx, e.y, 5, ['#ffd166', '#fff']);
          player.score += 10;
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
      this.quake--;
      this.shake = 0.5; this.flashT = 0.15; this.hitstop = 0.06;
      sfx().quake();
      for (const e of this.enemies) e.quakeHit(this, player);
      for (const w of this.wisps) this.snuff(w, player);
      if (this.boss && this.boss.onGround) this.boss.crackHit(99, this);
      for (const p of G.level.plats) if (!p.isFloor && !p.isQuake) for (let x = p.x + 8; x < p.x + p.w; x += 40) p.bump(x);
      if (this.quake <= 0) { G.level.quake.hidden = true; this.burst(240, 207, 20, ['#625b86', '#ffb347']); }
    },
    kick(player, e) {
      e.setState('kicked');
      e.kicker = player;
      const d = Math.sign(G.dxWrap(e.cx, player.cx)) || player.facing;
      e.vx = d * 200; e.vy = -170;
      player.combo = player.comboT > 0 ? player.combo + 1 : 1;
      player.comboT = 1.8;
      const mult = Math.min(8, Math.pow(2, player.combo - 1));
      this.award(player, e.def.score * mult, e.cx, e.y - 4, mult > 1 ? `x${mult}` : null);
      sfx().kick(player.combo);
      this.hitstop = Math.max(this.hitstop, 0.05);
      this.shake = Math.max(this.shake, 0.08);
      this.burst(e.cx, e.y + e.h / 2, 8, ['#fff', '#ffd166']);
      this.pickups.push(new G.Pickup('coin', e.cx, e.y, -d * 40, -220));
      if (player.combo >= 3 || Math.random() < 0.08) {
        const kind = G.GEMS[(Math.random() * G.GEMS.length) | 0];
        this.pickups.push(new G.Pickup(kind, e.cx, e.y, d * 30, -260));
      }
    },
    shatter(e, player) {
      e.dead = true;
      sfx().shatter();
      this.burst(e.cx, e.y + 4, 14, ['#bff0ff', '#fff', '#8fe3ff']);
      this.award(player, e.def.score, e.cx, e.y - 4);
      this.pickups.push(new G.Pickup('coin', e.cx, e.y, 0, -200));
    },
    snuff(w, player) {
      if (w.dead) return;
      w.dead = true; sfx().snuff();
      this.fx.push({ x: w.cx, y: w.y + w.h, t: 0 });
      this.burst(w.cx, w.y + 5, 10, ['#ffb347', '#ff6b5a', '#666']);
      if (player) this.award(player, G.WISP.score, w.cx, w.y - 4);
    },
    collect(player, k) {
      if (k.dead) return;
      k.dead = true;
      if (k.kind === 'coin') {
        this.coins++; player.score += 100; sfx().coin();
        this.burst(k.cx, k.y + 4, 4, ['#ffd34a', '#fff6c0']);
        if (this.def.bonus) { this.bonusGot++; this.pop(k.cx, k.y - 4, '+1', '#ffd34a'); }
        return;
      }
      sfx().gem();
      const labels = { shield: 'SHIELD!', swift: 'SWIFT!', mega: 'MEGA BONK!', quake: 'QUAKE +1' };
      this.pop(k.cx, k.y - 6, labels[k.kind], A.gemColor[k.kind]);
      if (k.kind === 'shield') player.shield = true;
      if (k.kind === 'swift') player.swiftT = 10;
      if (k.kind === 'mega') player.megaT = 10;
      if (k.kind === 'quake') { this.quake = Math.min(3, this.quake + 1); G.level.quake.hidden = false; }
    },
    hurt(p) {
      if (p.invuln > 0 || p.dead) return;
      if (p.shield) { p.shield = false; p.invuln = 1.2; sfx().shield(); this.burst(p.cx, p.y + 9, 12, ['#8fd8ff', '#fff']); return; }
      p.dead = true; p.deathT = 0; p.vy = -300;
      this.flawless = false;
      sfx().hurt();
      this.shake = 0.3; this.hitstop = 0.15;
    },
    respawn(p) {
      if (this.lives > 0) {
        this.lives--;
        p.reset(W / 2 - p.w / 2, 18);
        p.invuln = G.PLAYER.respawnInvuln;
        this.burst(p.cx, p.y + 8, 14, ['#fff', A.playerPalette[p.idx].light]);
      } else {
        p.out = true; p.dead = false;
        if (this.players.every((q) => q.out)) this.gameOver();
      }
    },
    stomp(b) {
      for (const p of this.players) if (p.alive && p.onGround) { p.stunT = 0.7; p.vy = -90; }
      for (const e of this.enemies) if (e.state === 'walk' && e.onGround) e.vy = -120;
    },
    gameOver() {
      this.state = 'gameover'; this.goT = 0;
      this.saveHi();
      G.Audio.music(null); sfx().gameOver();
    },
    saveHi() { if (this.teamScore > this.hiscore) { this.hiscore = this.teamScore; localStorage.setItem('thunk_hi', this.hiscore); } },
    award(p, pts, x, y, tag) {
      const before = Math.floor(p.score / 50000);
      p.score += pts;
      if (Math.floor(p.score / 50000) > before) { this.lives++; sfx().oneUp(); this.pop(p.cx, p.y - 20, '1UP!', '#7dffb0'); }
      this.pop(x, y, tag ? `${pts} ${tag}` : `${pts}`, tag ? '#ffd166' : '#fff');
    },
    pop(x, y, str, col) { this.floaters.push({ x, y, str, col, t: 0 }); },
    burst(x, y, n, cols) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 120;
        this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.4 + Math.random() * 0.4, max: 0.8, col: cols[i % cols.length], s: 1 + Math.random() * 1.5, g: 380 });
      }
    },
    dust(x, y, n, col = '#b9a6c9') {
      for (let i = 0; i < n; i++) this.particles.push({ x: x + (Math.random() - 0.5) * 8, y: y - 1, vx: (Math.random() - 0.5) * 60, vy: -Math.random() * 30, life: 0.35, max: 0.35, col, s: 1.5, g: 60 });
    },

    // ------------------------------------------------------------ shop
    openShop() {
      this.state = 'shop'; this.shopIdx = 0; this.shopMsg = '';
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
    updateShop(m) {
      const items = this.shopItems();
      if (m.up) { this.shopIdx = (this.shopIdx + items.length - 1) % items.length; sfx().select(); }
      if (m.down) { this.shopIdx = (this.shopIdx + 1) % items.length; sfx().select(); }
      if (m.back) { this.startWave(this.wave + 1); return; }
      if (m.confirm) {
        const it = items[this.shopIdx];
        if (it.done) { this.startWave(this.wave + 1); return; }
        if (!it.ok) { sfx().deny(); this.shopMsg = 'Already maxed.'; return; }
        if (this.coins < it.cost) { sfx().deny(); this.shopMsg = 'Not enough glimmers.'; return; }
        this.coins -= it.cost; it.buy(); sfx().buy(); this.shopMsg = `Bought ${it.name}!`;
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
      this.flashT = Math.max(0, this.flashT - dt);

      switch (this.state) {
        case 'title': this.updateTitle(m); break;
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
        case 'shop': this.updateShop(m); break;
        case 'gameover':
          this.goT += dt;
          if (this.goT > 1.2 && m.confirm) this.toTitle();
          break;
        case 'victory':
          this.victoryT += dt;
          this.updateParticles(dt);
          if (this.victoryT > 2 && m.confirm) {
            this.loop++; this.saveHi();
            this.players.forEach((p) => { if (p.out && this.lives > 0) { p.out = false; this.lives--; } });
            this.startWave(0);
          }
          break;
      }
      G.Input.endFrame();
    },
    toTitle() { this.state = 'title'; this.menuIdx = 0; this.paused = false; G.Audio.music('title'); },
    updateTitle(m) {
      const n = 4;
      if (m.up) { this.menuIdx = (this.menuIdx + n - 1) % n; sfx().select(); }
      if (m.down) { this.menuIdx = (this.menuIdx + 1) % n; sfx().select(); }
      const cycleDiff = (d) => {
        const keys = Object.keys(G.DIFF);
        this.diffKey = keys[(keys.indexOf(this.diffKey) + d + keys.length) % keys.length];
        localStorage.setItem('thunk_diff', this.diffKey); sfx().select();
      };
      if (this.menuIdx === 2 && (m.left || m.right)) cycleDiff(m.left ? -1 : 1);
      if (m.confirm) {
        if (this.menuIdx === 0) this.newRun(1);
        else if (this.menuIdx === 1) this.newRun(2);
        else if (this.menuIdx === 2) cycleDiff(1);
        else if (this.menuIdx === 3) { this.state = 'help'; }
      }
    },

    updateWorld(dt) {
      if (this.hitstop > 0) { this.hitstop -= dt; return; }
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
      if (this.boss) {
        this.boss.update(dt, this);
        if (this.boss.dead) {
          this.award(this.players.find((p) => p.alive) || this.players[0], 20000, this.boss.cx, this.boss.y, 'KING SLAIN');
          this.boss = null; this.bossSlain = true;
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
          if (G.overlap(k, o)) this.kick(k.kicker, o);
        }
        if (this.boss && !k.hitBoss && G.overlap(k, this.boss)) { k.hitBoss = true; this.boss.crackHit(1, this); }
      }

      // last-enemy frenzy
      const live = this.enemies.filter((e) => !e.dead && e.state !== 'kicked');
      if (this.state === 'play' && !this.def.boss && !this.def.bonus && !this.spawnQ.length && live.length === 1 && !live[0].frenzy) {
        live[0].frenzy = true; live[0].flash = 0.6;
        this.toast = 'LAST ONE IS FRENZIED!'; this.toastT = 1.8; sfx().angry();
      }
      // anti-stall wisps
      const stall = this.def.boss ? (this.boss && this.boss.phase >= 3 ? 10 : 1e9) : 30;
      if (this.state === 'play' && !this.def.bonus && this.waveT > stall && (this.wispT -= dt) <= 0) {
        this.wispT = this.def.boss ? 9 : 15;
        this.wisps.push(new G.Wisp(Math.random() < 0.5 ? 0 : 1, 40 + Math.random() * 150, this));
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
            this.coins += 5; this.endWave();
          } else if (this.bonusT <= 0) { this.pickups = []; this.endWave(); }
        } else if (!this.def.boss && !this.spawnQ.length && live.length === 0 && this.waveT > 1) this.endWave();
      }
    },
    updateParticles(dt) {
      for (const q of this.particles) { q.life -= dt; q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; }
      this.particles = this.particles.filter((q) => q.life > 0);
      for (const f of this.fx) f.t += dt;
      this.fx = this.fx.filter((f) => f.t < 0.6);
      for (const f of this.floaters) f.t += dt;
      this.floaters = this.floaters.filter((f) => f.t < 1.1);
      for (const mo of this.motes) { mo.y -= mo.s * 8 * dt; mo.x += Math.sin(this.t + mo.ph) * 3 * dt; if (mo.y < 0) { mo.y = H; mo.x = Math.random() * W; } }
    },

    // ------------------------------------------------------------ rendering (low-res world)
    drawWorld(c) {
      const t = this.t;
      A.drawBackground ? A.drawBackground(c, this.bg) : c.drawImage(this.bg, 0, 0);
      for (const mo of this.motes) {
        c.globalAlpha = 0.3 + 0.3 * Math.sin(t * 2 + mo.ph);
        c.fillStyle = mo.ph > 3 ? '#5ef0d4' : '#f08ad8';
        c.fillRect(mo.x | 0, mo.y | 0, 1, 1);
      }
      c.globalAlpha = 1;
      if (this.state === 'title' || this.state === 'help') { this.drawTitleScene(c); return; }

      for (const p of G.level.plats) A.platform(c, p, t, this.quake);
      for (const k of this.pickups) A.wrapped(c, k, () => A.pickup(c, k, t));
      for (const e of this.enemies) if (e.state !== 'kicked') A.wrapped(c, e, () => A.enemy(c, e, t));
      if (this.boss) A.boss(c, this.boss, t);
      for (const p of this.players) A.wrapped(c, p, () => A.player(c, p, t));
      for (const w of this.wisps) A.wrapped(c, w, () => A.wisp(c, w, t));
      if (A.puff) for (const f of this.fx) A.puff(c, f);
      for (const e of this.enemies) if (e.state === 'kicked') A.enemy(c, e, t);
      // burrows (drawn over actors so they appear to go inside)
      A.burrow(c, 0, G.TOP_TIER_Y, false); A.burrow(c, W, G.TOP_TIER_Y, true);
      A.burrow(c, 0, G.FLOOR_Y, false); A.burrow(c, W, G.FLOOR_Y, true);
      for (const q of this.particles) {
        c.globalAlpha = Math.max(0, q.life / q.max);
        c.fillStyle = q.col; c.fillRect(q.x | 0, q.y | 0, q.s, q.s);
      }
      c.globalAlpha = 1;
      if (this.flashT > 0) { c.fillStyle = `rgba(255,240,200,${this.flashT * 2})`; c.fillRect(0, 0, W, H); }
      // vignette
      const vg = c.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 0.95);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
      c.fillStyle = vg; c.fillRect(0, 0, W, H);
    },
    drawTitleScene(c) {
      const t = this.t;
      for (const p of G.level.plats) if (!p.isQuake) A.platform(c, p, t, 3);
      A.burrow(c, 0, G.FLOOR_Y, false); A.burrow(c, W, G.FLOOR_Y, true);
      // parade of critters on the floor
      const types = ['grub', 'quill', 'sting', 'mole', 'rime', 'blob', 'bat'];
      types.forEach((ty, i) => {
        const x = ((t * 30 + i * 62) % (W + 60)) - 30;
        A.enemyPreview(c, ty, x, G.FLOOR_Y - (ty === 'bat' || ty === 'sting' ? 10 + Math.abs(Math.sin(t * 4 + i)) * 8 : 0), t + i);
      });
      // hero pair
      const fake = (idx, x) => ({ idx, x, y: G.FLOOR_Y - 18 - 50 - Math.abs(Math.sin(t * 3 + idx)) * 10, w: 12, h: 18, facing: idx ? -1 : 1, sx: 1, sy: 1, onGround: false, vx: 0, anim: 0, invuln: 0, dead: false });
      A.player(c, fake(0, 150), t); if (this.menuIdx === 1) A.player(c, fake(1, 318), t);
    },

    // ------------------------------------------------------------ rendering (crisp UI layer, logical coords)
    drawUI(c) {
      const t = this.t;
      if (this.state === 'title') return this.drawTitle(c);
      if (this.state === 'help') return this.drawHelp(c);
      // floaters
      for (const f of this.floaters) {
        c.globalAlpha = Math.min(1, (1.1 - f.t) * 3);
        text(c, f.str, f.x, f.y - f.t * 18, { size: 6, align: 'center', color: f.col, lw: 2 });
      }
      c.globalAlpha = 1;
      this.drawHUD(c);
      if (this.state === 'play' && this.bannerT > 0) {
        const a = Math.min(1, this.bannerT * 2, (2.6 - this.bannerT) * 4);
        c.globalAlpha = a;
        text(c, this.def.boss ? 'FINAL WAVE' : this.def.bonus ? 'BONUS' : `WAVE ${this.wave + 1}`, W / 2, 92, { size: 16, align: 'center', color: '#ffd166', lw: 3 });
        text(c, this.def.title, W / 2, 112, { size: 8, align: 'center', color: '#e9ddff' });
        if (this.loop) text(c, `LOOP ${this.loop + 1}`, W / 2, 124, { size: 6, align: 'center', color: '#ff8fb0' });
        c.globalAlpha = 1;
      }
      if (this.state === 'play' && this.def.bonus) {
        text(c, `${Math.max(0, this.bonusT).toFixed(1)}s   ${this.bonusGot}/${this.bonusTotal}`, W / 2, 22, { size: 8, align: 'center', color: '#ffd34a' });
      }
      if (this.state === 'clear') {
        text(c, this.def.boss ? 'THE HOLLOW KING FALLS!' : this.def.bonus ? 'BONUS OVER' : 'WAVE CLEAR!', W / 2, 100, { size: 16, align: 'center', color: '#7dffb0', lw: 3 });
      }
      if (this.toastT > 0) { c.globalAlpha = Math.min(1, this.toastT * 3); text(c, this.toast, W / 2, 34, { size: 7, align: 'center', color: '#ff8fb0' }); c.globalAlpha = 1; }
      if (this.state === 'card') this.drawCard(c);
      if (this.state === 'shop') this.drawShop(c);
      if (this.paused) this.drawPanel(c, 'PAUSED', ['ESC / P  resume', 'Q  quit to title', 'M  mute']);
      if (this.state === 'gameover') {
        this.dim(c, 0.6);
        text(c, 'GAME OVER', W / 2, 96, { size: 22, align: 'center', color: '#ff6b5a', lw: 4 });
        text(c, `SCORE ${this.teamScore}`, W / 2, 128, { size: 9, align: 'center' });
        text(c, `BEST ${this.hiscore}`, W / 2, 142, { size: 7, align: 'center', color: '#ffd166' });
        if (this.goT > 1.2 && Math.floor(t * 2) % 2) text(c, 'PRESS JUMP', W / 2, 170, { size: 7, align: 'center', color: '#b9a6c9' });
      }
      if (this.state === 'victory') {
        this.dim(c, 0.5);
        text(c, 'REALM CLEARED!', W / 2, 80, { size: 20, align: 'center', color: '#7dffb0', lw: 4 });
        text(c, `SCORE ${this.teamScore}`, W / 2, 112, { size: 9, align: 'center' });
        text(c, 'But the Hollow stirs again... faster, angrier.', W / 2, 132, { size: 7, align: 'center', color: '#e9ddff' });
        if (this.victoryT > 2 && Math.floor(t * 2) % 2) text(c, `PRESS JUMP FOR LOOP ${this.loop + 2}`, W / 2, 160, { size: 7, align: 'center', color: '#ffd166' });
      }
    },
    dim(c, a) { c.fillStyle = `rgba(8,4,16,${a})`; c.fillRect(0, 0, W, H); },
    drawPanel(c, title, lines) {
      this.dim(c, 0.55);
      c.fillStyle = 'rgba(30,20,50,0.95)'; A.rr(c, W / 2 - 90, 80, 180, 30 + lines.length * 12, 6); c.fill();
      c.strokeStyle = '#6b5a9a'; c.lineWidth = 1; c.stroke();
      text(c, title, W / 2, 88, { size: 11, align: 'center', color: '#ffd166' });
      lines.forEach((l, i) => text(c, l, W / 2, 106 + i * 12, { size: 7, align: 'center', color: '#e9ddff' }));
    },
    drawHUD(c) {
      c.fillStyle = 'rgba(8,4,16,0.55)'; c.fillRect(0, 0, W, 13);
      this.players.forEach((p, i) => {
        const pal = A.playerPalette[i];
        const x = i === 0 ? 6 : W - 6;
        const al = i === 0 ? 'left' : 'right';
        text(c, `${i === 0 ? 'P1' : 'P2'} ${String(p.score).padStart(7, '0')}`, x, 2.5, { size: 7, align: al, color: p.out ? '#666' : pal.light });
        if (p.combo > 1 && p.comboT > 0) text(c, `COMBO x${Math.min(8, 2 ** (p.combo - 1))}`, x, 14, { size: 6, align: al, color: '#ffd166' });
      });
      const mid = W / 2;
      text(c, this.def.boss ? 'BOSS' : `WAVE ${this.wave + 1}/${G.WAVES.length}`, mid - 4, 2.5, { size: 7, align: 'right', color: '#e9ddff' });
      // lives
      c.fillStyle = '#ff6b8a';
      for (let i = 0; i < Math.min(this.lives, 6); i++) { const hx = mid + 4 + i * 7; c.beginPath(); c.arc(hx + 1.5, 5, 1.6, 0, 7); c.arc(hx + 4.5, 5, 1.6, 0, 7); c.moveTo(hx, 5.5); c.lineTo(hx + 3, 9); c.lineTo(hx + 6, 5.5); c.fill(); }
      if (this.lives > 6) text(c, `+${this.lives - 6}`, mid + 46, 2.5, { size: 6, color: '#ff6b8a' });
      // coins
      const cx = this.nPlayers === 1 ? W - 70 : mid + 58;
      c.fillStyle = '#ffd34a'; c.beginPath(); c.ellipse(cx + 3, 6.5, 3, 3.5, 0, 0, 7); c.fill();
      text(c, `${this.coins}`, cx + 8, 2.5, { size: 7, color: '#ffd34a' });
      if (this.nPlayers === 1) text(c, `HI ${this.hiscore}`, W - 6, 2.5, { size: 7, align: 'right', color: '#b9a6c9' });
      // boss bar
      const b = this.boss;
      if (b && !b.dead) {
        const bw = 160, bx = W / 2 - bw / 2, by = H - 9;
        c.fillStyle = 'rgba(8,4,16,0.7)'; c.fillRect(bx - 2, by - 2, bw + 4, 7);
        c.fillStyle = '#8a2f3f'; c.fillRect(bx, by, bw * (b.hp / b.maxHp), 3);
        for (let i = 0; i < this.diff.crack; i++) { c.fillStyle = i < b.crack ? '#ffd166' : '#3a2a4a'; c.fillRect(bx + i * 10, by + 3.5, 8, 1.5); }
        text(c, 'GORGEMAW', W / 2, by - 10, { size: 6, align: 'center', color: '#ff8fb0' });
      }
      text(c, 'M mute  ESC pause', W - 4, H - 8, { size: 5, align: 'right', color: 'rgba(200,190,220,0.4)', outline: false });
    },
    drawCard(c) {
      const type = this.cards[0];
      this.dim(c, 0.55);
      c.fillStyle = 'rgba(30,20,50,0.96)'; A.rr(c, W / 2 - 120, 70, 240, 110, 8); c.fill();
      c.strokeStyle = '#ffd166'; c.lineWidth = 1; c.stroke();
      text(c, 'NEW THREAT', W / 2, 78, { size: 7, align: 'center', color: '#ff8fb0' });
      const isBoss = type === 'boss';
      const name = isBoss ? G.BOSS.name : G.ENEMIES[type].name;
      const tip = isBoss ? G.BOSS.tip : G.ENEMIES[type].tip;
      text(c, name, W / 2, 90, { size: 14, align: 'center', color: '#ffd166', lw: 3 });
      // preview drawn at 3x
      c.save(); c.translate(W / 2, 148); c.scale(isBoss ? 0.9 : 2.5, isBoss ? 0.9 : 2.5);
      if (isBoss && A.bossPreview) A.bossPreview(c, this.t);
      else if (isBoss) A.boss(c, { x: -30, y: -40, w: 60, h: 40, dir: 1, state: 'walk', onGround: true, anim: this.t, phase: 1, crack: 0, wobble: 0, mouth: Math.sin(this.t * 2) > 0.5 ? 1 : 0, flash: 0, invuln: 0 }, this.t);
      else A.enemyPreview(c, type, 0, 0, this.t);
      c.restore();
      text(c, tip, W / 2, 156, { size: 6.5, align: 'center', color: '#e9ddff' });
      if (this.cardT > 0.35 && Math.floor(this.t * 2) % 2) text(c, 'PRESS JUMP', W / 2, 168, { size: 6, align: 'center', color: '#b9a6c9' });
    },
    drawShop(c) {
      this.dim(c, 0.7);
      c.fillStyle = 'rgba(30,20,50,0.97)'; A.rr(c, W / 2 - 140, 30, 280, 210, 8); c.fill();
      c.strokeStyle = '#ffd34a'; c.lineWidth = 1; c.stroke();
      text(c, "THE GLIMMER-TRADER'S NOOK", W / 2, 38, { size: 10, align: 'center', color: '#ffd34a' });
      text(c, `GLIMMERS: ${this.coins}     LIVES: ${this.lives}     QUAKE: ${this.quake}/3`, W / 2, 54, { size: 7, align: 'center', color: '#e9ddff' });
      this.shopItems().forEach((it, i) => {
        const y = 70 + i * 21, sel = i === this.shopIdx;
        if (sel) { c.fillStyle = 'rgba(255,211,74,0.15)'; c.fillRect(W / 2 - 132, y - 2, 264, 19); }
        const col = !it.ok ? '#6a6080' : sel ? '#fff' : '#cfc3e8';
        text(c, (sel ? '> ' : '  ') + it.name, W / 2 - 126, y, { size: 8, color: col });
        text(c, it.desc, W / 2 - 112, y + 9.5, { size: 5.5, color: '#9a8cb8', outline: false });
        if (!it.done) text(c, it.ok ? `${it.cost}` : 'MAX', W / 2 + 126, y + 3, { size: 8, align: 'right', color: !it.ok ? '#6a6080' : this.coins >= it.cost ? '#ffd34a' : '#ff6b5a' });
      });
      if (this.shopMsg) text(c, this.shopMsg, W / 2, 226, { size: 7, align: 'center', color: '#7dffb0' });
    },
    drawTitle(c) {
      const t = this.t;
      // logo
      if (G.IMG && G.IMG.logo) {
        const L = G.IMG.logo, lw = 220, lh = lw * L.height / L.width;
        c.drawImage(L, W / 2 - lw / 2, 40 - lh / 2 + Math.sin(t * 2) * 2, lw, lh);
        return this.drawTitleMenu(c);
      }
      const word = 'THUNKLINGS';
      c.font = FONT(34, 900); c.textBaseline = 'top'; c.textAlign = 'left';
      const total = c.measureText(word).width;
      let x = W / 2 - total / 2;
      for (let i = 0; i < word.length; i++) {
        const ch = word[i], w = c.measureText(ch).width;
        const y = 34 + Math.sin(t * 3 + i * 0.6) * 3;
        c.lineWidth = 6; c.strokeStyle = '#120a1c'; c.lineJoin = 'round'; c.strokeText(ch, x, y);
        const g = c.createLinearGradient(0, y, 0, y + 34);
        g.addColorStop(0, '#ffe08a'); g.addColorStop(0.55, '#ffb347'); g.addColorStop(1, '#d8602a');
        c.fillStyle = g; c.fillText(ch, x, y);
        x += w;
      }
      this.drawTitleMenu(c);
    },
    drawTitleMenu(c) {
      const t = this.t;
      text(c, 'BONK  ·  KICK  ·  SURVIVE THE HOLLOW', W / 2, 74, { size: 7, align: 'center', color: '#b9a6c9' });
      const opts = ['1 PLAYER', '2 PLAYERS (CO-OP)', `DIFFICULTY: < ${this.diff.label} >`, 'HOW TO PLAY'];
      opts.forEach((o, i) => {
        const sel = i === this.menuIdx;
        text(c, sel ? `▶ ${o} ◀` : o, W / 2, 104 + i * 15, { size: sel ? 10 : 8, align: 'center', color: sel ? '#ffd166' : '#cfc3e8' });
      });
      text(c, `HI ${this.hiscore}`, W / 2, 168, { size: 7, align: 'center', color: '#7dffb0' });
      text(c, 'P1: A/D move · W/SPACE jump      P2: ARROWS · UP jump      Gamepads supported', W / 2, 256, { size: 5.5, align: 'center', color: '#8a7caa', outline: false });
    },
    drawHelp(c) {
      this.dim(c, 0.75);
      const L = [
        ['HOW TO PLAY', '#ffd166'],
        ['Critters crawl out of the top burrows and work their way down.', ''],
        ["You can't stomp them. Jump into the ledge UNDER a critter to bonk it.", ''],
        ['Bonked critters flip over. Touch them to KICK them away.', ''],
        ['Wait too long and they wake up angrier and faster.', ''],
        ['Kicked critters smash others: chain kicks for x2, x4, x8 points.', ''],
        ['Bonk the QUAKE STONE (center) to flip every grounded critter. 3 uses.', ''],
        ['Collect glimmers. Spend them in the shop after bonus waves.', ''],
        ['Gems: blue SHIELD · green SWIFT · purple MEGA BONK · orange QUAKE', ''],
        ['The left and right edges wrap around.', ''],
        ['Survive 11 waves, then topple GORGEMAW, the Hollow King.', '#ff8fb0'],
        ['', ''],
        ['PRESS JUMP TO GO BACK', '#b9a6c9'],
      ];
      L.forEach(([s, col], i) => text(c, s, W / 2, 28 + i * 16, { size: i === 0 ? 12 : 7, align: 'center', color: col || '#e9ddff' }));
    },
  });

  // help screen input lives here to keep updateTitle tidy
  const origUpdate = Game.update.bind(Game);
  Game.update = function (dt) {
    if (this.state === 'help') {
      G.Input.poll();
      this.t += dt;
      const m = G.Input.menu();
      if (m.confirm || m.back) { this.state = 'title'; G.Audio.sfx.select(); }
      G.Input.endFrame();
      return;
    }
    origUpdate(dt);
  };
})();
