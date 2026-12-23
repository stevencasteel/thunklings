// The tongue. It leaps from catch to catch, so a crowd tossed in one thunk goes down in one lash.
//   phase: out (homing on its target) | in (reeling back along the path it took, dragging the catch)
(function () {
  const G = window.G;
  const K = G.KING;
  const MAX_CATCH = 12, GIVE_UP_AFTER = 1.6;

  class Tongue {
    constructor(king, target) {
      const { x, y } = king.mouth;
      Object.assign(this, { king, target, x, y, phase: 'out', t: 0, path: [], caught: [], hunting: !!target.isThunkling });
    }

    // where on an actor the tongue aims
    static aimPoint(actor) { return actor.isThunkling ? actor.y - 11 : actor.y - actor.height / 2; }

    // the nearest thing worth eating within range. `tongue` is set when it is already out: then it misses nothing.
    static nextBite(game, king, from, range, tongue = null) {
      const mouth = king.mouth;
      let best = null, nearest = range;
      for (const e of game.critters) {
        if (!e.edible || (e.state === 'air' && e.airTime < (tongue ? 0.05 : K.noticeTime))) continue;
        if (tongue ? Math.hypot(e.x - mouth.x, e.y - mouth.y) > king.reach * 1.25 : !king.canReach(e)) continue;
        const d = Math.hypot(e.x - from.x, e.y - e.height / 2 - from.y);
        if (d < nearest) { nearest = d; best = e; }
      }
      return best;
    }
    hop(game) { return Tongue.nextBite(game, this.king, this, K.chainHop, this); }

    // returns true once it is home
    update(dt, game) {
      this.t += dt;
      if (this.phase === 'out') { this.chase(dt, game); return false; }
      return this.reel(dt);
    }
    chase(dt, game) {
      const e = this.target;
      const escaped = e.isThunkling ? !e.airborne || e.invulnerable > 0 : !e.edible;
      if (escaped) { // back on the ground (or eaten, or snuffed) in time
        if (e.isThunkling) G.emit('whiff', { player: e });
        const next = this.hunting ? null : this.hop(game);
        if (next) this.target = next; else this.phase = 'in';
        return;
      }
      const ty = Tongue.aimPoint(e), dx = e.x - this.x, dy = ty - this.y;
      const d = Math.hypot(dx, dy), step = K.tongueOut * dt;
      if (d <= step + 5) { this.x = e.x; this.y = ty; this.snag(e, game); } else { this.x += (dx / d) * step; this.y += (dy / d) * step; }
      if (this.t > GIVE_UP_AFTER) this.phase = 'in';
    }

    snag(e, game) {
      if (e.isThunkling) { this.snagThunkling(e); return; }
      e.snagged(game);
      e.pathIndex = this.path.length;
      this.caught.push(e);
      G.emit('snag', { critter: e, count: this.caught.length, x: this.x, y: this.y });
      const next = this.caught.length < MAX_CATCH ? this.hop(game) : null;
      if (next) { this.path.push({ x: this.x, y: this.y }); this.target = next; } else this.phase = 'in';
    }
    snagThunkling(p) {
      this.phase = 'in';
      p.aim = 0;
      if (p.bubble) { // the king does not care for bubbles
        p.bubble = false;
        p.invulnerable = 1.2;
        G.emit('bubblePop', { player: p });
        return;
      }
      if (p.holder) { p.holder.robbed(); p.holder = null; }
      p.state = 'caught';
      p.pathIndex = this.path.length;
      this.caught.push(p);
      G.emit('snagPlayer', { player: p });
    }

    reel(dt) {
      const { path, caught } = this, mouth = this.king.mouth;
      const speed = caught.length && caught[0].isThunkling ? K.tongueInWithThunkling : K.tongueIn;
      let left = speed * dt * (1 + caught.length * 0.12);
      while (left > 0) {
        const to = path.length ? path[path.length - 1] : mouth, d = Math.hypot(to.x - this.x, to.y - this.y);
        if (d > left) { this.x += ((to.x - this.x) / d) * left; this.y += ((to.y - this.y) / d) * left; break; }
        this.x = to.x; this.y = to.y; left -= d;
        if (!path.length) return true;
        path.pop();
      }
      this.bundle();
      return false;
    }
    // the catch gathers on the tip as it passes
    bundle() {
      for (let i = 0; i < this.caught.length; i++) {
        const e = this.caught[i];
        if (this.path.length > e.pathIndex) continue;
        const angle = i * 2.4, r = Math.min(7, 2.2 * Math.sqrt(i));
        e.x = this.x + Math.cos(angle) * r;
        e.y = this.y + Math.sin(angle) * r + (e.isThunkling ? 10 : e.height / 2);
      }
    }
  }

  G.Tongue = Tongue;
})();
