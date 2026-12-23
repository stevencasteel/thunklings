// Dangler: drops from the ceiling to carry a thunkling up to tongue height. Thunk to break free.
//   its own states: hang | swoop | carry | flee
(function () {
  const G = window.G;
  const { Critter, Drum, GROUND } = G;
  const { clamp, sign } = G.Maths;
  const ROOST_Y = 38, SWOOP_SPEED = 300, AIM_TIME = 0.9;
  const CARRY_LEFT = GROUND.left + 21, CARRY_RIGHT = GROUND.right - 21;

  Critter.species.bat = class Dangler extends Critter {
    constructor(type, x, dir) {
      super(type, x, dir);
      this.state = 'hang';
      this.y = ROOST_Y;
      this.cooldown = 1.6 + Math.random();
      this.roostX = x;
      this.held = null;
    }
    get edible() { return super.edible || (!this.dead && (this.state === 'carry' || this.state === 'flee')); }

    act(dt, game) {
      if (this.state === 'hang') this.watch(dt, game);
      else if (this.state === 'swoop') this.swoop(dt, game);
      else if (this.state === 'carry') this.carry(dt, game);
      else this.returnToRoost(dt);
    }
    watch(dt, game) {
      this.cooldown -= dt;
      const prey = game.nearestThunkling(this.x, 130);
      if (this.cooldown < AIM_TIME && prey && prey.state === 'ok') this.aim = { x: prey.x, y: prey.y - 12, k: clamp(1 - this.cooldown / AIM_TIME, 0, 1) };
      else { this.aim = null; this.cooldown = Math.max(this.cooldown, AIM_TIME); }
      if (this.cooldown > 0 || !this.aim) return;
      const angle = Math.atan2(this.aim.y - this.y, this.aim.x - this.x);
      this.vx = Math.cos(angle) * SWOOP_SPEED;
      this.vy = Math.sin(angle) * SWOOP_SPEED;
      this.dir = sign(this.vx);
      this.set('swoop');
      G.emit('swoop', { critter: this });
    }
    swoop(dt, game) {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      const catchable = (p) => p.active && p.state === 'ok' && p.invulnerable <= 0 && Math.hypot(p.x - this.x, p.y - 14 - this.y) < 18;
      const prey = game.players.find(catchable);
      if (prey) {
        this.held = prey;
        prey.grabbedBy(this);
        this.aim = null;
        this.set('carry');
        G.emit('grab', { critter: this, player: prey });
      } else if (this.y > Drum.y(this.x) - 12 || this.t > 1.1 || this.x < Critter.LEFT || this.x > Critter.RIGHT) { this.aim = null; this.set('flee'); }
    }
    carry(dt, game) {
      const p = this.held;
      this.dir = sign(game.king.x - this.x);
      this.x = clamp(this.x + this.dir * 34 * dt, CARRY_LEFT, CARRY_RIGHT);
      this.y = Math.max(90, this.y - 74 * dt) + Math.sin(this.anim * 16) * 0.25;
      p.x = this.x; p.y = this.y + 20; p.airTime += dt; p.facing = this.dir;
      if (this.t > 2.8) this.release(game, false);
    }
    returnToRoost(dt) {
      const dx = clamp(this.roostX, 60, G.W - 60) - this.x;
      this.x += clamp(dx, -90 * dt, 90 * dt);
      this.y -= 92 * dt;
      this.dir = sign(clamp(this.roostX, 60, G.W - 60) - this.x);
      if (this.y > ROOST_Y) return;
      this.y = ROOST_Y;
      this.set('hang');
      this.cooldown = 2.4 + Math.random() * 1.4;
      this.roostX = 66 + Math.random() * (G.W - 132);
    }
    release(game, kicked) {
      const p = this.held;
      this.held = null;
      if (p) { p.letGo(); if (kicked) p.startDive(); }
      if (!kicked) { this.set('flee'); return; }
      this.toss(4, 0, game, p);
      G.emit('breakFree', { player: p, critter: this });
    }
    blowAway(kingX) { if (this.held) this.release(null, false); super.blowAway(kingX); }
    // the tongue took one of the pair: the bat drops its passenger, or the passenger loses the bat
    snagged(game) { if (this.held) this.release(game, false); super.snagged(); }
    robbed() { this.held = null; this.set('flee'); }
  };
})();
