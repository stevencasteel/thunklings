// Stingwing: already airborne. It hunts you, so walk it past the king.
//   its own states: fly | aim | dive | rise
(function () {
  const G = window.G;
  const { Critter, Drum, GROUND } = G;
  const { clamp, approach, sign } = G.Maths;
  const DIVE_SPEED = 215;

  Critter.species.sting = class Stingwing extends Critter {
    constructor(type, x, dir) {
      super(type, x, dir);
      this.state = 'fly';
      this.y = GROUND.y - 40;
      this.cruiseY = GROUND.y - 40 - Math.random() * 10;
    }
    get edible() { return super.edible || (!this.dead && (this.state === 'fly' || this.state === 'dive')); }

    act(dt, game) {
      const prey = game.nearestThunkling(this.x);
      if (this.state === 'fly') this.stalk(dt, prey);
      else if (this.state === 'aim') this.takeAim(prey);
      else if (this.state === 'dive') this.strike(dt, game);
      else this.climb(dt);
      // a thunkling diving through a stingwing knocks it flat
      for (const p of game.players) {
        if (p.state === 'slam' && p.t > G.THUNKLING.diveHang && Math.abs(p.x - this.x) < 15 && Math.abs(p.y - this.y) < 16) { this.aim = null; this.toss(6, 0, game, p); return; }
      }
    }
    stalk(dt, prey) {
      const dx = (prey ? prey.x : G.W / 2) - this.x;
      this.vx = approach(this.vx, sign(dx) * this.spec.speed * (Math.abs(dx) > 40 ? 1.5 : 0.7), 120 * dt);
      this.dir = sign(this.vx);
      this.x = clamp(this.x + this.vx * dt, Critter.LEFT, Critter.RIGHT);
      this.y += (this.cruiseY + Math.sin(this.anim * 3.1) * 6 - this.y) * Math.min(1, dt * 2.4);
      this.cooldown -= dt;
      if (!prey || this.cooldown > 0 || Math.abs(dx) >= 62 || prey.state !== 'ok') return;
      this.set('aim');
      this.aim = { x: prey.x, y: prey.y - 9 };
      this.dir = sign(dx);
      G.emit('stingAim', { critter: this });
    }
    takeAim(prey) {
      if (prey && this.t < 0.32) { this.aim.x = prey.x; this.aim.y = prey.y - 9; }
      if (this.t <= 0.52) return;
      const angle = Math.atan2(this.aim.y - (this.y - 6), this.aim.x - this.x);
      this.vx = Math.cos(angle) * DIVE_SPEED;
      this.vy = Math.sin(angle) * DIVE_SPEED;
      this.set('dive');
    }
    strike(dt, game) {
      this.x = clamp(this.x + this.vx * dt, Critter.LEFT, Critter.RIGHT);
      this.y += this.vy * dt;
      for (const p of game.players) if (p.active && p.state !== 'slam' && Math.hypot(p.x - this.x, p.y - 10 - (this.y - 6)) < 14 && p.bop(sign(this.vx), 8)) this.set('rise');
      if (this.t > 0.42 || this.y > Drum.y(this.x) - 3) this.set('rise');
    }
    climb(dt) {
      this.aim = null;
      this.y -= 70 * dt;
      if (this.y > this.cruiseY) return;
      this.set('fly');
      this.cooldown = 1.7 + Math.random() * 1.3;
      this.vx = 0;
    }
  };
})();
