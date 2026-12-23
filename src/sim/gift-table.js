// Between courses the king burps up three bubbles. Jump into one to keep what's inside.
(function () {
  const G = window.G;
  const { clamp, easeOut } = G.Maths;
  const OFFERS = 3, REST_Y = 116, SINKS_AFTER = 4, TOUCH = 27;
  const SPOTS = [62, G.W / 2, G.W - 62]; // one by each log and one in front of his nose

  G.GiftTable = class GiftTable {
    constructor() { this.offers = []; }

    // returns false when he has nothing left to give
    lay(game) {
      const { x, y } = game.king.mouth;
      this.offers = this.choose(game).map((id, i) => ({ id, x, y, toX: SPOTS[i], t: 0, popped: false }));
      return this.offers.length > 0;
    }
    choose(game) {
      const wanted = Object.keys(G.GIFTS).filter((id) => (id === 'heart' ? game.hearts < G.HEARTS.max : game.giftLevel(id) < G.GIFTS[id].max));
      const picked = game.hearts <= 2 ? ['heart'] : [];
      while (picked.length < OFFERS && wanted.some((id) => !picked.includes(id))) {
        const id = wanted[(Math.random() * wanted.length) | 0];
        if (!picked.includes(id)) picked.push(id);
      }
      return picked;
    }
    clear() { this.offers = []; }
    pop() { for (const o of this.offers) o.popped = true; }

    // the bubbles drift out of his mouth, then sink slowly, so nobody is ever stuck here
    update(dt, { mouth }) {
      for (const o of this.offers) {
        o.t += dt;
        const k = easeOut(Math.min(1, o.t / 0.7));
        o.x = mouth.x + (o.toX - mouth.x) * k;
        o.y = mouth.y + (REST_Y - mouth.y) * k + Math.sin(o.t * 2.2) * 2.5 * k + clamp((o.t - SINKS_AFTER) * 4, 0, 40);
      }
    }
    touchedBy(p) { return p.active && this.offers.find((o) => o.t > 0.75 && Math.hypot(p.x - o.x, p.y - 11 - o.y) < TOUCH); }
  };
})();
