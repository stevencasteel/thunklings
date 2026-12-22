// Gorgemaw, the Hollow King. He is not the enemy. He is just very, very hungry.
//
// His tongue takes anything airborne in reach and leaps from catch to catch, so a crowd tossed in
// one thunk goes down in one lash. A thunkling who hangs in the air too long gets the same service.
// Let his belly run dry and he goes HANGRY: he hunts, and every landing is a tidal wave.
(function () {
  const G = window.G;
  const S = G.SKIN, K = G.KING;
  const sign = (v) => (v < 0 ? -1 : 1);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  class King {
    constructor(x = G.W / 2) {
      Object.assign(this, {
        x, y: S.y, vx: 0, dir: -1, level: 0, size: 0, state: 'idle', t: 0, grounded: true, anim: 0, actT: 3,
        tongue: null, leap: null, hangry: false, frozen: 0, meal: null, blink: 2, sx: 1, sy: 1, look: 0, spiced: 0,
        craving: null, homeX: x,
      });
      this.shownH = this.h;
    }
    set(s) { this.state = s; this.t = 0; }
    get h() { return K.baseH + K.growH * this.level; }
    get halfW() { return this.h * 0.56; }
    get reach() { return (K.baseR + K.growR * this.level) * (this.hangry ? 1.14 : 1); }
    get mouth() { return { x: this.x + this.dir * this.h * 0.34, y: this.y - this.h * 0.7 }; }
    get asleep() { return this.state === 'sleep' || this.state === 'burp' || this.state === 'full'; }
    get canLash() { return !this.tongue && !this.meal && this.frozen <= 0 && (this.state === 'idle' || this.state === 'walk' || this.state === 'windup'); }
    inReach(e) { const m = this.mouth, y = e.isPlayer ? e.y - 11 : e.y - e.h / 2; return Math.hypot(e.x - m.x, y - m.y) < this.reach; }

    update(dt, g) {
      this.t += dt; this.anim += dt;
      this.spatT = Math.max(0, (this.spatT || 0) - dt); this.spiced = Math.max(0, this.spiced - dt);
      this.shownH += (this.h - this.shownH) * Math.min(1, dt * 3.2);
      this.sx += (1 - this.sx) * Math.min(1, dt * 8);
      this.sy += (1 - this.sy) * Math.min(1, dt * 8);
      this.blink -= dt; if (this.blink < -0.13) this.blink = 1.5 + Math.random() * 3;
      G.Drum.sagX = this.x; G.Drum.sagW = this.h * 1.15;
      const sag = this.grounded ? 2.5 + this.level * 0.55 : 0;
      G.Drum.sagA += (sag - G.Drum.sagA) * Math.min(1, dt * (this.grounded ? 9 : 14));
      if (this.state !== 'leap') this.y = G.Drum.y(this.x);

      if (this.tongue) this.lash(dt, g);
      if (this.meal && !this.tongue) this.chew(dt, g);
      if (this.frozen > 0) {
        this.frozen -= dt;
        if (this.frozen <= 0) { this.sy = 1.2; this.sx = 0.85; G.emit('thaw', { king: this }); }
        if (this.state !== 'leap') { for (const p of g.players) p.lock = 0; return; }
      }
      this.watch(dt, g);

      switch (this.state) {
        case 'idle': case 'walk': this.idle(dt, g); break;
        case 'windup': {
          if (!this.tongue && !this.meal && this.spiced <= 0) this.dir = sign(this.leap.x1 - this.x) || this.dir;
          if (this.t >= this.leap.wind && !this.tongue && !this.meal) {
            this.leap.x0 = this.x; this.leap.y0 = this.y; this.grounded = false; this.set('leap'); this.sx = 0.8; this.sy = 1.25;
            G.emit('kingLeap', { king: this });
          }
          break;
        }
        case 'leap': {
          const l = this.leap, k = Math.min(1, this.t / l.dur);
          this.x = l.x0 + (l.x1 - l.x0) * k;
          this.y = l.y0 + (S.y - l.y0) * k - Math.sin(Math.PI * k) * l.arc;
          if (k >= 1) this.landed(g);
          break;
        }
        // 'full' | 'burp' | 'sleep' are driven by the course flow in game.js
      }
    }

    // -------------------------------------------------------------- where to sit, when to stomp
    idle(dt, g) {
      if (this.tongue || this.meal) { this.vx = 0; return; }
      this.actT -= dt;
      const goal = this.homeX, dx = goal - this.x, sp = 7 + this.level * 0.6;
      if (Math.abs(dx) > 2 && !this.hangry) { this.x += sign(dx) * sp * dt; if (this.state === 'idle') this.set('walk'); } else if (this.state === 'walk') this.set('idle');
      if (this.actT > 0 || g.phase !== 'eat') return;
      if (this.hangry) { // hunt
        const p = g.nearestPlayer(this.x);
        this.startLeap(p ? p.x + p.vx * 0.25 : G.W / 2, g);
      } else if (g.belly < K.hungry && g.course > 0) { // restless hops towards the food
        this.startLeap(this.x + (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 50), g);
      } else { // a lazy shuffle
        this.homeX = clamp(G.W / 2 + (Math.random() - 0.5) * (56 + this.level * 13), 110, G.W - 110);
        this.actT = 5 + Math.random() * 4;
      }
    }
    startLeap(x, g) {
      const x1 = clamp(x, S.x0 + this.halfW + 4, S.x1 - this.halfW - 4);
      this.leap = { x0: this.x, y0: this.y, x1, dur: 0.62, arc: this.hangry ? 62 : 34, wind: this.hangry ? K.windupHangry : K.windup };
      this.set('windup'); this.vx = 0;
      G.emit('kingWindup', { king: this, leap: this.leap });
    }
    landed(g) {
      const hot = this.hangry;
      this.x = this.leap.x1; this.homeX = this.x; this.leap = null; this.grounded = true; this.y = S.y;
      this.set('idle'); this.sx = 1.34; this.sy = 0.68;
      this.actT = hot ? Math.max(0.75, 1.5 - this.level * 0.06) : 4 + Math.random() * 2;
      G.Drum.thunk(this.x, hot ? 12 + this.level * 0.3 : 8 + this.level * 0.2, { kind: 'king', reach: hot ? 260 : 150 });
      for (const p of g.players) if (p.grounded && !p.perch && Math.abs(p.x - this.x) < this.halfW + 4) { // launched high and wide, clear of his back
        const s = sign(p.x - this.x); p.guard = 0;
        if (p.bop(g, s, 18, 'king')) p.vx = s * (90 + 3.4 * Math.max(0, this.halfW + 12 - Math.abs(p.x - this.x)));
      }
      g.tossNear(this.x, this.halfW, 13, null);
      if (hot) g.shakeCeiling();
      G.emit('kingLand', { king: this, hot });
    }

    // -------------------------------------------------------------- the tongue
    // Anything airborne in reach. Critters are snapped up almost at once; thunklings get a fair warning.
    watch(dt, g) {
      const busy = !this.canLash;
      const lockT = (this.hangry ? K.lockHangry : K.lock) - K.lockGrow * this.level + (g.hint && g.hint.step < 3 ? 0.5 : 0); // patient until you know the rule
      let prey = null;
      for (const p of g.players) {
        p.inReach = !p.out && g.phase === 'eat' && !this.asleep && this.inReach(p);
        const exposed = p.inReach && p.airborne && p.invuln <= 0 && p.state !== 'slam';
        if (exposed) {
          p.lock = Math.min(1, p.lock + (dt / lockT) * (p.state === 'tumble' ? K.lockTumble : 1)); // a stomp is a fright, not a sentence: react and you live
          if (p.lock >= 1 && !busy) prey = p;
        } else if (p.state !== 'slam') p.lock = Math.max(0, p.lock - dt * 5);
      }
      if (busy || g.phase !== 'eat') return;
      const food = this.nextBite(g, this.mouth, this.reach, null);
      if (food) { this.shoot(food, g); return; }
      if (prey) this.shoot(prey, g);
      // eyes follow whatever is most interesting
      const l = food || g.players.find((p) => p.inReach && p.airborne) || null;
      this.look = l ? clamp((l.x - this.x) / 60, -1, 1) : 0;
    }
    nextBite(g, from, range, tongue) {
      let best = null, bd = range;
      for (const e of g.critters) {
        if (!e.edible || (e.state === 'air' && e.airT < (tongue ? 0.05 : K.react))) continue; // once it's out, it misses nothing
        if (!tongue && !this.inReach(e)) continue;
        if (tongue && Math.hypot(e.x - this.mouth.x, e.y - this.mouth.y) > this.reach * 1.25) continue;
        const d = Math.hypot(e.x - from.x, e.y - e.h / 2 - from.y);
        if (d < bd) { bd = d; best = e; }
      }
      return best;
    }
    shoot(target, g) {
      this.dir = sign(target.x - this.x) || this.dir;
      const m = this.mouth;
      this.tongue = { phase: 'out', x: m.x, y: m.y, path: [], caught: [], target, t: 0, prey: !!target.isPlayer };
      if (this.state === 'walk') this.set('idle');
      this.sy = 1.12; this.sx = 0.92;
      G.emit('lash', { king: this, target, prey: this.tongue.prey });
    }
    lash(dt, g) {
      const T = this.tongue; T.t += dt;
      if (T.phase === 'out') {
        const e = T.target, ty = e.isPlayer ? e.y - 11 : e.y - e.h / 2;
        const gone = e.isPlayer ? !e.airborne || e.invuln > 0 : !e.edible;
        if (gone) { // it got its feet back on the ground (or got eaten, snuffed...) in time
          if (e.isPlayer) G.emit('whiff', { player: e });
          const n = T.prey ? null : this.nextBite(g, T, K.chainHop, T);
          if (n) T.target = n; else T.phase = 'in';
          return;
        }
        const dx = e.x - T.x, dy = ty - T.y, d = Math.hypot(dx, dy), step = K.tongueOut * dt;
        if (d <= step + 5) { T.x = e.x; T.y = ty; this.snag(e, g); } else { T.x += (dx / d) * step; T.y += (dy / d) * step; }
        if (T.t > 1.6) T.phase = 'in';
        return;
      }
      // reel in along the path it took, dragging the catch
      const m = this.mouth;
      let left = (T.caught.length && T.caught[0].isPlayer ? K.reelPrey : K.tongueIn) * dt * (1 + T.caught.length * 0.12);
      while (left > 0) {
        const to = T.path.length ? T.path[T.path.length - 1] : m, d = Math.hypot(to.x - T.x, to.y - T.y);
        if (d > left) { T.x += ((to.x - T.x) / d) * left; T.y += ((to.y - T.y) / d) * left; break; }
        T.x = to.x; T.y = to.y; left -= d;
        if (!T.path.length) { this.swallow(g); return; }
        T.path.pop();
      }
      T.caught.forEach((e, i) => { // bundle them up on the tip as it passes
        if (e.path !== undefined && T.path.length > e.path) return;
        const a = i * 2.4, r = Math.min(7, 2.2 * Math.sqrt(i));
        e.x = T.x + Math.cos(a) * r; e.y = T.y + Math.sin(a) * r + (e.isPlayer ? 10 : e.h / 2);
      });
    }
    snag(e, g) {
      const T = this.tongue;
      if (e.isPlayer) {
        if (e.bubble) { // the king does not care for bubbles
          e.bubble = false; e.invuln = 1.2; e.lock = 0; T.phase = 'in'; G.emit('bubblePop', { player: e }); return;
        }
        if (e.holder) { e.holder.held = null; e.holder.set('flee'); e.holder = null; }
        e.state = 'caught'; e.lock = 0; T.caught.push(e); e.path = T.path.length; T.phase = 'in';
        G.emit('snagPlayer', { player: e });
        return;
      }
      if (e.held) e.release(g, false);
      e.state = 'caught'; e.aim = null; e.path = T.path.length; T.caught.push(e);
      G.emit('snag', { critter: e, n: T.caught.length, x: T.x, y: T.y });
      const n = T.caught.length < 12 ? this.nextBite(g, T, K.chainHop, T) : null;
      if (n) { T.path.push({ x: T.x, y: T.y }); T.target = n; } else T.phase = 'in';
    }
    swallow(g) {
      const c = this.tongue.caught; this.tongue = null;
      if (!c.length) return;
      this.sx = 1.12; this.sy = 0.92;
      const who = c.find((e) => e.isPlayer);
      this.meal = { items: c, who, t: 0, dur: who ? 0.95 : 0.3 + Math.min(0.35, c.length * 0.06) };
      for (const e of c) if (!e.isPlayer) e.dead = true;
      if (who) { who.x = this.x; who.y = this.y - 6; G.emit('swallowPlayer', { player: who }); } else g.fed(c.filter((e) => !e.isPlayer));
    }
    chew(dt, g) {
      const m = this.meal; m.t += dt;
      if (m.who) { m.who.x = this.x; m.who.y = this.y - 6; }
      if (m.t < m.dur) return;
      this.meal = null;
      if (m.who) { // bleh! thunkling!
        const dir = this.x > G.W / 2 ? -1 : 1, p = m.who;
        this.dir = dir; this.sx = 0.86; this.sy = 1.18; this.spatT = 0.4;
        Object.assign(p, { x: this.mouth.x, y: this.mouth.y + 10, state: 'tumble', tumble: 0.7, vx: dir * 210, vy: -230, grounded: false, airT: 0, invuln: 2.2, lock: 0, rot: 0 });
        g.spatOut(p);
      }
    }

    // landing on his back is a trampoline. He puts up with it.
    tryBounce(p, py, g) {
      if (this.state === 'leap' || p.state === 'caught') return false;
      const top = this.y - this.h * 0.8, w = this.halfW * 0.72;
      const bx = this.x - this.dir * this.h * 0.14;
      if (Math.abs(p.x - bx) > w || py > top + 6 || p.y < top) return false;
      const hard = p.state === 'slam';
      p.y = top; p.state = 'ok'; p.tumble = 0; p.rot = 0; p.vy = hard ? -475 : -395; p.cut = true; p.airT = 0; p.coyote = 0; p.sx = 0.7; p.sy = 1.35;
      this.sx = hard ? 1.25 : 1.12; this.sy = hard ? 0.74 : 0.88;
      G.emit('kingBounce', { player: p, king: this, hard });
      return true;
    }
  }
  G.King = King;
})();
