// Dripstone shaken loose by a rampage. A warning first, then it lands like a small thunk.
(function () {
  const G = window.G;
  const { Drum } = G;
  const { sign } = G.Maths;
  const POWER = 8.5, LENGTH = 16;

  G.FallingRock = class FallingRock {
    constructor(x) { Object.assign(this, { x, y: 38, vy: 0, t: 0, state: 'warn', warnTime: 0.95, dead: false, seed: (x * 13) | 0 }); }
    update(dt, game) {
      this.t += dt;
      if (this.state === 'warn') { if (this.t > this.warnTime) { this.state = 'fall'; this.t = 0; } return; }
      this.vy = Math.min(480, this.vy + 900 * dt);
      this.y += this.vy * dt;
      const ground = Drum.y(this.x);
      if (this.y + LENGTH >= ground) this.land(ground, game);
    }
    land(ground, game) {
      this.dead = true;
      Drum.thunk(this.x, POWER, { kind: 'rock' });
      game.tossNear(this.x, 11, 9, null);
      for (const p of game.players) if (p.grounded && !p.perch && Math.abs(p.x - this.x) < 13) p.bop(sign(p.x - this.x), 9);
      G.emit('rockHit', { x: this.x, y: ground });
    }
  };
})();
