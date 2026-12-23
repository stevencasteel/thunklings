// A Thunkling: small, loyal, rock on its head.
//
// The one rule of the game: nothing here hurts a thunkling. Hazards only knock you into the air,
// and anything in the air is food.
//
// Actors use x = centre, y = feet, and t = seconds in the current state. stretchX / stretchY are
// squash-and-stretch and spring back to 1.
//   state: ok | slam (diving) | stuck (head in the ground) | tumble | grabbed (by a dangler) | caught (by the tongue)
(function () {
  const G = window.G;
  const { GROUND, WAVES, Drum, Perches } = G;
  const T = G.THUNKLING;
  const { clamp, approach, sign } = G.Maths;
  const LEFT = GROUND.left + 21, RIGHT = GROUND.right - 21; // clear of the logs, where you can see them

  class Thunkling {
    constructor(index, x) {
      Object.assign(this, {
        index, width: T.width, height: T.height, isThunkling: true,
        x, y: GROUND.y, vx: 0, vy: 0, facing: index ? -1 : 1, state: 'ok', t: 0,
        grounded: true, perch: null, holder: null, inReach: false,
        coyote: 0, jumpBuffer: 0, jumpCut: true, airTime: 0, wantsDive: false, diveFromY: 0, lastPower: 0,
        aim: 0,                            // 0..1: how far the king has locked on
        tumbleLeft: 0, invulnerable: 0, bopGuard: 0, bubble: false, bracing: false,
        boostLeft: 0, boostPower: 0,       // a crest just passed underfoot: jump now to ride it
        rotation: 0, stretchX: 1, stretchY: 1, stride: 0,
        out: false, outAt: 0, outDir: 1,   // gone for good: only the hat came back
        heldPresses: null,
      });
    }

    get airborne() { return !this.out && !this.grounded && (this.state === 'ok' || this.state === 'tumble' || this.state === 'slam' || this.state === 'grabbed'); }
    get active() { return !this.out && this.state !== 'caught'; }
    stretch(x, y) { this.stretchX = x; this.stretchY = y; }
    leaveGround() { this.grounded = false; this.perch = null; }

    // the wave a dive from height y would make right now
    powerFrom(y) {
      const k = clamp((GROUND.y - y - 6) / T.fullDrop, 0, 1);
      return (T.minPower + (T.maxPower - T.minPower) * k) * (1 + 0.16 * G.Game.giftLevel('skull'));
    }

    // ---------------------------------------------------------------- update
    update(dt, controls, game) {
      if (this.out) return;
      this.tickTimers(dt);
      if (this.state === 'caught') return; // the tongue owns our position now
      if (this.state === 'grabbed' && (!this.holder || this.holder.held !== this)) { this.state = 'ok'; this.holder = null; } // whoever had us is gone
      if (this.state === 'grabbed') {
        if (controls.jumpPressed || controls.downPressed) this.holder.release(game, true);
        return;
      }
      this.bracing = this.grounded && !this.perch && controls.down && this.state === 'ok';
      if (this.state === 'slam') { this.dive(dt, game); return; }
      if (this.state === 'stuck') { this.pullHeadOut(controls, game); return; }

      let dir = this.bracing ? 0 : (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
      if (this.state === 'tumble') { this.tumble(dt, controls); if (this.state === 'tumble') dir *= 0.35; }
      this.run(dt, dir, game);
      if (this.grounded) this.moveOnGround(dt, controls, game); else this.moveInAir(dt, controls, game);
    }
    tickTimers(dt) {
      this.t += dt;
      this.invulnerable = Math.max(0, this.invulnerable - dt);
      if (this.grounded) this.bopGuard = Math.max(0, this.bopGuard - dt); // a moment to find your feet between bops
      this.boostLeft = Math.max(0, this.boostLeft - dt);
      const spring = Math.min(1, dt * 13);
      this.stretchX += (1 - this.stretchX) * spring;
      this.stretchY += (1 - this.stretchY) * spring;
    }
    run(dt, dir, game) {
      if (dir) this.facing = sign(dir);
      const top = T.run * (1 + 0.16 * game.giftLevel('feet'));
      const accel = this.grounded ? (dir && this.vx * dir >= 0 ? T.accel : T.decel) : T.airAccel * (dir ? 1 : 0.35);
      this.vx = approach(this.vx, dir * top, accel * dt);
    }
    tumble(dt, controls) {
      this.tumbleLeft -= dt;
      if (controls.jumpPressed || controls.downPressed) this.wantsDive = true; // you can't dive while spinning, but you can already want to
      if (this.tumbleLeft <= 0) { this.state = 'ok'; this.rotation = 0; } else this.rotation += dt * 11 * sign(this.vx || 1);
    }

    moveInAir(dt, controls, game) {
      this.airTime += dt;
      this.coyote -= dt;
      const dive = this.wantsDive || controls.downPressed || (controls.jumpPressed && this.coyote <= 0);
      if (this.state === 'ok' && dive && this.airTime > 0.05) { this.startDive(); return; }
      if (controls.jumpPressed && this.coyote > 0 && this.state === 'ok') { this.jump(game); return; }
      if (!controls.jump && this.vy < 0 && !this.jumpCut) { this.vy *= T.jumpCut; this.jumpCut = true; }
      const prevY = this.y;
      this.vy = Math.min(this.vy + T.gravity * dt, T.maxFall);
      this.x = clamp(this.x + this.vx * dt, LEFT, RIGHT);
      this.y += this.vy * dt;
      if (this.vy <= 0) return;
      if (game.king && game.king.tryBounce(this, prevY)) return;
      for (const perch of Perches) if (Math.abs(this.x - perch.x) < perch.width / 2 + 3 && prevY <= perch.y + 1 && this.y >= perch.y) { this.land(perch); return; }
      if (this.y >= Drum.y(this.x)) this.land(null);
    }
    moveOnGround(dt, controls, game) {
      this.coyote = T.coyote;
      this.airTime = 0;
      this.x = clamp(this.x + this.vx * dt, LEFT, RIGHT);
      this.stride += Math.abs(this.vx) * dt;
      if (this.perch) {
        if (!this.perch.spans(this.x, 4)) { this.leaveGround(); this.vy = 0; return; }
        this.y = this.perch.y;
        if (controls.downPressed) { this.leaveGround(); this.startDive(); return; }
      } else {
        this.y = Drum.y(this.x);
        Drum.crossing(this.x, this, (wave, power) => this.onWave(wave, power));
        if (!this.grounded) return;
      }
      if (controls.jumpPressed) this.jumpBuffer = T.jumpBuffer; else this.jumpBuffer -= dt;
      if (this.jumpBuffer > 0) this.jump(game);
    }

    // ---------------------------------------------------------------- jumping and diving
    leap(velocity, game) {
      this.vy = velocity * (1 + 0.09 * game.giftLevel('spring'));
      this.leaveGround();
      this.coyote = 0; this.jumpCut = false; this.airTime = 0;
    }
    jump(game) {
      const boost = this.boostLeft > 0 ? 1 + Math.min(0.3, this.boostPower * 0.024) : 1;
      this.leap(T.jumpVelocity, game);
      this.vy *= boost;
      this.jumpBuffer = 0;
      this.stretch(0.72, 1.32);
      G.emit('jump', { player: this, boosted: boost > 1.02 });
    }
    // jump held or tapped while the head is still ringing: a higher hop, so the next dive hits harder
    rebound(game) {
      this.state = 'ok';
      this.leap(T.jumpVelocity * (1.06 + 0.24 * clamp(this.lastPower / T.maxPower, 0, 1.2)), game);
      this.rotation = 0;
      this.stretch(0.66, 1.4);
      G.emit('rebound', { player: this });
    }
    startDive() {
      this.state = 'slam'; this.t = 0; this.wantsDive = false;
      this.diveFromY = this.y;
      this.vx *= 0.25; this.vy = -46; this.rotation = 0;
      this.stretch(1.15, 0.88);
      G.emit('diveStart', { player: this });
    }
    dive(dt, game) {
      this.airTime += dt;
      this.x = clamp(this.x + this.vx * dt, LEFT, RIGHT);
      if (this.t < T.diveHang) { this.y += this.vy * dt; this.diveFromY = Math.min(this.diveFromY, this.y); return; }
      const prevY = this.y;
      this.vx = 0; this.vy = T.diveSpeed;
      this.y += this.vy * dt;
      this.stretch(0.8, 1.25);
      if (game.king && game.king.tryBounce(this, prevY)) return;
      if (this.y >= Drum.y(this.x)) this.thunk(game);
    }
    thunk(game) {
      const power = this.powerFrom(this.diveFromY);
      this.y = Drum.y(this.x); this.vy = 0;
      this.state = 'stuck'; this.t = 0; this.grounded = true; this.perch = null;
      this.lastPower = power; this.aim = 0;
      this.stretch(1.5, 0.6);
      Drum.thunk(this.x, power, { owner: this });
      if (game.giftLevel('after')) Drum.aftershock(0.34, this.x, power * 0.62, this);
      game.onThunk(this, power);
    }
    // head in the ground, legs in the air. Jump now (or hold it) to spring off your own recoil.
    pullHeadOut(controls, game) {
      this.y = Drum.y(this.x);
      if (controls.jumpPressed) this.jumpBuffer = 1;
      if (this.t < T.stuck) return;
      if (controls.jump || this.jumpBuffer > 0) this.rebound(game);
      else { this.state = 'ok'; this.grounded = true; this.stretch(0.8, 1.2); }
      this.jumpBuffer = 0;
    }
    land(perch) {
      const impact = clamp(this.vy / 420, 0, 1);
      this.vy = 0; this.grounded = true; this.perch = perch; this.jumpCut = true; this.aim = 0; this.wantsDive = false;
      if (this.state === 'tumble') { this.state = 'ok'; this.rotation = 0; this.tumbleLeft = 0; }
      this.stretch(1 + 0.36 * impact, 1 - 0.32 * impact);
      if (perch) { perch.kick = 2 + 4 * impact; this.y = perch.restY; } else { this.y = Drum.y(this.x); Drum.dent(this.x, 2 + 4 * impact); }
      G.emit('land', { player: this, impact });
    }

    // ---------------------------------------------------------------- things that happen to you
    onWave(wave, power) {
      const own = wave.owner === this; // your own wave is a springboard, never a danger
      if (own || power < WAVES.bop) { this.boostLeft = own ? 0.13 : 0.12; this.boostPower = power; return; }
      if (!this.bracing) this.bop(wave.dir, power);
    }
    // Knocked into the air. The only bad thing that can happen to you... until the tongue comes out.
    bop(dir, power) {
      if (this.out || this.state === 'caught' || this.state === 'grabbed' || this.state === 'stuck' || this.invulnerable > 0 || this.bopGuard > 0) return false;
      this.startTumble(T.tumble, dir * 74, -(218 + 8 * Math.min(18, power)));
      this.bopGuard = 0.7;
      this.jumpCut = true;
      this.wantsDive = false;
      this.facing = -dir || 1;
      G.emit('bop', { player: this });
      return true;
    }
    startTumble(seconds, vx, vy) {
      this.state = 'tumble'; this.tumbleLeft = seconds;
      this.vx = vx; this.vy = vy; this.airTime = 0;
      this.leaveGround();
    }
    // out of the king's mouth, one way or another
    escape(seconds, vx, vy, invulnerable) {
      this.startTumble(seconds, vx, vy);
      this.invulnerable = invulnerable;
      this.aim = 0;
    }
    grabbedBy(holder) {
      this.state = 'grabbed'; this.holder = holder;
      this.leaveGround();
      this.aim = 0; this.vx = this.vy = 0;
    }
    letGo() {
      this.state = 'ok'; this.holder = null;
      this.airTime = 0; this.vy = -60; this.jumpCut = true; this.coyote = 0;
    }
  }

  G.Thunkling = Thunkling;
})();
