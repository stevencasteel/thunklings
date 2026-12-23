// The drum: the elastic stone skin everything stands on.
//
// A thunk becomes two travelling waves. Waves fade with distance, bounce off the logs, add up
// when they overlap, die on ice, and toss whatever is standing where their crest passes. The
// height of the ground at any x is one function, Drum.y(x), used by physics and drawing alike.
(function () {
  const G = window.G;
  const { GROUND, WAVES, Lists } = G;
  const FROST_CELL = 4, FROST_CELLS = Math.ceil((GROUND.right - GROUND.left) / FROST_CELL);
  const FROST_BREAKS_AT = 9; // a wave this strong shatters ice instead of dying on it
  const MAX_DENTS = 24;
  const bell = (u) => (u <= -1 || u >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * u));
  const cellAt = (x) => Math.max(0, Math.min(FROST_CELLS - 1, Math.floor((x - GROUND.left) / FROST_CELL)));
  let nextGroup = 1;

  G.Drum = {
    FROST_CELL, FROST_CELLS,
    waves: [],
    dents: [],
    aftershocks: [],
    frost: new Float32Array(FROST_CELLS), // seconds of ice left per cell
    energy: 0,                            // 0..1: how loud the drum has been lately (the cave glows with it)
    sag: { x: G.W / 2, depth: 0, width: 50 }, // the king's weight

    reset() {
      this.waves.length = this.dents.length = this.aftershocks.length = 0;
      this.frost.fill(0);
      this.energy = 0;
    },

    // ground height at x (screen y, so smaller = higher). Called hundreds of times a frame.
    y(x) {
      const { sag, waves, dents } = this;
      let y = GROUND.y + sag.depth * bell((x - sag.x) / sag.width);
      for (let i = 0; i < waves.length; i++) { const w = waves[i]; y -= w.power * bell((x - w.x) / w.width); }
      for (let i = 0; i < dents.length; i++) {
        const d = dents[i], k = bell((x - d.x) / d.width);
        if (k) y += d.depth * k * d.decay * d.swing;
      }
      return y;
    },
    // how high the waves alone are lifting the skin at x
    lift(x) {
      let up = 0;
      for (const w of this.waves) up += w.power * bell((x - w.x) / w.width);
      return up;
    },
    // how far a wave of this power carries before it can no longer toss a light critter
    tossReach: (power) => Math.log(power / WAVES.toss) * (WAVES.reach + power * WAVES.reachPerPower),

    // the king leans on the skin
    press(x, width, depth, ease) {
      this.sag.x = x;
      this.sag.width = width;
      this.sag.depth += (depth - this.sag.depth) * ease;
    },

    isIce(x) { return x > GROUND.left && x < GROUND.right && this.frost[cellAt(x)] > 0; },
    freeze(x, radius, seconds) {
      for (let i = cellAt(x - radius), end = cellAt(x + radius); i <= end; i++) this.frost[i] = Math.max(this.frost[i], seconds);
    },
    crackIce(x, radius) {
      let cells = 0;
      for (let i = cellAt(x - radius), end = cellAt(x + radius); i <= end; i++) if (this.frost[i] > 0) { this.frost[i] = 0; cells++; }
      if (cells) G.emit('iceBreak', { x, cells });
    },

    // a dimple with no travelling wave: landings, critters plopping down
    dent(x, depth, width = 16) {
      this.dents.push({ x, depth, width, t: 0, decay: 1, swing: 1 });
      if (this.dents.length > MAX_DENTS) this.dents.shift();
    },

    // The real thing. kind: 'thunk' (owner = a thunkling) | 'king' | 'rock'
    thunk(x, power, { kind = 'thunk', owner = null, aftershock = false, reach = WAVES.reach + power * WAVES.reachPerPower } = {}) {
      const group = nextGroup++, width = 13 + power * 0.75;
      for (const dir of [-1, 1]) {
        this.waves.push({ x: x + dir * 4, prevX: undefined, dir, power, width, reach, kind, owner, group, touched: new Set(), echoes: 0 });
      }
      this.dent(x, 3 + power * 0.75, 15 + power);
      this.energy = Math.min(1, this.energy + power / 22);
      this.crackIce(x, 10 + power);
      G.emit('thunk', { x, power, kind, owner, aftershock });
    },
    aftershock(delay, x, power, owner) { this.aftershocks.push({ delay, x, power, owner }); },

    update(dt, game) {
      this.energy = Math.max(0, this.energy - dt * 1.1);
      this.settle(dt);
      for (const a of this.aftershocks) if ((a.delay -= dt) <= 0) this.thunk(a.x, a.power, { owner: a.owner, aftershock: true });
      Lists.keep(this.aftershocks, (a) => a.delay > 0);
      for (const wave of this.waves) this.travel(wave, dt, game);
      this.clapTogether(game);
      Lists.keep(this.waves, (w) => w.power >= WAVES.faintest && w.echoes < 4);
    },
    settle(dt) {
      for (const d of this.dents) {
        d.t += dt;
        d.decay = Math.exp(-6.5 * d.t);
        d.swing = Math.cos(21 * d.t);
      }
      Lists.keep(this.dents, (d) => d.t < 0.9);
      for (let i = 0; i < FROST_CELLS; i++) if (this.frost[i] > 0) this.frost[i] = Math.max(0, this.frost[i] - dt);
    },
    travel(w, dt, { king, gifts }) {
      w.prevX = w.x;
      w.x += w.dir * WAVES.speed * dt;
      w.power *= Math.exp((-WAVES.speed * dt) / w.reach);
      if (w.x <= GROUND.left || w.x >= GROUND.right) { // bounce off a log
        w.x = w.x <= GROUND.left ? GROUND.left : GROUND.right;
        w.dir *= -1;
        w.power *= gifts.echo && !w.echoes ? 1 : WAVES.echoKeep;
        w.echoes++;
        w.touched.clear();
        if (w.power > 3) G.emit('echo');
      }
      // the king is heavy: waves lose power squeezing past underneath him
      if (king && king.grounded && w.kind !== 'king' && (w.prevX - king.x) * (w.x - king.x) <= 0) w.power *= WAVES.underKing;
      // frost is rigid: a strong wave shatters it and limps on, a weak one just stops
      if (this.isIce(w.x)) {
        if (w.power >= FROST_BREAKS_AT) { this.crackIce(w.x, 14); w.power *= 0.6; } else { w.power = 0; G.emit('iceStop', { x: w.x }); }
      }
    },
    // two crests meeting head-on: CLAP. Everything standing there goes straight up.
    clapTogether(game) {
      const { waves } = this;
      for (let i = 0; i < waves.length; i++) for (let j = i + 1; j < waves.length; j++) {
        const a = waves[i], b = waves[j];
        if (a.dir === b.dir || a.group === b.group) continue;
        if ((a.prevX - b.prevX) * (a.x - b.x) > 0 || a.power < 5 || b.power < 5) continue;
        const x = (a.x + b.x) / 2;
        if (x < GROUND.left + 12 || x > GROUND.right - 12) continue;
        this.dent(x, -(a.power + b.power) * 0.7, 20);
        game.onClap(x, a, b);
      }
    },

    // call onWave(wave, power) for each wave whose crest crossed x this step, once per visitor
    crossing(x, visitor, onWave) {
      for (const w of this.waves) {
        if (w.prevX === undefined || w.touched.has(visitor)) continue;
        if ((w.prevX - x) * (w.x - x) > 0) continue;
        w.touched.add(visitor);
        onWave(w, this.lift(x));
      }
    },
  };
})();
