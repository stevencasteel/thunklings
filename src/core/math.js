// Small maths shared by every layer.
(function () {
  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  window.G.Maths = {
    TAU,
    clamp,
    sign: (v) => (v < 0 ? -1 : 1), // never 0: a direction
    approach: (v, target, step) => (v < target ? Math.min(v + step, target) : Math.max(v - step, target)),
    easeOut: (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3),
    easeOutBack(k, overshoot = 1.70158) {
      const u = clamp(k, 0, 1) - 1;
      return 1 + (overshoot + 1) * u * u * u + overshoot * u * u;
    },
    // A private random stream. Presentation uses these so it never disturbs the simulation's Math.random.
    createRandom(seed) {
      let s = seed >>> 0 || 1;
      return () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
  };
})();
