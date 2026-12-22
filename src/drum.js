// The drum: the elastic stone skin everything stands on.
//
// A thunk becomes two travelling pulses. Pulses fade with distance, bounce off the logs, add up
// when they overlap, die on ice, and toss whatever is standing where their crest passes. The
// height of the ground at any x is one function, Drum.y(x), used by physics and drawing alike.
(function () {
  const G = window.G;
  const S = G.SKIN, V = G.WAVE;
  const NODE = 4, N = Math.ceil((S.x1 - S.x0) / NODE);
  const bell = (u) => (u <= -1 || u >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * u));
  let ids = 1;

  const D = (G.Drum = {
    pulses: [], dents: [], later: [],
    ice: new Float32Array(N),        // seconds of frost left per 4 px node
    energy: 0,                       // 0..1: how loud the drum has been lately (the cave glows with it)
    sagX: G.W / 2, sagA: 0, sagW: 50,    // the king's weight

    reset() {
      this.pulses = []; this.dents = []; this.later = [];
      this.ice.fill(0); this.energy = 0;
    },

    // ground height at x (screen y, so smaller = higher)
    y(x) {
      let h = S.y + this.sagA * bell((x - this.sagX) / this.sagW);
      for (const p of this.pulses) h -= p.a * bell((x - p.x) / p.w);
      for (const d of this.dents) {
        const k = bell((x - d.x) / d.w);
        if (k) h += d.a * k * Math.exp(-6.5 * d.t) * Math.cos(21 * d.t);
      }
      return h;
    },
    // how high the skin is riding above rest right now
    lift(x) { let a = 0; for (const p of this.pulses) a += p.a * bell((x - p.x) / p.w); return a; },

    node: (x) => Math.max(0, Math.min(N - 1, Math.floor((x - S.x0) / NODE))),
    isIce(x) { return x > S.x0 && x < S.x1 && this.ice[this.node(x)] > 0; },
    freeze(x, r = 6, t = 7) { for (let i = this.node(x - r), e = this.node(x + r); i <= e; i++) this.ice[i] = Math.max(this.ice[i], t); },
    crackIce(x, r) {
      let n = 0;
      for (let i = this.node(x - r), e = this.node(x + r); i <= e; i++) if (this.ice[i] > 0) { this.ice[i] = 0; n++; }
      if (n) G.emit('iceBreak', { x, n });
      return n;
    },

    // a dimple with no travelling wave: footfalls, landings, critters plopping down
    dent(x, a, w = 16) { this.dents.push({ x, a, w, t: 0 }); if (this.dents.length > 24) this.dents.shift(); },

    // the real thing. kind: 'thunk' (owner = player) | 'king' | 'rock'
    thunk(x, a, o = {}) {
      const kind = o.kind || 'thunk', group = ids++;
      const w = 13 + a * 0.75, reach = o.reach || 90 + a * 9;
      for (const dir of [-1, 1]) {
        this.pulses.push({ x: x + dir * 4, dir, a, a0: a, w, reach, kind, owner: o.owner || null, group, hit: new Set(), echo: 0, under: false });
      }
      this.dent(x, 3 + a * 0.75, 15 + a);
      this.energy = Math.min(1, this.energy + a / 22);
      this.crackIce(x, 10 + a);
      G.emit('thunk', { x, a, kind, owner: o.owner || null, aftershock: !!o.aftershock });
    },
    thunkLater(delay, x, a, o) { this.later.push({ delay, x, a, o }); },

    update(dt) {
      const g = G.Game;
      this.energy = Math.max(0, this.energy - dt * 1.1);
      for (const d of this.dents) d.t += dt;
      this.dents = this.dents.filter((d) => d.t < 0.9);
      for (const l of this.later) if ((l.delay -= dt) <= 0) this.thunk(l.x, l.a, l.o);
      this.later = this.later.filter((l) => l.delay > 0);
      for (let i = 0; i < N; i++) if (this.ice[i] > 0) this.ice[i] = Math.max(0, this.ice[i] - dt);

      const keep = g.gifts.echo ? 1 : V.echo, king = g.king;
      for (const p of this.pulses) {
        p.x0 = p.x;
        p.x += p.dir * V.speed * dt;
        p.a *= Math.exp((-V.speed * dt) / p.reach);
        if (p.x <= S.x0 || p.x >= S.x1) {
          p.x = p.x <= S.x0 ? S.x0 : S.x1;
          p.dir *= -1; p.a *= p.echo ? V.echo : keep; p.echo++; p.hit = new Set();
          if (p.a > 3) G.emit('echo', { x: p.x, a: p.a });
        }
        // the king is heavy: waves lose power squeezing past underneath him
        if (king && king.grounded && p.kind !== 'king' && (p.x0 - king.x) * (p.x - king.x) <= 0) p.a *= V.kingDamp;
        // frost is rigid: a strong wave shatters it and limps on, a weak one just stops
        if (this.isIce(p.x) && !p.echoIce) {
          if (p.a >= 9) { this.crackIce(p.x, 14); p.a *= 0.6; } else { p.a = 0; G.emit('iceStop', { x: p.x }); }
        }
      }
      // two crests meeting head-on: CLAP. Everything standing there goes straight up.
      for (let i = 0; i < this.pulses.length; i++) for (let j = i + 1; j < this.pulses.length; j++) {
        const p = this.pulses[i], q = this.pulses[j];
        if (p.dir === q.dir || p.group === q.group) continue;
        if ((p.x0 - q.x0) * (p.x - q.x) > 0 || p.a < 5 || q.a < 5) continue;
        const x = (p.x + q.x) / 2;
        if (x < S.x0 + 12 || x > S.x1 - 12) continue;
        this.dent(x, -(p.a + q.a) * 0.7, 20);
        g.onClap(x, p.a + q.a, p, q);
      }
      this.pulses = this.pulses.filter((p) => p.a >= V.min && p.echo < 4);
    },

    // call fn(actorX, ...) for each pulse whose crest crossed x this step
    crossing(x, who, fn) {
      for (const p of this.pulses) {
        if (p.x0 === undefined || p.hit.has(who)) continue;
        if ((p.x0 - x) * (p.x - x) > 0) continue;
        p.hit.add(who);
        fn(p, this.lift(x));
      }
    },
  });
  D.NODE = NODE; D.N = N;
})();
