// Cinderwisp: the one thing the king must not eat. It never stops bouncing, so snuff it with any wave.
(function () {
  const G = window.G;
  const { Critter, Drum, GROUND } = G;
  const { clamp, sign } = G.Maths;
  const SNUFFED_AT = 3, SNUFF_HEIGHT = 24, SNUFF_SCORE = 150;

  Critter.species.wisp = class Cinderwisp extends Critter {
    get edible() { return !this.dead && this.state === 'hop' && this.t > 0.08; }
    get onSkin() { return super.onSkin || (this.state === 'hop' && GROUND.y - this.y < SNUFF_HEIGHT); }
    canToss() { return true; }
    toss(power, dir, game, by) { this.snuff(game, by); }
    onWave(wave, power, game) { if (power >= SNUFFED_AT) this.snuff(game, wave.owner); }
    snuff(game, by) {
      if (this.dead) return;
      this.dead = true;
      if (by && by.isThunkling) game.addScore(SNUFF_SCORE);
      G.emit('snuff', { critter: this, by, points: SNUFF_SCORE });
    }
    prowl() { this.set('hop'); this.vy = -210; return false; }
    act(dt, game) {
      this.vy += 560 * dt;
      this.y += this.vy * dt;
      this.x += this.dir * this.spec.speed * dt;
      if (this.x < Critter.LEFT + 8 || this.x > Critter.RIGHT - 8) { this.x = clamp(this.x, Critter.LEFT + 8, Critter.RIGHT - 8); this.dir *= -1; }
      const ground = Drum.y(this.x);
      if (ground - this.y < SNUFF_HEIGHT) this.feelWaves(game);
      if (this.dead) return;
      if (this.vy > 0 && this.y >= ground) { this.y = ground; this.vy = -215; this.t = 0; this.stretch(1.3, 0.7); Drum.dent(this.x, 1.6, 10); }
      for (const p of game.players) {
        const away = sign(p.x - this.x);
        if (p.active && p.state !== 'grabbed' && Math.hypot(p.x - this.x, p.y - 10 - (this.y - 6)) < 13 && p.bop(away, 6)) this.dir = -away;
      }
    }
  };
})();
