// The run: courses, the belly, the menu of critters, gifts, scoring and the state machine.
//   state: title (attract mode plays itself) | play | over | won
//   phase (while playing): eat -> full -> burp -> gift -> eat ... -> end
// Presentation layers read this object and listen to G.emit(name, data).
(function () {
  const G = window.G;
  const S = G.SKIN, K = G.KING;
  const emit = (n, d) => G.emit(n, d);
  const clamp = G.clamp;
  const none = { left: false, right: false, down: false, downPressed: false, jump: false, jumpPressed: false };

  const Game = (G.Game = {
    state: 'title', phase: 'eat', t: 0, paused: false, menu: 0,
    nPlayers: 1, players: [], critters: [], rocks: [], king: null,
    course: 0, endless: 0, def: G.COURSES[0], belly: 0.45, hearts: 4, score: 0, gifts: {}, offers: [],
    phaseT: 0, courseT: 0, stop: 0, slow: 0, spawnT: 0, spawned: 0, side: 0, hint: null, stats: {}, best: 0,
    hi: +G.store.get('thunk_feast_hi', 0) || 0, beaten: G.store.get('thunk_feast_won') === '1', newBest: false,

    init() { this.toTitle(); },

    // ------------------------------------------------------------------ flow
    reset(n) {
      G.Drum.reset();
      this.nPlayers = n; this.critters = []; this.rocks = []; this.offers = []; this.gifts = {};
      this.players = Array.from({ length: n }, (_, i) => new G.Player(i, i ? 300 : 132));
      this.king = new G.King();
      this.score = 0; this.newBest = false; this.stop = 0; this.slow = 0; this.endless = 0; this.paused = false;
      this.stats = { thunks: 0, eaten: 0, chain: 0, swallowed: 0, rampages: 0, time: 0 };
      emit('reset', {});
    },
    toTitle() {
      this.reset(1);
      this.state = 'title'; this.menu = 0; this.hearts = 9;
      this.king.level = 4; this.king.shownH = this.king.h;
      this.course = 1; this.def = { name: '', pool: { grub: 3, blob: 2, mole: 1 }, goal: 60, drain: 0, pop: 6, every: 1.2 };
      this.belly = 0.6; this.phase = 'eat'; this.courseT = 0; this.spawnT = 0.2; this.spawned = 0; this.hint = null;
      G.Audio.music('title');
    },
    newRun(n) {
      this.reset(n);
      this.state = 'play'; this.hearts = n === 1 ? G.HEARTS.solo : G.HEARTS.duo;
      this.hint = { step: 0, t: 0 };
      this.startCourse(0);
    },
    startCourse(i) {
      this.course = i;
      const last = G.COURSES.length - 1;
      if (i > last) { // endless: the feast again, bigger every time
        this.endless = i - last;
        const f = G.COURSES[last];
        this.def = Object.assign({}, f, { name: 'SECONDS' + (this.endless > 1 ? ' x' + this.endless : ''), sub: 'He could always eat', goal: f.goal + 8 * this.endless, drain: f.drain + 0.0015 * this.endless, start: 0.4 });
      } else this.def = G.COURSES[i];
      if (this.nPlayers > 1) this.def = Object.assign({}, this.def, { goal: Math.round(this.def.goal * 1.35), pop: this.def.pop + 1 }); // more hands, more mouths
      this.phase = 'eat'; this.phaseT = 0; this.courseT = 0; this.belly = this.def.start === undefined ? 0.45 : this.def.start; this.spawnT = 0.5; this.spawned = 0; this.offers = [];
      const k = this.king;
      k.level = Math.min(9, i); k.hangry = false; k.set('idle'); k.actT = 4; k.homeX = clamp(k.x, 136, G.W - 136); k.craving = null; this.cravT = 6;
      for (const p of this.players) { p.bubble = !!this.gifts.bubble; p.lock = 0; }
      G.Audio.music(this.def.finale || this.endless ? 'feast' : 'play');
      emit('course', { i, def: this.def });
    },
    fullBelly() {
      const k = this.king;
      this.belly = 1; this.phase = 'full'; this.phaseT = 0; k.hangry = false; k.leap = null; k.grounded = true; k.frozen = 0; k.set('full'); k.craving = null;
      if (k.tongue) { for (const e of k.tongue.caught) if (e.isPlayer) this.free(e); else e.dead = true; k.tongue = null; }
      if (k.meal && k.meal.who) this.free(k.meal.who);
      k.meal = null;
      for (const p of this.players) { p.lock = 0; if (p.holder) p.holder.release(this, false); }
      this.addScore(500 + 250 * this.course);
      G.Audio.music(null);
      emit('full', { king: k });
    },
    free(p) { Object.assign(p, { state: 'tumble', tumble: 0.4, vy: -200, vx: 90, grounded: false, invuln: 1.5, lock: 0 }); },
    burp() {
      const k = this.king;
      this.phase = 'burp'; this.phaseT = 0; k.set('burp'); k.sx = 1.3; k.sy = 0.8;
      for (const e of this.critters) { if (e.dead) continue; const d = e.x < k.x ? -1 : 1; if (e.held) e.release(this, false); e.set('blown'); e.vx = d * (190 + Math.random() * 160); e.vy = -190 - Math.random() * 190; e.spin = d * 11; }
      for (const r of this.rocks) r.dead = true;
      G.Drum.thunk(k.x, 9, { kind: 'rock', reach: 320 });
      for (const p of this.players) p.invuln = Math.max(p.invuln, 1);
      emit('burp', { king: k });
    },
    offerGifts() {
      this.phase = 'gift'; this.phaseT = 0; this.king.set('idle');
      const ids = Object.keys(G.GIFTS).filter((id) => (id === 'heart' ? this.hearts < G.HEARTS.max : (this.gifts[id] || 0) < G.GIFTS[id].max));
      const pick = [];
      if (this.hearts <= 2) pick.push('heart');
      while (pick.length < 3 && ids.some((i) => !pick.includes(i))) { const id = ids[(Math.random() * ids.length) | 0]; if (!pick.includes(id)) pick.push(id); }
      if (!pick.length) { this.offers = []; this.phase = 'next'; return; } // he has nothing left to give
      const m = this.king.mouth;
      // one by each log and one in front of his nose. They sink slowly, so nobody is ever stuck here
      this.offers = pick.map((id, i) => ({ id, x: m.x, y: m.y, tx: [62, G.W / 2, G.W - 62][i], ty: 116, t: 0, popped: false }));
      emit('gifts', { offers: this.offers });
    },
    takeGift(o, p) {
      if (o.id === 'heart') this.hearts = Math.min(G.HEARTS.max, this.hearts + 1); else this.gifts[o.id] = (this.gifts[o.id] || 0) + 1;
      o.taken = true;
      for (const q of this.offers) q.popped = true;
      this.phase = 'next'; this.phaseT = 0;
      emit('gift', { offer: o, player: p, gift: G.GIFTS[o.id] });
    },
    gameOver() {
      this.state = 'over'; this.phase = 'over'; this.phaseT = 0; this.saveHi(); G.Audio.music(null);
      emit('over', {});
    },
    win() {
      this.state = 'won'; this.phaseT = 0; this.beaten = true; G.store.set('thunk_feast_won', '1'); this.saveHi();
      emit('won', {});
    },
    saveHi() { if (this.score > this.hi) { this.hi = this.score; this.newBest = true; G.store.set('thunk_feast_hi', this.hi); } },
    rank() {
      const s = this.score, r = G.RANKS;
      for (const [name, min] of r) if (s >= min) return name;
      return r[r.length - 1][0];
    },

    // ------------------------------------------------------------------ rules
    addScore(n) { this.score += Math.round(n); },
    halt(t) { this.stop = Math.max(this.stop, t); },
    nearestPlayer(x, max = 1e9) {
      let b = null, bd = max;
      for (const p of this.players) if (p.active) { const d = Math.abs(p.x - x); if (d < bd) { bd = d; b = p; } }
      return b;
    },
    // toss everything standing within r of x straight up
    tossNear(x, r, a, by) {
      for (const e of this.critters.slice()) {
        if (e.dead || Math.abs(e.x - x) > r) continue;
        if (e.state === 'walk' || e.state === 'dazed' || e.state === 'enter' || (e.type === 'wisp' && e.state === 'hop' && S.y - e.y < 24)) {
          if (a >= G.WAVE.toss * e.weight || e.type === 'wisp') e.toss(a, 0, this, by);
        }
      }
    },
    onThunk(p, a) {
      this.stats.thunks++;
      this.tossNear(p.x, 12, a * 1.08, p);
      if (this.hint && this.hint.step === 0) { this.hint.step = 1; this.hint.t = 0; }
      this.halt(a > 14 ? 0.05 : 0.025);
    },
    onClap(x, a, p, q) {
      const by = p.owner || q.owner;
      this.tossNear(x, 20, Math.min(22, a), by);
      for (const w of this.players) if (w.grounded && !w.perch && Math.abs(w.x - x) < 14 && w !== p.owner && w !== q.owner) w.bop(this, 0, a, 'wave');
      emit('clap', { x, a });
    },
    split(e, a, dir, by) {
      e.dead = true;
      for (const s of [-1, 1]) {
        const m = new G.Critter('mini', e.x + s * 4, s);
        m.y = e.y - 2; m.t = 1; this.critters.push(m);
        m.toss(a * 0.86, dir, this, by); m.vx += s * 26;
      }
      emit('split', { critter: e });
    },
    snuff(e, by) {
      if (e.dead) return;
      e.dead = true;
      if (by && by.isPlayer) this.addScore(150);
      emit('snuff', { critter: e, by });
    },
    // the tongue came home with something on it
    fed(items) {
      const n = items.length, k = this.king;
      if (!n) return;
      let food = 0, pts = 0, spicy = 0, cold = 0, craved = false;
      for (const e of items) {
        if (e.type === 'wisp') { spicy++; food += e.def.food; continue; }
        const yum = k.craving === e.type || (k.craving === 'blob' && e.type === 'mini');
        food += e.def.food * (yum ? 2 : 1); pts += e.def.food * 100 * (yum ? 2 : 1); craved = craved || yum;
        if (e.type === 'rime') cold++;
      }
      if (food > 0) food *= 1 + 0.16 * (n - 1); // a mouthful is worth more than a nibble
      const was = k.hangry;
      this.belly = clamp(this.belly + food / this.def.goal, 0, 1);
      if (this.belly > 0.95) this.belly = 1; // if it looks full, it is full
      pts = Math.round((pts * n) / 10) * 10; this.addScore(pts);
      this.stats.eaten += n; this.stats.chain = Math.max(this.stats.chain, n);
      if (craved) { k.craving = null; this.cravT = 9; }
      if (k.hangry && this.belly >= K.hungry) { k.hangry = false; k.actT = 4; }
      if (this.hint && this.hint.step === 1) { this.hint.step = 2; this.hint.t = 0; }
      this.halt(0.04 + 0.02 * Math.min(4, n));
      emit('gulp', { king: k, n, pts, items, craved, spicy, cold, calmed: was && !k.hangry });
      if (spicy) { // HOT HOT HOT
        k.actT = 0.35; k.spiced = 1.6; emit('spicy', { king: k });
        if (!k.leap && k.grounded) k.startLeap(k.x + k.dir * 60, this);
      }
      if (cold) { k.frozen = 2.4; emit('brainfreeze', { king: k }); }
      if (this.state === 'title') this.belly = 0.6;
      else if (this.belly >= 1) this.fullBelly();
    },
    spatOut(p) {
      this.stats.swallowed++;
      if (this.state === 'play') this.hearts--;
      emit('spat', { player: p, king: this.king, last: this.hearts <= 0 });
      if (this.hearts <= 0 && this.state === 'play') { p.out = true; p.outT = this.t; p.outDir = this.king.dir; this.phase = 'lost'; this.phaseT = 0; this.slow = 0.8; }
    },
    shakeCeiling() {
      const n = this.course >= 5 ? 2 : 1;
      for (let i = 0; i < n && this.rocks.length < 4; i++) {
        const p = i === 0 ? this.nearestPlayer(this.king.x) : null;
        const x = clamp(p ? p.x + (Math.random() - 0.5) * 60 : 60 + Math.random() * (G.W - 120), S.x0 + 16, S.x1 - 16);
        if (this.rocks.every((r) => Math.abs(r.x - x) > 34)) this.rocks.push(new G.Rock(x));
      }
    },

    // ------------------------------------------------------------------ the kitchen
    spawn() {
      const d = this.def, count = (t) => this.critters.reduce((s, e) => s + (e.type === t && !e.dead ? 1 : 0), 0);
      let type = null;
      if (d.add && this.spawned < 2) type = d.add;
      else {
        const opts = Object.keys(d.pool).filter((t) => !d.cap || !d.cap[t] || count(t) < d.cap[t]);
        let sum = 0; for (const t of opts) sum += d.pool[t];
        let r = Math.random() * sum;
        for (const t of opts) { r -= d.pool[t]; if (r <= 0) { type = t; break; } }
        type = type || opts[0];
      }
      const right = this.side++ % 2 === 1;
      const x = type === 'bat' ? 80 + Math.random() * (G.W - 160) : right ? S.x1 - 2 : S.x0 + 2;
      const e = new G.Critter(type, x, right ? -1 : 1);
      this.critters.push(e); this.spawned++;
      emit('spawn', { critter: e });
    },
    kitchen(dt) {
      const d = this.def, alive = this.critters.reduce((s, e) => s + (e.dead ? 0 : e.type === 'mini' ? 0.5 : 1), 0);
      this.spawnT -= dt;
      if (this.spawnT <= 0 && alive < d.pop) { this.spawn(); this.spawnT = this.spawned < 4 ? 0.55 : d.every * (this.king.hangry ? 0.7 : 1) * (this.nPlayers > 1 ? 0.75 : 1); }
      // cravings: one critter on his mind, worth double
      if (this.course > 0 && this.state === 'play' && !this.king.craving && (this.cravT -= dt) <= 0) {
        const c = this.critters.filter((e) => !e.dead && e.type !== 'wisp' && e.type !== 'bat');
        if (c.length) { const e = c[(Math.random() * c.length) | 0]; this.king.craving = e.type === 'mini' ? 'blob' : e.type; emit('craving', { type: this.king.craving }); } else this.cravT = 1;
      }
    },

    // ------------------------------------------------------------------ update
    update(dt) {
      G.Input.poll();
      this.t += dt;
      const m = G.Input.menu();
      if (G.Input.key('KeyM')) { const mu = G.Audio.toggleMute(); emit('mute', { muted: mu }); }
      // a press that worked a menu is spent: it doesn't also make somebody jump
      if (!this.menus(m) && !this.paused) this.step(dt);
      G.Input.endFrame();
    },
    menus(m) {
      if (this.state === 'title') return this.title(m);
      if (this.state === 'play') {
        // any tap or click resumes: phones have no Esc, and clicking is how you come back to a window
        if (this.paused ? m.pause || m.tap || m.click !== null : m.pause && this.phase !== 'lost') { this.paused = !this.paused; emit('pause', { on: this.paused }); return true; }
        if (this.paused && G.Input.key('KeyQ')) { this.saveHi(); this.toTitle(); return true; }
        return false;
      }
      if (this.phaseT <= 0.8) return false;
      if (m.back) { this.toTitle(); return true; }
      if (!m.confirm && !m.jump) return false;
      if (this.state === 'won') { this.state = 'play'; this.offerGifts(); this.king.set('idle'); this.king.level = 9; emit('seconds', {}); } else this.newRun(this.nPlayers);
      return true;
    },
    title(m) {
      if (m.up || m.down || m.left || m.right) { this.menu = 1 - this.menu; emit('select', {}); }
      if (m.click !== null) this.menu = m.click > 0.5 ? 1 : 0;
      if (m.tap) this.menu = 0;
      if (!m.confirm && !m.tap && m.click === null) return false;
      this.newRun(this.menu + 1);
      return true;
    },

    // a player's controls. Presses made during hit-stop are kept for the first live step, so none get eaten
    hands(p, i, solo) {
      const q = G.Input.player(i, solo);
      if (p.late) { q.jumpPressed = q.jumpPressed || p.late.jump; q.downPressed = q.downPressed || p.late.down; p.late = null; }
      return q;
    },
    keepPresses() {
      this.players.forEach((p, i) => {
        const q = G.Input.player(i, this.nPlayers === 1), was = p.late || {};
        if (q.jumpPressed || q.downPressed) p.late = { jump: q.jumpPressed || !!was.jump, down: q.downPressed || !!was.down };
      });
    },

    step(dt) {
      if (this.stop > 0) { this.stop = Math.max(0, this.stop - dt); this.keepPresses(); emit('frozen', { dt }); return; }
      if (this.slow > 0) { this.slow = Math.max(0, this.slow - dt); dt *= 0.45; }
      this.phaseT += dt;
      if (this.state === 'play') { this.courseT += dt; this.stats.time += dt; if (this.hint) { this.hint.t += dt; if (this.hint.step === 2 && this.hint.t > 3.6) { this.hint.step = 3; this.hint.t = 0; } } }
      const k = this.king, solo = this.nPlayers === 1;
      const watching = this.state === 'title' || this.state === 'won';
      for (const q of G.PERCHES) { q.v = (q.v || 0) + ((q.kick || 0) * 60 - (q.dip || 0) * 260 - (q.v || 0) * 9) * dt; q.kick = 0; if (!q.dip) q.dip = 0; q.dip += q.v * dt; }
      G.Drum.update(dt);
      this.players.forEach((p, i) => p.update(dt, watching ? (this.state === 'title' ? G.Bot.think(p, this, dt) : none) : this.bot ? G.Bot.think(p, this, dt) : this.hands(p, i, solo), this));
      for (const e of this.critters.slice()) if (!e.dead) e.update(dt, this);
      for (const r of this.rocks) r.update(dt, this);
      k.update(dt, this);
      this.critters = this.critters.filter((e) => !e.dead);
      this.rocks = this.rocks.filter((r) => !r.dead);

      switch (this.phase) {
        case 'eat': {
          if (this.state !== 'over') this.kitchen(dt);
          if (this.state !== 'play') break;
          if (!k.hangry && k.frozen <= 0 && !k.tongue && !k.meal && this.courseT > 2.5) this.belly = Math.max(0, this.belly - this.def.drain * dt);
          if (this.belly <= 0 && !k.hangry && this.courseT > (this.def.finale ? 3.2 : 1.6)) { k.hangry = true; k.actT = 0.9; this.stats.rampages++; emit('hangry', { king: k }); }
          break;
        }
        case 'full': if (this.phaseT > 0.95) this.burp(); break;
        case 'burp':
          if (this.phaseT > 1.35) {
            if (this.def.finale && !this.endless) { this.phase = 'end'; this.phaseT = 0; k.set('sleep'); emit('sleep', { king: k }); } else { k.level = Math.min(9, this.course + 1); k.sx = 0.85; k.sy = 1.2; emit('grow', { king: k }); this.offerGifts(); }
          }
          break;
        case 'gift':
          for (const o of this.offers) { o.t += dt; const e = Math.min(1, o.t / 0.7), s = 1 - Math.pow(1 - e, 3); o.px = this.king.mouth.x + (o.tx - this.king.mouth.x) * s; o.py = this.king.mouth.y + (o.ty - this.king.mouth.y) * s + Math.sin(o.t * 2.2) * 2.5 * s + G.clamp((o.t - 4) * 4, 0, 40); }
          for (const p of this.players) for (const o of this.offers) if (this.phase === 'gift' && o.t > 0.75 && p.active && Math.hypot(p.x - o.px, p.y - 11 - o.py) < 27) this.takeGift(o, p);
          break;
        case 'next': if (this.phaseT > 1.1) this.startCourse(this.course + 1); break;
        case 'lost': if (this.phaseT > 1.1) this.gameOver(); break;
        case 'end': if (this.phaseT > 3.2 && this.state === 'play') this.win(); break;
      }
    },
  });
  G.RANKS = [['LEGENDARY', 150000], ['ROYAL CHEF', 118000], ['HEAD DRUMMER', 85000], ['LINE COOK', 40000], ['SNACK', 0]];
  return Game;
})();
