// Thunklings, critters and falling rocks. Actors use x = centre, y = feet.
//
// The one rule of the game: nothing here hurts a thunkling. Hazards only knock you into the air,
// and anything in the air is food.
(function () {
  const G = window.G;
  const S = G.SKIN, V = G.WAVE, P = G.PLAYER;
  const D = () => G.Drum;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const approach = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));
  const sign = (v) => (v < 0 ? -1 : 1);
  const L = S.x0 + 6, R = S.x1 - 6, PL = S.x0 + 21, PR = S.x1 - 21; // thunklings stay clear of the logs, where you can see them
  G.clamp = clamp;

  // ------------------------------------------------------------------ Thunkling
  class Player {
    constructor(idx, x) {
      Object.assign(this, { idx, w: P.w, h: P.h, isPlayer: true, out: false, invuln: 0, guard: 0, bubble: false, pump: 0 });
      this.place(x);
    }
    place(x) {
      Object.assign(this, {
        x, y: S.y, vx: 0, vy: 0, state: 'ok', t: 0, facing: this.idx ? -1 : 1, grounded: true, perch: null,
        coyote: 0, buffer: 0, cut: true, airT: 0, lock: 0, tumble: 0, eager: false, crest: 0, brace: false, rot: 0,
        sx: 1, sy: 1, stride: 0, slamY: 0, holder: null, inReach: false,
      });
    }
    get airborne() { return !this.out && !this.grounded && (this.state === 'ok' || this.state === 'tumble' || this.state === 'slam' || this.state === 'grabbed'); }
    get active() { return !this.out && this.state !== 'caught'; }
    // power (wave amplitude) a dive from height y would land with right now
    ampFrom(y) {
      const k = clamp((S.y - y - 6) / P.fullDrop, 0, 1);
      return (P.ampMin + (P.ampMax - P.ampMin) * k) * (1 + 0.16 * (G.Game.gifts.skull || 0));
    }

    update(dt, inp, g) {
      if (this.out) return;
      this.t += dt;
      this.invuln = Math.max(0, this.invuln - dt);
      if (this.grounded) this.guard = Math.max(0, this.guard - dt); // a moment to find your feet between bops
      this.crest = Math.max(0, this.crest - dt);
      this.sx += (1 - this.sx) * Math.min(1, dt * 13);
      this.sy += (1 - this.sy) * Math.min(1, dt * 13);
      if (this.state === 'caught') return; // the king owns our position now
      if (this.state === 'grabbed' && (!this.holder || this.holder.held !== this)) { this.state = 'ok'; this.holder = null; } // whoever had us is gone
      if (this.state === 'grabbed') { if (inp.jumpPressed || inp.downPressed) this.holder && this.holder.release(g, true); return; }

      this.brace = this.grounded && !this.perch && inp.down && this.state === 'ok';
      const run = P.run * (1 + 0.16 * (g.gifts.feet || 0));
      let dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      if (this.brace) dir = 0;

      if (this.state === 'slam') { this.slam(dt, g); return; }
      if (this.state === 'stuck') {
        // head in the ground, legs in the air. Jump now (or hold it) to spring off your own recoil.
        this.y = D().y(this.x);
        if (inp.jumpPressed) this.buffer = 1;
        if (this.t >= P.stuck) {
          if (inp.jump || this.buffer > 0) this.rebound(g);
          else { this.state = 'ok'; this.grounded = true; this.sx = 0.8; this.sy = 1.2; this.pump = 0; }
          this.buffer = 0;
        }
        return;
      }

      if (this.state === 'tumble') {
        this.tumble -= dt;
        if (inp.jumpPressed || inp.downPressed) this.eager = true; // you can't dive while spinning, but you can already want to
        if (this.tumble <= 0) { this.state = 'ok'; this.rot = 0; } else { this.rot += dt * 11 * sign(this.vx || 1); dir *= 0.35; }
      }
      if (dir) this.facing = sign(dir);
      const acc = this.grounded ? (dir ? (this.vx * dir < 0 ? P.decel : P.accel) : P.decel) : P.airAccel * (dir ? 1 : 0.35);
      this.vx = approach(this.vx, dir * run, acc * dt);

      // --- in the air
      if (!this.grounded) {
        this.airT += dt; this.coyote -= dt;
        const wantSlam = this.eager || inp.downPressed || (inp.jumpPressed && this.coyote <= 0);
        if (this.state === 'ok' && wantSlam && this.airT > 0.05) { this.startSlam(g); return; }
        if (inp.jumpPressed && this.coyote > 0 && this.state === 'ok') { this.jump(g); return; }
        if (!inp.jump && this.vy < 0 && !this.cut) { this.vy *= P.jumpCut; this.cut = true; }
        const py = this.y;
        this.vy = Math.min(this.vy + P.grav * dt, P.maxFall);
        this.x = clamp(this.x + this.vx * dt, PL, PR);
        this.y += this.vy * dt;
        if (this.vy > 0) {
          if (g.king && g.king.tryBounce(this, py, g)) return;
          for (const q of G.PERCHES) if (Math.abs(this.x - q.x) < q.w / 2 + 3 && py <= q.y + (q.dip || 0) + 1 && this.y >= q.y + (q.dip || 0)) { this.land(g, q); return; }
          if (this.y >= D().y(this.x)) this.land(g, null);
        }
        return;
      }

      // --- on something
      this.coyote = P.coyote; this.airT = 0; this.pump = Math.max(0, this.pump - dt * 4);
      this.x = clamp(this.x + this.vx * dt, PL, PR);
      this.stride += Math.abs(this.vx) * dt;
      if (this.perch) {
        const q = this.perch;
        if (Math.abs(this.x - q.x) > q.w / 2 + 4) { this.grounded = false; this.perch = null; this.vy = 0; return; }
        this.y = q.y + (q.dip || 0);
        if (inp.downPressed) { this.grounded = false; this.perch = null; this.startSlam(g); return; } // dive off
      } else {
        this.y = D().y(this.x);
        D().crossing(this.x, this, (p, a) => this.onWave(p, a, g));
        if (!this.grounded) return;
      }
      if (inp.jumpPressed) this.buffer = P.buffer; else this.buffer -= dt;
      if (this.buffer > 0) this.jump(g);
    }

    jump(g) {
      const boost = this.crest > 0 ? 1 + Math.min(0.3, this.crestA * 0.024) : 1;
      this.vy = P.jumpV * (1 + 0.09 * (g.gifts.spring || 0)) * boost;
      this.grounded = false; this.perch = null; this.buffer = 0; this.coyote = 0; this.cut = false; this.airT = 0;
      this.sx = 0.72; this.sy = 1.32;
      G.emit('jump', { player: this, boost: boost > 1.02 });
    }
    // held or tapped jump while the head is still ringing: a higher hop, so the next dive hits harder
    rebound(g) {
      this.state = 'ok'; this.pump = Math.min(3, this.pump + 1);
      const k = clamp(this.lastAmp / P.ampMax, 0, 1.2);
      this.vy = P.jumpV * (1.06 + 0.24 * k) * (1 + 0.09 * (g.gifts.spring || 0));
      this.grounded = false; this.cut = false; this.coyote = 0; this.airT = 0; this.rot = 0;
      this.sx = 0.66; this.sy = 1.4;
      G.emit('rebound', { player: this });
    }
    startSlam(g) {
      this.state = 'slam'; this.eager = false; this.t = 0; this.slamY = this.y; this.vx *= 0.25; this.vy = -46; this.rot = 0;
      this.sx = 1.15; this.sy = 0.88;
      G.emit('slamStart', { player: this });
    }
    slam(dt, g) {
      this.airT += dt;
      this.x = clamp(this.x + this.vx * dt, PL, PR);
      if (this.t < P.hang) { this.y += this.vy * dt; this.slamY = Math.min(this.slamY, this.y); return; }
      const py = this.y;
      this.vx = 0; this.vy = P.slamV; this.y += this.vy * dt; this.sx = 0.8; this.sy = 1.25;
      if (g.king && g.king.tryBounce(this, py, g)) return;
      const gy = D().y(this.x);
      if (this.y < gy) return;
      const a = this.ampFrom(this.slamY);
      this.y = gy; this.vy = 0; this.lastAmp = a; this.state = 'stuck'; this.t = 0; this.grounded = true; this.perch = null;
      this.lock = 0; this.sx = 1.5; this.sy = 0.6;
      D().thunk(this.x, a, { owner: this });
      if (g.gifts.after) D().thunkLater(0.34, this.x, a * 0.62, { owner: this, aftershock: true });
      g.onThunk(this, a);
    }
    land(g, perch) {
      const v = this.vy;
      this.vy = 0; this.grounded = true; this.perch = perch; this.cut = true; this.lock = 0; this.eager = false;
      if (this.state === 'tumble') { this.state = 'ok'; this.rot = 0; this.tumble = 0; }
      const k = clamp(v / 420, 0, 1);
      this.sx = 1 + 0.36 * k; this.sy = 1 - 0.32 * k;
      if (perch) { perch.kick = 2 + 4 * k; this.y = perch.y; } else { this.y = D().y(this.x); D().dent(this.x, 2 + 4 * k); }
      G.emit('land', { player: this, k, perch });
    }
    onWave(p, a, g) {
      if (p.owner === this) { this.crest = 0.13; this.crestA = a; return; } // your own wave: a springboard
      if (a < V.bop) { this.crest = 0.12; this.crestA = a; return; }
      if (this.brace || this.invuln > 0) { G.emit('braced', { player: this }); return; }
      this.bop(g, p.dir, a, p.kind === 'king' ? 'king' : 'wave');
    }
    // knocked into the air. The only bad thing that can happen to you... until the tongue comes out.
    bop(g, dir, a, by) {
      if (this.out || this.state === 'caught' || this.state === 'grabbed' || this.state === 'stuck' || this.invuln > 0 || this.guard > 0) return false;
      this.state = 'tumble'; this.tumble = 0.34; this.eager = false; this.guard = 0.7; this.grounded = false; this.perch = null; this.airT = 0; this.cut = true;
      this.vy = -(218 + 8 * Math.min(18, a)); this.vx = dir * 74; this.facing = -dir || 1;
      G.emit('bop', { player: this, by });
      return true;
    }
  }

  // ------------------------------------------------------------------ Critters
  class Critter {
    constructor(type, x, dir) {
      const d = G.CRITTERS[type];
      Object.assign(this, {
        type, def: d, w: d.w, h: d.h, x, y: S.y, vx: 0, vy: 0, dir, state: 'enter', t: 0, anim: Math.random() * 6,
        dazeT: 0, airT: 0, rot: 0, spin: 0, dead: false, sx: 1, sy: 1, cool: 1.2 + Math.random(), home: 0, turnT: 1 + Math.random() * 3,
        by: null, combo: 0, soft: type !== 'quill', perchX: x, aim: null,
      });
      if (type === 'bat') { this.state = 'hang'; this.y = 38; this.cool = 1.6 + Math.random(); }
      if (type === 'sting') { this.state = 'fly'; this.y = S.y - 40; this.home = S.y - 40 - Math.random() * 10; }
    }
    set(s) { this.state = s; this.t = 0; }
    // in the air and on the menu
    get edible() {
      if (this.dead) return false;
      if (this.state === 'air') return this.soft;
      return this.state === 'fly' || this.state === 'dive' || this.state === 'carry' || this.state === 'flee' || (this.type === 'wisp' && this.state === 'hop' && this.t > 0.08);
    }
    get weight() { return this.def.weight; }

    update(dt, g) {
      this.t += dt; this.anim += dt;
      this.sx += (1 - this.sx) * Math.min(1, dt * 11);
      this.sy += (1 - this.sy) * Math.min(1, dt * 11);
      switch (this.state) {
        case 'enter': case 'walk': this.walk(dt, g); break;
        case 'air': this.air(dt, g); break;
        case 'dazed':
          this.y = D().y(this.x); this.dazeT -= dt;
          D().crossing(this.x, this, (p, a) => this.onWave(p, a, g));
          if (this.state === 'dazed' && this.dazeT <= 0) { this.set('walk'); this.soft = this.type !== 'quill'; this.sy = 1.3; this.dir = Math.random() < 0.5 ? -1 : 1; }
          break;
        case 'hop': this.hop(dt, g); break;
        case 'fly': case 'aim': case 'dive': case 'rise': this.sting(dt, g); break;
        case 'hang': case 'swoop': case 'carry': case 'flee': this.bat(dt, g); break;
        case 'blown': this.vy += 300 * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.rot += this.spin * dt; if (this.t > 1.6) this.dead = true; break;
        // 'caught': the tongue owns our position
      }
    }

    walk(dt, g) {
      const k = g.king, sp = this.def.speed * (this.state === 'enter' ? 1.5 : 1);
      this.x += this.dir * sp * dt;
      if (this.state === 'enter' && this.t > 0.9) this.set('walk');
      this.y = D().y(this.x);
      if (this.state === 'walk') {
        if (this.x < PL + 5) { this.x = Math.max(this.x, L + 8); this.dir = 1; }
        if (this.x > PR - 5) { this.x = Math.min(this.x, R - 8); this.dir = -1; }
        // nobody walks up to a hungry toad on purpose
        const near = k ? k.halfW + 26 : 0, dx = this.x - (k ? k.x : 0);
        if (k && Math.abs(dx) < near && dx * this.dir < 0) this.dir *= -1;
        this.turnT -= dt;
        if (this.turnT <= 0) { this.turnT = 2.5 + Math.random() * 4; // they loiter: mostly drifting in towards the smell of the king, sometimes thinking better of it
        if (k && Math.random() < 0.55) this.dir = -sign(dx); else if (Math.random() < 0.5) this.dir *= -1; }
        if (this.type === 'rime') D().freeze(this.x - this.dir * 4, 5, 6);
        if (this.type === 'wisp') { this.set('hop'); this.vy = -210; return; }
        if (this.type === 'quill') for (const p of g.players) if (p.grounded && !p.perch && p.state === 'ok' && Math.abs(p.x - this.x) < 13) { if (p.bop(g, sign(p.x - this.x), 7, 'quill')) { this.sx = 1.3; this.sy = 0.75; } }
      }
      D().crossing(this.x, this, (p, a) => this.onWave(p, a, g));
    }

    // a wave crest arrives under our feet
    onWave(p, a, g) {
      if (this.type === 'wisp') { if (a >= 3) g.snuff(this, p.owner); return; }
      if (a < V.toss * this.weight) {
        // too weak: a startled little jiggle, and they scuttle off the way the wave went
        this.sy = 0.78; this.sx = 1.2; if (this.state === 'walk') this.dir = p.dir;
        if (this.type === 'mole' && a > 3) G.emit('tooHeavy', { critter: this });
        return;
      }
      this.toss(a, p.dir, g, p.owner);
    }
    // power a, direction -1 / 0 / 1 (0 = straight up)
    toss(a, dir, g, by) {
      if (this.type === 'wisp') { g.snuff(this, by); return; }
      const w = 0.55 + 0.45 * this.weight, e = a / w;
      if (this.type === 'blob' && a >= 8.5) { g.split(this, a, dir, by); return; }
      if (this.type === 'quill') { this.soft = this.state === 'dazed'; if (!this.soft) { a *= 0.5; } }
      this.set('air'); this.airT = 0; this.by = by || null;
      const top = Math.sqrt(2 * (g.gifts.float ? 500 : 690) * Math.max(20, this.y - 30)); // never off the top of the screen
      this.vy = -Math.min(top, 118 + 13.5 * (this.type === 'quill' && !this.soft ? a : e));
      this.vx = dir * (30 + 5.4 * e) + (Math.random() - 0.5) * 14;
      this.spin = (dir || (Math.random() < 0.5 ? -1 : 1)) * (5 + Math.random() * 4);
      this.sx = 0.75; this.sy = 1.3;
      G.emit('toss', { critter: this, a, by });
    }
    air(dt, g) {
      this.airT += dt;
      const gr = g.gifts.float ? 500 : 690;
      this.vy += gr * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.rot += this.spin * dt;
      if (this.x < L + 8) { this.x = L + 8; this.vx = Math.abs(this.vx) * 0.6; }
      if (this.x > R - 8) { this.x = R - 8; this.vx = -Math.abs(this.vx) * 0.6; }
      const gy = D().y(this.x);
      if (this.vy > 0 && this.y >= gy) {
        this.y = gy; this.rot = 0; this.set('dazed');
        this.dazeT = this.type === 'quill' ? 4 : 2.1;
        this.sx = 1.4; this.sy = 0.62; D().dent(this.x, 2.5, 12);
        G.emit('plop', { critter: this });
      }
    }

    // --- Cinderwisp: always bouncing, so the king will eat it sooner or later. Snuff it first.
    hop(dt, g) {
      this.vy += 560 * dt; this.y += this.vy * dt; this.x += this.dir * this.def.speed * dt;
      if (this.x < L + 8 || this.x > R - 8) { this.x = clamp(this.x, L + 8, R - 8); this.dir *= -1; }
      const gy = D().y(this.x);
      if (gy - this.y < 24) D().crossing(this.x, this, (p, a) => { if (a >= 3) g.snuff(this, p.owner); });
      if (this.dead) return;
      if (this.vy > 0 && this.y >= gy) { this.y = gy; this.vy = -215; this.t = 0; this.sx = 1.3; this.sy = 0.7; D().dent(this.x, 1.6, 10); }
      for (const p of g.players) if (p.active && p.state !== 'grabbed' && Math.hypot(p.x - this.x, p.y - 10 - (this.y - 6)) < 13 && p.bop(g, sign(p.x - this.x), 6, 'wisp')) this.dir = -sign(p.x - this.x);
    }

    // --- Stingwing: already airborne. It hunts you, so walk it past the king.
    sting(dt, g) {
      const p = g.nearestPlayer(this.x);
      if (this.state === 'fly') {
        const tx = p ? p.x : G.W / 2, dx = tx - this.x;
        this.vx = approach(this.vx, sign(dx) * this.def.speed * (Math.abs(dx) > 40 ? 1.5 : 0.7), 120 * dt);
        this.dir = sign(this.vx);
        this.x = clamp(this.x + this.vx * dt, L, R);
        const ty = this.home + Math.sin(this.anim * 3.1) * 6;
        this.y += (ty - this.y) * Math.min(1, dt * 2.4);
        this.cool -= dt;
        if (p && this.cool <= 0 && Math.abs(dx) < 62 && p.state === 'ok') { this.set('aim'); this.aim = { x: p.x, y: p.y - 9 }; this.dir = sign(dx); G.emit('stingAim', { critter: this }); }
      } else if (this.state === 'aim') {
        if (p && this.t < 0.32) { this.aim.x = p.x; this.aim.y = p.y - 9; }
        if (this.t > 0.52) { const a = Math.atan2(this.aim.y - (this.y - 6), this.aim.x - this.x); this.vx = Math.cos(a) * 215; this.vy = Math.sin(a) * 215; this.set('dive'); }
      } else if (this.state === 'dive') {
        this.x = clamp(this.x + this.vx * dt, L, R); this.y += this.vy * dt;
        for (const q of g.players) if (q.active && q.state !== 'slam' && Math.hypot(q.x - this.x, q.y - 10 - (this.y - 6)) < 14 && q.bop(g, sign(this.vx), 8, 'sting')) { this.set('rise'); }
        if (this.t > 0.42 || this.y > D().y(this.x) - 3) this.set('rise');
      } else { // rise
        this.aim = null; this.y -= 70 * dt; if (this.y <= this.home) { this.set('fly'); this.cool = 1.7 + Math.random() * 1.3; this.vx = 0; }
      }
      // a thunkling diving through a stingwing knocks it flat
      for (const q of g.players) if (q.state === 'slam' && q.t > P.hang && Math.abs(q.x - this.x) < 15 && Math.abs(q.y - this.y) < 16) { this.aim = null; this.toss(6, 0, g, q); return; }
    }

    // --- Dangler: drops from the ceiling to carry a thunkling up to tongue height
    bat(dt, g) {
      if (this.state === 'hang') {
        this.cool -= dt;
        const p = g.nearestPlayer(this.x, 130);
        if (this.cool < 0.9 && p && p.state === 'ok') this.aim = { x: p.x, y: p.y - 12, k: clamp(1 - this.cool / 0.9, 0, 1) };
        else { this.aim = null; if (this.cool < 0.9) this.cool = 0.9; }
        if (this.cool <= 0 && this.aim) { const a = Math.atan2(this.aim.y - this.y, this.aim.x - this.x); this.vx = Math.cos(a) * 300; this.vy = Math.sin(a) * 300; this.dir = sign(this.vx); this.set('swoop'); G.emit('swoop', { critter: this }); }
      } else if (this.state === 'swoop') {
        this.x += this.vx * dt; this.y += this.vy * dt;
        for (const q of g.players) if (q.active && q.state === 'ok' && q.invuln <= 0 && Math.hypot(q.x - this.x, q.y - 14 - this.y) < 18) {
          this.held = q; q.state = 'grabbed'; q.holder = this; q.grounded = false; q.perch = null; q.lock = 0; q.vx = q.vy = 0; this.aim = null; this.set('carry'); G.emit('grab', { critter: this, player: q });
          return;
        }
        if (this.y > D().y(this.x) - 12 || this.t > 1.1 || this.x < L || this.x > R) { this.aim = null; this.set('flee'); }
      } else if (this.state === 'carry') {
        const q = this.held, k = g.king;
        this.dir = k ? sign(k.x - this.x) : 1;
        this.x = clamp(this.x + this.dir * 34 * dt, PL, PR);
        this.y = Math.max(90, this.y - 74 * dt) + Math.sin(this.anim * 16) * 0.25;
        q.x = this.x; q.y = this.y + 20; q.airT += dt; q.facing = this.dir;
        if (this.t > 2.8) this.release(g, false);
      } else { // flee: back up to a new roost
        const tx = clamp(this.perchX, 60, G.W - 60);
        this.x += clamp(tx - this.x, -90 * dt, 90 * dt); this.y -= 92 * dt; this.dir = sign(tx - this.x);
        if (this.y <= 38) { this.y = 38; this.set('hang'); this.cool = 2.4 + Math.random() * 1.4; this.perchX = 66 + Math.random() * (G.W - 132); }
      }
    }
    release(g, kicked) {
      const q = this.held; this.held = null;
      if (q) { q.state = 'ok'; q.holder = null; q.airT = 0; q.vy = -60; q.cut = true; q.coyote = 0; if (kicked) q.startSlam(g); }
      if (kicked) { this.toss(4, 0, g, q); G.emit('breakFree', { player: q, critter: this }); } else this.set('flee');
    }
  }

  // ------------------------------------------------------------------ Rocks shaken loose by a rampage
  class Rock {
    constructor(x) { Object.assign(this, { x, y: 38, vy: 0, t: 0, state: 'warn', warn: 0.95, dead: false, seed: (x * 13) | 0 }); }
    update(dt, g) {
      this.t += dt;
      if (this.state === 'warn') { if (this.t > this.warn) { this.state = 'fall'; this.t = 0; } return; }
      this.vy = Math.min(480, this.vy + 900 * dt); this.y += this.vy * dt;
      const gy = D().y(this.x);
      if (this.y + 16 < gy) return;
      this.dead = true;
      D().thunk(this.x, 8.5, { kind: 'rock' });
      g.tossNear(this.x, 11, 9, null);
      for (const p of g.players) if (p.grounded && !p.perch && Math.abs(p.x - this.x) < 13) p.bop(g, sign(p.x - this.x), 9, 'rock');
      G.emit('rockHit', { x: this.x, y: gy });
    }
  }

  G.Player = Player; G.Critter = Critter; G.Rock = Rock;
})();
