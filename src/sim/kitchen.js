// The kitchen: which critter walks out of which log, and when, and what the king is craving.
(function () {
  const G = window.G;
  const { GROUND } = G;
  const DEBUTS = 2, RUSH = 4; // a course opens with its new ingredient, and its first few arrive fast

  G.Kitchen = class Kitchen {
    constructor() { Object.assign(this, { nextIn: 0, served: 0, cravingIn: 0, side: 0 }); }

    open(delay) { this.nextIn = delay; this.served = 0; }
    close() { this.nextIn = Infinity; }

    update(dt, game) {
      this.nextIn -= dt;
      if (this.nextIn <= 0 && this.crowd(game.critters) < game.menu.crowd) {
        this.serve(game);
        const { every } = game.menu;
        this.nextIn = this.served < RUSH ? 0.55 : every * (game.king.hangry ? 0.7 : 1) * (game.playerCount > 1 ? G.DUO.every : 1);
      }
      if (game.course > 0 && game.state === 'play' && !game.king.craving && (this.cravingIn -= dt) <= 0) this.crave(game);
    }
    crowd(critters) {
      let n = 0;
      for (const e of critters) if (!e.dead) n += e.spec.crowd || 1;
      return n;
    }

    serve(game) {
      const type = this.pick(game), fromRight = this.side++ % 2 === 1;
      const x = type === 'bat' ? 80 + Math.random() * (G.W - 160) : fromRight ? GROUND.right - 2 : GROUND.left + 2;
      game.critters.push(G.Critter.create(type, x, fromRight ? -1 : 1));
      this.served++;
    }
    pick({ menu: { debut, pool, cap = {} }, critters }) {
      if (debut && this.served < DEBUTS) return debut;
      const count = (type) => critters.reduce((n, e) => n + (e.type === type && !e.dead ? 1 : 0), 0);
      const types = Object.keys(pool).filter((type) => !cap[type] || count(type) < cap[type]);
      let r = Math.random() * types.reduce((sum, type) => sum + pool[type], 0);
      for (const type of types) { r -= pool[type]; if (r <= 0) return type; }
      return types[0];
    }

    // one critter on his mind, worth double
    crave({ critters, king }) {
      const tempting = critters.filter((e) => !e.dead && e.spec.craved !== false);
      if (!tempting.length) { this.cravingIn = 1; return; }
      king.craving = tempting[(Math.random() * tempting.length) | 0].dish;
      G.emit('craving');
    }
  };
})();
