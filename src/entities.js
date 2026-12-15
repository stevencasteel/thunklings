// Players, enemies, boss, pickups, hazards.
(function () {
  const G = window.G;
  const W = G.W, H = G.H;
  const sfx = () => G.Audio.sfx;

  // ------------------------------------------------------------------ Player
  class Player {
    constructor(idx) { this.idx = idx; this.w = G.PLAYER.w; this.h = G.PLAYER.h; this.score = 0; this.out = false; this.reset(idx === 0 ? 170 : 298, G.FLOOR_Y - this.h); }
    reset(x, y) {
      Object.assign(this, {
        x, y, vx: 0, vy: 0, onGround: false, plat: null, facing: this.idx === 0 ? 1 : -1,
        coyote: 0, buffer: 0, cut: true, invuln: 0, dead: false, deathT: 0, stunT: 0,
        swiftT: 0, megaT: 0, combo: 0, comboT: 0, sx: 1, sy: 1, anim: 0, shield: this.shield || false,
        // squash/stretch bookkeeping: sqHold freezes a squash for a beat (head bumps), pulseX/Y is
        // the run-stride wobble layered on top of sx/sy, prevDir/stepAcc drive kick-off dust + footsteps
        sqHold: 0, pulseX: 0, pulseY: 0, prevDir: 0, stepAcc: 0,
      });
    }
    get cx() { return this.x + this.w / 2; }
    get alive() { return !this.dead && !this.out; }

    update(dt, inp, game) {
      if (this.out) return;
      // take last frame's stride wobble back out so squash events below act on the base pose
      if (this.pulseX || this.pulseY) { this.sx -= this.pulseX; this.sy -= this.pulseY; this.pulseX = this.pulseY = 0; }
      if (this.dead) {
        this.deathT += dt;
        if (this.deathT > 0.45) { this.vy += G.GRAV * 0.7 * dt; this.y += this.vy * dt; }
        if (this.deathT > 2.2) game.respawn(this);
        return;
      }
      const P = G.PLAYER, up = game.upgrades;
      this.invuln = Math.max(0, this.invuln - dt);
      this.stunT = Math.max(0, this.stunT - dt);
      this.swiftT = Math.max(0, this.swiftT - dt);
      this.megaT = Math.max(0, this.megaT - dt);
      this.comboT -= dt; if (this.comboT <= 0) this.combo = 0;

      const run = P.run * (1 + 0.12 * up.swift) * (this.swiftT > 0 ? 1.3 : 1);
      const onIce = this.onGround && this.plat && this.plat.isIce(this.cx);
      let dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      if (this.stunT > 0) dir = 0;
      if (dir) this.facing = dir;
      // kick-off from a standstill, or a skid into a turn: a puff of dust behind the feet
      if (this.onGround && dir && dir !== this.prevDir && (Math.abs(this.vx) < 40 || Math.sign(this.vx) === -dir)) {
        const fx = this.cx - dir * 5, fy = this.y + this.h;
        game.dust(fx, fy, Math.abs(this.vx) > 40 ? 6 : 5);
        this.stepAcc = 0;
        G.emit('footstep', { player: this, x: fx, y: fy, dir, kick: true });
      }
      this.prevDir = dir;
      let a;
      if (!this.onGround) a = P.airAccel;
      else if (onIce) a = dir ? P.iceAccel : P.iceDecel;
      else a = dir ? (Math.sign(this.vx) === -dir ? P.decel * 1.2 : P.accel) : P.decel;
      this.vx = G.approach(this.vx, dir * run, a * dt);

      if (inp.jumpPressed) this.buffer = P.buffer; else this.buffer -= dt;
      if (this.onGround) this.coyote = P.coyote; else this.coyote -= dt;
      if (this.buffer > 0 && this.coyote > 0 && this.stunT <= 0) {
        this.vy = P.jumpV * (1 + 0.06 * up.boots);
        this.buffer = 0; this.coyote = 0; this.cut = false; this.onGround = false;
        this.sx = 0.7; this.sy = 1.35;
        sfx().jump();
        game.dust(this.cx, this.y + this.h, 4);
        G.emit('jump', { player: this });
      }
      if (!inp.jump && this.vy < 0 && !this.cut) { this.vy *= P.jumpCut; this.cut = true; }

      G.Phys.step(this, dt, { solidHead: true, corner: 4, onHead: (p, x) => game.headHit(this, p, x) });
      if (this.justLanded) { this.sx = 1.35; this.sy = 0.7; this.sqHold = 0; game.dust(this.cx, this.y + this.h, 3); G.emit('land', { player: this }); }
      if (this.sqHold > 0) this.sqHold -= dt;
      else {
        this.sx += (1 - this.sx) * Math.min(1, dt * 14);
        this.sy += (1 - this.sy) * Math.min(1, dt * 14);
      }
      const spd = Math.abs(this.vx);
      this.anim += spd * dt;
      if (this.onGround && spd > 20) {
        // a gentle squash on each footfall (every 16 px of travel), stretch between them
        const k = Math.min(1, spd / run), c = Math.cos(this.anim * Math.PI / 8);
        this.pulseX = 0.045 * k * c; this.pulseY = -0.06 * k * c;
        this.sx += this.pulseX; this.sy += this.pulseY;
        this.stepAcc += spd * dt;
        if (this.stepAcc >= 16) {
          this.stepAcc -= 16;
          if (spd > 40) G.emit('footstep', { player: this, x: this.cx - this.facing * 3, y: this.y + this.h, dir: this.facing, kick: false });
        }
      } else this.stepAcc = 8;
    }
  }

  // ------------------------------------------------------------------ Enemy
  const HARMFUL = new Set(['walk', 'emerge', 'swoop', 'return', 'flyin', 'perch']);
  const BONKABLE = new Set(['walk', 'emerge', 'dazed']);
  class Enemy {
    constructor(type, opts = {}) {
      const d = G.ENEMIES[type];
      Object.assign(this, {
        type, def: d, w: d.w, h: d.h, x: 0, y: 0, vx: 0, vy: 0, dir: 1,
        tier: opts.tier || 0, state: 'emerge', t: 0, dazeT: 0, angry: false, frenzy: false,
        dead: false, rot: 0, onGround: false, plat: null, anim: Math.random() * 10, flash: 0,
        burrowT: 2 + Math.random() * 3, hopT: 0, cool: 1.5, perch: null, target: null, aim: null,
      });
    }
    get cx() { return this.x + this.w / 2; }
    // a critter still crawling out of its burrow can't hurt anyone for the first moment
    get harmful() { return HARMFUL.has(this.state) && !(this.state === 'emerge' && this.t < 0.3); }
    speed() {
      const g = G.Game;
      let s = this.def.speed * g.diff.speed * (1 + 0.28 * Math.min(3, this.tier + (this.angry ? 1 : 0))) * (1 + 0.15 * g.loop);
      if (this.frenzy) s *= 1.55;
      return s;
    }
    dazeTime() { return Math.max(2.4, 5.6 - this.tier * 0.7) * G.Game.diff.daze; }

    update(dt, game) {
      this.anim += dt;
      this.flash = Math.max(0, this.flash - dt);
      this.t += dt;
      switch (this.state) {
        case 'emerge':
          this.vx = this.dir * this.speed() * 0.6;
          G.Phys.step(this, dt);
          if (this.t > 0.7) this.setState('walk');
          break;
        case 'walk': this.walk(dt, game); break;
        case 'under': this.under(dt, game); break;
        case 'dazed':
          this.vx = G.approach(this.vx, 0, 400 * dt);
          G.Phys.step(this, dt);
          this.dazeT -= dt;
          if (this.dazeT <= 0) this.wake(game);
          break;
        case 'kicked':
          this.vy += G.GRAV * dt;
          this.x += this.vx * dt; this.y += this.vy * dt;
          G.wrapX(this);
          this.rot += dt * 14 * Math.sign(this.vx || 1);
          if (this.y > H + 30) this.dead = true;
          break;
        case 'flyin': case 'return': {
          const tx = this.perch.x, ty = this.perch.p.y + this.perch.p.h;
          if (this.moveToward(tx, ty, (this.state === 'flyin' ? 70 : 85) * (this.speed() / this.def.speed), dt)) {
            this.setState('perch'); this.cool = 1.6 + Math.random();
          }
          break;
        }
        case 'perch': {
          this.y = this.perch.p.y + this.perch.p.h;
          this.cool -= dt;
          if (this.cool <= 0) {
            const tgt = this.diveTarget(game);
            if (tgt) { this.target = { x: tgt.cx, y: tgt.y + tgt.h / 2 }; this.setState('swoop'); sfx().swoop(); G.emit('swoop', { enemy: this, target: this.target }); }
          }
          break;
        }
        case 'swoop':
          if (this.moveToward(this.target.x, this.target.y, this.speed() * 1.1, dt) || this.t > 1.4) { this.perch = game.pickPerch(); this.setState('return'); }
          break;
      }
      if (this.type === 'bat') this.updateAim(game);
    }
    // a living player the perched Dangler can dive at (below it, within reach)
    diveTarget(game) {
      return game.players.find((p) => p.alive && Math.abs(G.dxWrap(p.cx, this.cx)) < 80 && p.y > this.y + 8 && p.y - this.y < 140);
    }
    // dive telegraph for presentation: `aim` {x, y, armed, k, locked} while primed on its perch
    // (cool < 1) or swooping; null otherwise. Points at the target player's centre if one is in
    // reach, else straight down onto the next ledge top (or the floor). x may lie past the screen
    // edge when the target is across the wrap, so a line from the bat always takes the short way.
    updateAim(game) {
      let x, y, locked = false;
      if (this.state === 'perch' && this.cool < 1) {
        const p = this.diveTarget(game);
        if (p) { x = this.cx + G.dxWrap(p.cx, this.cx); y = p.y + p.h / 2; locked = true; }
        else { x = this.cx; y = G.Level.surfaceBelow(this.cx, this.y + this.h); }
      } else if (this.state === 'swoop' && this.target) {
        x = this.cx + G.dxWrap(this.target.x, this.cx); y = this.target.y; locked = true;
      } else { this.aim = null; return; }
      const a = this.aim || (this.aim = { x: 0, y: 0, armed: true, k: 0, locked: false });
      a.x = x; a.y = y; a.armed = true; a.locked = locked;
      a.k = this.state === 'swoop' ? 1 : Math.max(0, Math.min(1, 1 - this.cool)); // 0 -> 1 as the dive nears
    }
    setState(s) { this.state = s; this.t = 0; }
    moveToward(tx, ty, sp, dt) {
      const dx = G.dxWrap(tx, this.cx), dy = ty - this.y;
      const d = Math.hypot(dx, dy);
      if (d < sp * dt + 1) { this.x = tx - this.w / 2; this.y = ty; G.wrapX(this); return true; }
      this.vx = (dx / d) * sp; this.vy = (dy / d) * sp;
      this.x += this.vx * dt; this.y += this.vy * dt; G.wrapX(this);
      if (Math.abs(dx) > 1) this.dir = Math.sign(dx);
      return false;
    }

    walk(dt, game) {
      const sp = this.speed();
      if (this.type === 'sting') {
        if (this.onGround) {
          this.vx = 0; this.hopT += dt;
          if (this.hopT > 0.38) { this.hopT = 0; this.vy = -235; this.vx = this.dir * sp; this.onGround = false; }
        }
        G.Phys.step(this, dt, { grav: 620, maxFall: 160 });
      } else {
        this.vx = this.dir * sp;
        G.Phys.step(this, dt);
      }
      if (this.type === 'rime' && this.onGround && this.plat && !this.plat.isFloor) this.plat.freeze(this.cx);
      if (this.type === 'mole' && this.onGround) {
        this.burrowT -= dt;
        if (this.burrowT <= 0) { this.setState('under'); this.underT = 1.6 + Math.random(); sfx().burrow(); game.dust(this.cx, this.y + this.h, 5, '#6b4a2f'); }
      }
      // exit through floor burrows -> re-emerge at the top, angrier
      if (this.onGround && this.plat && this.plat.isFloor && ((this.dir < 0 && this.x < 10) || (this.dir > 0 && this.x + this.w > W - 10))) {
        game.recycle(this);
      }
    }
    under(dt, game) {
      const px = this.x, py = this.y, pp = this.plat;
      this.vx = this.dir * this.speed() * 1.4;
      G.Phys.step(this, dt);
      if (!this.onGround) { this.x = px; this.y = py; this.vy = 0; this.onGround = true; this.plat = pp; this.dir *= -1; }
      if (Math.random() < dt * 12) game.dust(this.cx, this.y + this.h, 1, '#6b4a2f');
      this.underT -= dt;
      if (this.underT <= 0) { this.setState('walk'); this.burrowT = 2.5 + Math.random() * 3; this.vy = -120; game.dust(this.cx, this.y + this.h, 6, '#6b4a2f'); sfx().burrow(); }
    }

    canBonk(plat, x, r) {
      if (this.dead) return false;
      if (this.state === 'perch') return this.perch.p === plat && Math.abs(G.dxWrap(this.cx, x)) < r + this.w / 2;
      if (!BONKABLE.has(this.state)) return false;
      return this.onGround && this.plat === plat && Math.abs(G.dxWrap(this.cx, x)) < r + this.w / 2;
    }
    daze() { this.setState('dazed'); this.dazeT = this.dazeTime(); this.vy = -170; this.vx = 0; this.onGround = false; this.frenzyKeep = this.frenzy; }
    bonk(game, player) {
      if (this.state === 'dazed') { // flip it back - classic risk
        this.setState(this.type === 'bat' ? 'flyin' : 'walk');
        if (this.type === 'bat') this.perch = game.pickPerch();
        this.vy = -150; sfx().wake(); return true;
      }
      if (this.state === 'perch') { this.daze(); this.vy = 0; return true; }
      if (this.type === 'rime') { game.shatter(this, player); return true; }
      if (this.type === 'quill' && !this.angry) { this.angry = true; this.vy = -140; this.flash = 0.4; sfx().angry(); game.pop(this.cx, this.y - 4, 'ANGRY!', '#ff6b5a'); G.emit('angry', { enemy: this }); return true; }
      this.daze();
      return true;
    }
    quakeHit(game, player) {
      if (this.state === 'perch') { this.daze(); this.vy = 0; return; }
      if (this.state === 'under') { this.daze(); return; }
      if ((this.state === 'walk' || this.state === 'emerge') && this.onGround) {
        if (this.type === 'rime') game.shatter(this, player); else this.daze();
      }
    }
    wake(game) {
      if (this.type === 'blob') { game.split(this); return; }
      this.tier = Math.min(3, this.tier + 1);
      this.flash = 0.5;
      if (this.type === 'bat') { this.perch = game.pickPerch(); this.setState('flyin'); }
      else { this.setState('walk'); this.vy = -140; }
      sfx().wake();
      G.emit('wake', { enemy: this });
    }
  }

  // ------------------------------------------------------------------ Boss
  // States: enter -> walk <-> spit | windup -> leap -> walk ... ; crack full -> dazed -> (hurt) ->
  // windup -> leap (post-hit, invulnerable) ... ; last hit -> dying -> dead.
  // `leap` ({x0,y0,x1,y1,arc,dur,plat,stomp}) is populated from the start of 'windup' until the
  // landing, so presentation can telegraph the landing spot; it is null otherwise.
  const DYING_T = 2.6;
  class Boss {
    constructor(game) {
      const B = G.BOSS;
      Object.assign(this, {
        w: B.w, h: B.h, x: W / 2 - B.w / 2, y: -70, vx: 0, vy: 0, dir: 1, onGround: false, plat: null,
        state: 'enter', t: 0, hp: game.diff.bossHp, maxHp: game.diff.bossHp, crack: 0, crackT: 0, crackNeed: game.diff.crack,
        actT: 3, invuln: 0, flash: 0, wobble: 0, mouth: 0, dazeT: 0, dead: false, leap: null, anim: 0,
        windupDur: B.windup, charging: false, spat: false, popT: 0, pops: 0, killer: null, vyLeap: 0,
      });
    }
    get cx() { return this.x + this.w / 2; }
    get phase() { return Math.max(1, Math.min(this.maxHp, this.maxHp - this.hp + 1)); }
    get harmful() { return this.state !== 'dazed' && this.state !== 'dying' && this.invuln <= 0; }
    // per-phase tuning lookup (arrays in G.BOSS are indexed by phase - 1)
    tune(k) { const a = G.BOSS[k]; return a[Math.min(a.length - 1, this.phase - 1)]; }
    pace(game) { return this.tune('pace') / (1 + 0.1 * game.loop); }
    setState(s) { this.state = s; this.t = 0; }
    update(dt, game) {
      this.t += dt; this.anim += dt;
      this.invuln = Math.max(0, this.invuln - dt);
      this.flash = Math.max(0, this.flash - dt);
      this.wobble = Math.max(0, this.wobble - dt);
      this.mouth = Math.max(0, this.mouth - dt);
      // the crack meter holds while it is flipped; otherwise it drains if the player is slow
      if (this.state !== 'dazed') { this.crackT -= dt; if (this.crackT <= 0) this.crack = 0; }
      if (this.state !== 'leap') this.vyLeap = 0;
      const sp = G.BOSS.speed * game.diff.speed * (1 + 0.25 * (this.phase - 1)) * (1 + 0.15 * game.loop);
      switch (this.state) {
        case 'enter':
          G.Phys.step(this, dt);
          if (this.onGround) { this.landFx(game); sfx().roar(); this.setState('walk'); this.actT = 2.5; G.emit('bossEnter', { boss: this }); }
          break;
        case 'walk': {
          this.vx = this.dir * sp * (this.charging ? 2.6 : 1);
          G.Phys.step(this, dt);
          const p = this.plat;
          if (p) {
            const lo = p.isFloor ? 34 : p.x + 2, hi = p.isFloor ? W - 34 : p.x + p.w - 2;
            if (this.x < lo) { this.x = lo; this.dir = 1; }
            if (this.x + this.w > hi) { this.x = hi - this.w; this.dir = -1; }
          }
          this.actT -= dt;
          if (this.actT <= 0) this.act(game);
          break;
        }
        case 'spit':
          this.vx = 0; G.Phys.step(this, dt);
          if (this.t > 0.55 && !this.spat) { this.spat = true; game.bossSpit(this); }
          if (this.t > 0.9) { this.setState('walk'); this.actT = (1.5 + Math.random() * 1.5) * this.pace(game); }
          break;
        case 'windup': {
          // anticipation: planted on its ledge, facing the landing spot, still dangerous to touch
          const L = this.leap;
          this.vx = 0; G.Phys.step(this, dt);
          const d = Math.sign(L.x1 - this.x);
          if (d) this.dir = d;
          if (this.t >= this.windupDur) {
            L.x0 = this.x; L.y0 = this.y;
            this.onGround = false; this.plat = null; this.vy = 0;
            this.setState('leap');
            sfx().leap();
            G.emit('bossLeap', { boss: this, leap: L });
          }
          break;
        }
        case 'leap': {
          const L = this.leap, k = Math.min(1, this.t / L.dur);
          this.x = L.x0 + (L.x1 - L.x0) * k;
          this.y = L.y0 + (L.y1 - L.y0) * k - Math.sin(Math.PI * k) * L.arc;
          // true velocity along the arc (d/dt of the position above) so presentation can stretch by speed
          this.vx = (L.x1 - L.x0) / L.dur;
          this.vyLeap = this.vy = ((L.y1 - L.y0) - Math.PI * Math.cos(Math.PI * k) * L.arc) / L.dur;
          if (k >= 1) {
            this.onGround = true; this.plat = L.plat; this.vy = 0; this.vyLeap = 0; this.vx = 0;
            this.leap = null;
            this.landFx(game);
            if (L.stomp) game.stomp(this);
            this.setState('walk');
            this.charging = this.plat.isFloor && this.phase >= 2 && Math.random() < this.tune('charge');
            this.actT = (this.plat.isFloor ? 3 + Math.random() : 5 + Math.random() * 2) * this.pace(game);
          }
          break;
        }
        case 'dazed':
          this.vx = 0; G.Phys.step(this, dt);
          this.dazeT -= dt;
          if (this.dazeT <= 0) { this.setState('walk'); this.crack = 0; this.actT = 0.8; this.flash = 0.4; sfx().roar(); G.emit('bossRecover', { boss: this }); }
          break;
        case 'dying': {
          // death throes: ruptures that come faster and harder until the final explosion
          const k = Math.min(1, this.t / DYING_T);
          this.popT -= dt;
          if (this.popT <= 0) {
            this.pops++;
            const big = this.pops % 3 === 1;
            this.popT = (0.3 - 0.16 * k) * (0.8 + Math.random() * 0.4);
            const x = this.x + 6 + Math.random() * (this.w - 12), y = this.y + 4 + Math.random() * (this.h - 8);
            game.burst(x, y, big ? 14 : 7, ['#ffd166', '#ff6b5a', '#c77dff', '#fff']);
            game.shake = Math.max(game.shake, big ? 0.35 + 0.2 * k : 0.25);
            if (big) { game.flashT = Math.max(game.flashT, 0.16); this.flash = 0.08; }
            sfx().bossPop(k);
            G.emit('bossPop', { boss: this, x, y, big, k });
          }
          if (this.t > DYING_T) {
            this.dead = true;
            game.burst(this.cx, this.y + this.h / 2, 60, ['#ffd166', '#ff6b5a', '#c77dff', '#fff']);
            game.shake = Math.max(game.shake, 0.9); game.flashT = Math.max(game.flashT, 0.25);
            game.hitstop = Math.max(game.hitstop, 0.1);
            sfx().explode();
            G.emit('bossExplode', { boss: this });
          }
          break;
        }
      }
    }
    landFx(game) { game.shake = Math.max(game.shake, 0.35); sfx().stomp(); game.dust(this.cx, this.y + this.h, 14); G.emit('bossLand', { boss: this }); }
    // Start the telegraphed wind-up for a leap; the jump itself happens when the wind-up ends.
    // From phase II the wind-up also cracks stalactites loose (not on the post-hit retreat: the
    // phase change itself sheds a volley then).
    windup(game, leap, retreat = false) {
      const B = G.BOSS;
      this.leap = leap;
      this.vx = 0; this.charging = false;
      this.windupDur = Math.max(B.windupMin, B.windup - B.windupStep * (this.phase - 1) - 0.02 * game.loop);
      this.setState('windup');
      sfx().growl(this.windupDur);
      G.emit('bossWindup', { boss: this, leap });
      if (!retreat && this.phase >= 2 && game.leapDrops) game.leapDrops(this);
    }
    // force: 'leap' | 'spit' (optional, for tests); otherwise the boss decides
    act(game, force) {
      this.charging = false;
      const ph = this.phase;
      const onFloor = this.plat && this.plat.isFloor;
      const minions = game.enemies.filter((e) => !e.dead && e.state !== 'kicked').length;
      const spit = force ? force === 'spit' : minions < 2 + ph && Math.random() < 0.45;
      if (spit) { this.setState('spit'); this.spat = false; this.mouth = 0.9; G.emit('bossSpitStart', { boss: this }); return; }
      // leap between center ledge and floor; later phases aim the floor stomp at a player
      const target = onFloor ? G.level.center : G.level.floor;
      let x1;
      if (onFloor) x1 = target.x + 20 + Math.random() * (target.w - 40 - this.w);
      else {
        const prey = Math.random() < this.tune('aim') ? this.nearestPlayer(game) : null;
        x1 = prey ? Math.max(40, Math.min(W - 40 - this.w, prey.cx - this.w / 2 + (Math.random() - 0.5) * 30)) : 40 + Math.random() * (W - 80 - this.w);
      }
      this.windup(game, { x0: this.x, y0: this.y, x1, y1: target.y - this.h, arc: 60 + 8 * (ph - 1), dur: 0.85 - 0.05 * (ph - 1), plat: target, stomp: true });
    }
    nearestPlayer(game) {
      let best = null, bd = 1e9;
      for (const p of game.players) {
        if (!p.alive) continue;
        const d = Math.abs(G.dxWrap(p.cx, this.cx));
        if (d < bd) { bd = d; best = p; }
      }
      return best;
    }
    crackHit(n, game) {
      // crackable while walking, spitting or winding up a leap (never during the post-hit leap)
      const open = this.state === 'walk' || this.state === 'spit' || (this.state === 'windup' && this.invuln <= 0);
      if (!open) return;
      const need = (this.crackNeed = game.diff.crack);
      this.crack = Math.min(need, this.crack + n); this.crackT = 3.5; this.wobble = 0.3; this.flash = 0.15;
      sfx().bossHit();
      game.shake = Math.max(game.shake, 0.15);
      G.emit('bossCrack', { boss: this, crack: this.crack, need });
      if (this.crack >= need) {
        this.leap = null; this.charging = false;
        this.setState('dazed'); this.dazeT = 3.6 * game.diff.daze; this.vy = -200; this.onGround = false;
        game.pop(this.cx, this.y - 44, 'FLIPPED!', '#ffd166');
        G.emit('bossFlip', { boss: this });
      }
    }
    hurt(game, player) {
      if (this.state !== 'dazed') return;
      const phase0 = this.phase;
      this.hp = Math.max(0, this.hp - 1);
      this.killer = player; this.crack = 0;
      game.award(player, 5000, this.cx, this.y);
      sfx().bossHit(); sfx().roar();
      game.shake = 0.6; game.hitstop = Math.max(game.hitstop, 0.18);
      game.burst(this.cx, this.y + 10, 30, ['#ffd166', '#c77dff', '#fff']);
      G.emit('bossHurt', { boss: this, player, hp: this.hp });
      if (this.hp <= 0) {
        const F = G.FEEL;
        this.invuln = 0; this.leap = null; this.popT = 0.15; this.pops = 0;
        this.setState('dying');
        // KNOCKOUT: a deliberate freeze-frame with a white-hot flash and a big jolt
        game.hitstop = F.koStop;
        game.shake = Math.max(game.shake, F.koShake);
        game.flashT = Math.max(game.flashT, F.koFlash);
        sfx().bossDie();
        G.emit('bossDie', { boss: this });
        sfx().knockout();
        G.emit('knockout', { boss: this, player });
        if (game.onKnockout) game.onKnockout(this, player);
        return;
      }
      // post-hit retreat to the center ledge: wind-up then leap, harmless the whole way
      const c = G.level.center;
      this.windup(game, { x0: this.x, y0: this.y, x1: c.x + c.w / 2 - this.w / 2, y1: c.y - this.h, arc: 90, dur: 1.0, plat: c, stomp: true }, true);
      this.invuln = this.windupDur + 1.5;
      game.musicBoost = 8 * (this.phase - 1);
      // announced after the retreat is planned so listeners (falling stalactites) can keep clear of it
      if (this.phase > phase0) { sfx().enrage(); G.emit('bossPhase', { boss: this, phase: this.phase }); }
    }
  }

  // ------------------------------------------------------------------ Pickups, hazards
  class Pickup {
    constructor(kind, x, y, vx = 0, vy = 0, float = false) {
      Object.assign(this, { kind, x: x - 4, y: y - 4, w: 8, h: 8, vx, vy, float, life: float ? 1e9 : 9, onGround: false, plat: null, dead: false, t: Math.random() * 6, baseY: y - 4 });
    }
    get cx() { return this.x + this.w / 2; }
    update(dt) {
      this.t += dt; this.life -= dt;
      if (this.life <= 0) this.dead = true;
      if (this.float) { this.y = this.baseY + Math.sin(this.t * 3) * 2; return; }
      if (this.onGround) this.vx = G.approach(this.vx, 0, 60 * dt);
      G.Phys.step(this, dt, { grav: 700 });
    }
  }

  class Wisp {
    constructor(side, y, game) {
      const s = 52 * game.diff.speed * (1 + 0.15 * game.loop);
      Object.assign(this, { w: 10, h: 10, x: side ? W - 12 : 2, y, vx: side ? -s : s, vy: (Math.random() < 0.5 ? -1 : 1) * s * 0.8, life: 15, dead: false, t: 0 });
    }
    get cx() { return this.x + this.w / 2; }
    update(dt) {
      this.t += dt; this.life -= dt;
      if (this.life <= 0) this.dead = true;
      this.x += this.vx * dt; G.wrapX(this);
      const py = this.y; this.y += this.vy * dt;
      for (const p of G.level.plats) {
        if (p.hidden || !G.overlapX(this, p)) continue;
        if (this.vy > 0 && py + this.h <= p.y + 1 && this.y + this.h > p.y) { this.y = p.y - this.h; this.vy = -Math.abs(this.vy); }
        else if (this.vy < 0 && py >= p.y + p.h - 1 && this.y < p.y + p.h) { this.y = p.y + p.h; this.vy = Math.abs(this.vy); }
      }
      if (this.y < 16) { this.y = 16; this.vy = Math.abs(this.vy); }
    }
  }

  G.Player = Player; G.Enemy = Enemy; G.Boss = Boss; G.Pickup = Pickup; G.Wisp = Wisp;
})();
