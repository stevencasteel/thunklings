// Gorgemaw, the Hollow King. He is not the enemy. He is just very, very hungry.
//
// His tongue takes anything airborne in reach (see tongue.js). A thunkling who hangs in the air too
// long gets the same service. Let his belly run dry and he goes HANGRY: he hunts, and every landing
// is a tidal wave.
//   state: idle | walk | windup | leap, and full | burp | sleep, which the course flow sets
(function () {
  const G = window.G;
  const { GROUND, Drum, Tongue } = G;
  const K = G.KING;
  const { clamp, sign } = G.Maths;
  const LEAP_TIME = 0.62;

  class King {
    constructor(x = G.W / 2) {
      Object.assign(this, {
        x, y: GROUND.y, dir: -1, homeX: x, level: 0, state: 'idle', t: 0, grounded: true,
        restLeft: 3,                         // until he next decides to do something
        tongue: null, meal: null, leap: null, craving: null,
        hangry: false, frozen: 0, spiced: 0, spatLeft: 0,
        anim: 0, blink: 2, look: 0, stretchX: 1, stretchY: 1,
      });
      this.shownHeight = this.height;
    }

    get height() { return K.baseHeight + K.heightPerLevel * this.level; }
    get halfWidth() { return this.height * 0.56; }
    get reach() { return (K.baseReach + K.reachPerLevel * this.level) * (this.hangry ? K.hangryReach : 1); }
    get mouth() { return { x: this.x + this.dir * this.height * 0.34, y: this.y - this.height * 0.7 }; }
    get asleep() { return this.state === 'sleep' || this.state === 'burp' || this.state === 'full'; }
    get canLash() { return !this.tongue && !this.meal && this.frozen <= 0 && (this.state === 'idle' || this.state === 'walk' || this.state === 'windup'); }
    get windupProgress() { return clamp(this.t / this.leap.windup, 0, 1); }
    get leapProgress() { return this.t / LEAP_TIME; }
    canReach(e) { const m = this.mouth; return Math.hypot(e.x - m.x, Tongue.aimPoint(e) - m.y) < this.reach; }

    set(state) { this.state = state; this.t = 0; }
    stretch(x, y) { this.stretchX = x; this.stretchY = y; }
    growTo(level) { this.level = Math.min(K.maxLevel, level); }
    calmDown() { this.hangry = false; this.restLeft = 4; }
    goHangry() { this.hangry = true; this.restLeft = 0.9; }

    // ---------------------------------------------------------------- course flow
    seat(level) { // a new course is served
      this.growTo(level);
      this.calmDown();
      this.set('idle');
      this.homeX = clamp(this.x, 136, G.W - 136);
      this.craving = null;
    }
    fillUp() { // drops everything, and whoever was in his mouth
      const freed = [];
      if (this.tongue) for (const e of this.tongue.caught) if (e.isThunkling) freed.push(e); else e.dead = true;
      if (this.meal && this.meal.thunkling) freed.push(this.meal.thunkling);
      this.tongue = this.meal = this.leap = this.craving = null;
      this.hangry = false; this.grounded = true; this.frozen = 0;
      this.set('full');
      for (const p of freed) p.escape(0.4, 90, -200, 1.5);
    }

    // ---------------------------------------------------------------- update
    update(dt, game) {
      this.animate(dt);
      Drum.press(this.x, this.height * 1.15, this.grounded ? 2.5 + this.level * 0.55 : 0, Math.min(1, dt * (this.grounded ? 9 : 14)));
      if (this.state !== 'leap') this.y = Drum.y(this.x);

      if (this.tongue && this.tongue.update(dt, game)) this.swallow(game);
      if (this.meal && !this.tongue) this.chew(dt, game);
      if (this.frozen > 0) {
        this.frozen -= dt;
        if (this.frozen <= 0) { this.stretch(0.85, 1.2); G.emit('thaw', { king: this }); }
        if (this.state !== 'leap') { for (const p of game.players) p.aim = 0; return; }
      }
      this.watch(dt, game);

      if (this.state === 'idle' || this.state === 'walk') this.idle(dt, game);
      else if (this.state === 'windup') this.windUp();
      else if (this.state === 'leap') this.fly(game);
    }
    animate(dt) {
      this.t += dt;
      this.anim += dt;
      this.spatLeft = Math.max(0, this.spatLeft - dt);
      this.spiced = Math.max(0, this.spiced - dt);
      this.shownHeight += (this.height - this.shownHeight) * Math.min(1, dt * 3.2);
      const spring = Math.min(1, dt * 8);
      this.stretchX += (1 - this.stretchX) * spring;
      this.stretchY += (1 - this.stretchY) * spring;
      this.blink -= dt;
      if (this.blink < -0.13) this.blink = 1.5 + Math.random() * 3;
    }

    // ---------------------------------------------------------------- where to sit, when to stomp
    idle(dt, game) {
      if (this.tongue || this.meal) return;
      this.restLeft -= dt;
      const dx = this.homeX - this.x;
      if (Math.abs(dx) > 2 && !this.hangry) {
        this.x += sign(dx) * (7 + this.level * 0.6) * dt;
        if (this.state === 'idle') this.set('walk');
      } else if (this.state === 'walk') this.set('idle');
      if (this.restLeft > 0 || game.phase !== 'eat') return;

      if (this.hangry) { // hunt
        const p = game.nearestThunkling(this.x);
        this.startLeap(p ? p.x + p.vx * 0.25 : G.W / 2);
      } else if (game.belly < K.hungry && game.course > 0) { // restless hops towards the food
        this.startLeap(this.x + (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 50));
      } else { // a lazy shuffle
        this.homeX = clamp(G.W / 2 + (Math.random() - 0.5) * (56 + this.level * 13), 110, G.W - 110);
        this.restLeft = 5 + Math.random() * 4;
      }
    }
    startLeap(x) {
      const margin = this.halfWidth + 4;
      this.leap = {
        fromX: this.x, fromY: this.y, toX: clamp(x, GROUND.left + margin, GROUND.right - margin),
        arc: this.hangry ? 62 : 34, windup: this.hangry ? K.windupHangry : K.windup,
      };
      this.set('windup');
      G.emit('kingWindup', { king: this, leap: this.leap });
    }
    windUp() {
      if (this.tongue || this.meal) return;
      if (this.spiced <= 0) this.dir = sign(this.leap.toX - this.x);
      if (this.t < this.leap.windup) return;
      this.leap.fromX = this.x;
      this.leap.fromY = this.y;
      this.grounded = false;
      this.set('leap');
      this.stretch(0.8, 1.25);
      G.emit('kingLeap', { king: this });
    }
    fly(game) {
      const l = this.leap, k = Math.min(1, this.leapProgress);
      this.x = l.fromX + (l.toX - l.fromX) * k;
      this.y = l.fromY + (GROUND.y - l.fromY) * k - Math.sin(Math.PI * k) * l.arc;
      if (k >= 1) this.land(game);
    }
    land(game) {
      const { hangry, level } = this;
      this.x = this.homeX = this.leap.toX;
      this.y = GROUND.y;
      this.leap = null; this.grounded = true;
      this.set('idle');
      this.stretch(1.34, 0.68);
      this.restLeft = hangry ? Math.max(0.75, 1.5 - level * 0.06) : 4 + Math.random() * 2;
      Drum.thunk(this.x, hangry ? 12 + level * 0.3 : 8 + level * 0.2, { kind: 'king', reach: hangry ? 260 : 150 });
      this.stomp(game.players);
      game.tossNear(this.x, this.halfWidth, 13, null);
      if (hangry) game.shakeCeiling();
      G.emit('kingLand', { king: this, hangry });
    }
    // whoever he lands on is launched high and wide, clear of his back
    stomp(players) {
      for (const p of players) {
        const dx = p.x - this.x, side = sign(dx);
        if (!p.grounded || p.perch || Math.abs(dx) >= this.halfWidth + 4) continue;
        p.bopGuard = 0;
        if (p.bop(side, 18)) p.vx = side * (90 + 3.4 * Math.max(0, this.halfWidth + 12 - Math.abs(dx)));
      }
    }

    // ---------------------------------------------------------------- eating
    // Anything airborne in reach. Critters are snapped up almost at once; thunklings get a fair warning.
    watch(dt, game) {
      const eating = game.phase === 'eat', ready = this.canLash;
      const aimTime = (this.hangry ? K.aimTimeHangry : K.aimTime) - K.aimTimePerLevel * this.level + (game.learning ? K.aimPatience : 0);
      let prey = null;
      for (const p of game.players) {
        p.inReach = !p.out && eating && !this.asleep && this.canReach(p);
        if (p.inReach && p.airborne && p.invulnerable <= 0 && p.state !== 'slam') {
          p.aim = Math.min(1, p.aim + (dt / aimTime) * (p.state === 'tumble' ? K.aimWhileTumbling : 1));
          if (p.aim >= 1 && ready) prey = p;
        } else if (p.state !== 'slam') p.aim = Math.max(0, p.aim - dt * 5);
      }
      if (!ready || !eating) return;
      const food = Tongue.nextBite(game, this, this.mouth, this.reach);
      if (food) { this.lash(food); return; }
      if (prey) this.lash(prey);
      // eyes follow whatever is most interesting
      const dinner = game.players.find((p) => p.inReach && p.airborne);
      this.look = dinner ? clamp((dinner.x - this.x) / 60, -1, 1) : 0;
    }
    lash(target) {
      this.dir = sign(target.x - this.x);
      this.tongue = new Tongue(this, target);
      if (this.state === 'walk') this.set('idle');
      this.stretch(0.92, 1.12);
      G.emit('lash', { king: this, hunting: this.tongue.hunting });
    }
    swallow(game) {
      const { caught } = this.tongue;
      this.tongue = null;
      if (!caught.length) return;
      this.stretch(1.12, 0.92);
      const thunkling = caught.find((e) => e.isThunkling) || null;
      this.meal = { items: caught, thunkling, t: 0, duration: thunkling ? 0.95 : 0.3 + Math.min(0.35, caught.length * 0.06) };
      if (!thunkling) {
        for (const e of caught) e.dead = true;
        game.feed(caught);
        return;
      }
      this.holdInMouth(thunkling);
      G.emit('swallowPlayer', { player: thunkling });
    }
    holdInMouth(p) { p.x = this.x; p.y = this.y - 6; }
    chew(dt, game) {
      const { meal } = this;
      meal.t += dt;
      if (meal.thunkling) this.holdInMouth(meal.thunkling);
      if (meal.t < meal.duration) return;
      this.meal = null;
      if (meal.thunkling) this.spit(meal.thunkling, game);
    }
    spit(p, game) { // bleh! thunkling!
      this.dir = this.x > G.W / 2 ? -1 : 1;
      this.stretch(0.86, 1.18);
      this.spatLeft = 0.4;
      p.x = this.mouth.x; p.y = this.mouth.y + 10; p.rotation = 0;
      p.escape(0.7, this.dir * 210, -230, 2.2);
      game.onSpat(p);
    }

    // something he ate
    burnTongue() { // HOT HOT HOT: he can't sit still
      this.restLeft = 0.35;
      this.spiced = 1.6;
      G.emit('spicy', { king: this });
      if (!this.leap && this.grounded) this.startLeap(this.x + this.dir * 60);
    }
    brainFreeze() { this.frozen = 2.4; G.emit('brainFreeze', { king: this }); }

    // landing on his back is a trampoline. He puts up with it.
    tryBounce(p, prevY) {
      if (this.state === 'leap' || p.state === 'caught') return false;
      const top = this.y - this.height * 0.8, backX = this.x - this.dir * this.height * 0.14;
      if (Math.abs(p.x - backX) > this.halfWidth * 0.72 || prevY > top + 6 || p.y < top) return false;
      const hard = p.state === 'slam';
      Object.assign(p, { y: top, state: 'ok', tumbleLeft: 0, rotation: 0, vy: hard ? -475 : -395, jumpCut: true, airTime: 0, coyote: 0 });
      p.stretch(0.7, 1.35);
      if (hard) this.stretch(1.25, 0.74); else this.stretch(1.12, 0.88);
      G.emit('kingBounce', { player: p, king: this });
      return true;
    }
  }

  G.King = King;
})();
