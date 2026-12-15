// World-space visual effects: particles, dust, smoke puffs, ambient motes, screen flash and
// vignette. Game logic calls the spawn helpers (burst/dust/debris/puff) and emits events
// (see G.emit calls in game.js / entities.js); this module may also subscribe to those events.
(function () {
  const G = window.G;
  const W = G.W, H = G.H;

  const FX = (G.FX = {
    particles: [],
    puffs: [],
    motes: [],

    init() {
      this.motes = Array.from({ length: 40 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 0.6 + 0.2, ph: Math.random() * 6 }));
    },
    clear() { this.particles = []; this.puffs = []; },

    // ------------------------------------------------------------ spawners
    burst(x, y, n, cols) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 120;
        this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.4 + Math.random() * 0.4, max: 0.8, col: cols[i % cols.length], s: 1 + Math.random() * 1.5, g: 380 });
      }
    },
    dust(x, y, n, col = '#b9a6c9') {
      for (let i = 0; i < n; i++) this.particles.push({ x: x + (Math.random() - 0.5) * 8, y: y - 1, vx: (Math.random() - 0.5) * 60, vy: -Math.random() * 30, life: 0.35, max: 0.35, col, s: 1.5, g: 60 });
    },
    // chips knocked off the underside of a ledge by a head bump
    debris(x, y, n = 4, col = '#8a6a5a') {
      for (let i = 0; i < n; i++) this.particles.push({ x: x + (Math.random() - 0.5) * 8, y, vx: (Math.random() - 0.5) * 30, vy: 20 + Math.random() * 30, life: 0.4, max: 0.4, col, s: 1.5, g: 300 });
    },
    puff(x, y) { this.puffs.push({ x, y, t: 0 }); },

    // ------------------------------------------------------------ update
    // world effects freeze during hit-stop; ambient motes always drift
    update(dt) {
      for (const q of this.particles) { q.life -= dt; q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; }
      this.particles = this.particles.filter((q) => q.life > 0);
      for (const f of this.puffs) f.t += dt;
      this.puffs = this.puffs.filter((f) => f.t < 0.6);
    },
    ambient(dt, t) {
      for (const mo of this.motes) { mo.y -= mo.s * 8 * dt; mo.x += Math.sin(t + mo.ph) * 3 * dt; if (mo.y < 0) { mo.y = H; mo.x = Math.random() * W; } }
    },

    // ------------------------------------------------------------ drawing (world layer, logical coords)
    drawAmbient(c, t) {
      for (const mo of this.motes) {
        c.globalAlpha = 0.3 + 0.3 * Math.sin(t * 2 + mo.ph);
        c.fillStyle = mo.ph > 3 ? '#5ef0d4' : '#f08ad8';
        c.fillRect(mo.x | 0, mo.y | 0, 1, 1);
      }
      c.globalAlpha = 1;
    },
    drawPuffs(c) { if (G.Art.puff) for (const f of this.puffs) G.Art.puff(c, f); },
    drawParticles(c) {
      for (const q of this.particles) {
        c.globalAlpha = Math.max(0, q.life / q.max);
        c.fillStyle = q.col; c.fillRect(q.x | 0, q.y | 0, q.s, q.s);
      }
      c.globalAlpha = 1;
    },
    drawPost(c, game) {
      if (game.flashT > 0) { c.fillStyle = `rgba(255,240,200,${game.flashT * 2})`; c.fillRect(0, 0, W, H); }
      c.drawImage(vignette(), 0, 0, W, H);
    },
  });

  // vignette pre-rendered once per display scale
  let vig = null;
  function vignette() {
    const s = (G.Main && G.Main.scale) || 1;
    if (vig && vig.s === s) return vig.cv;
    const cv = document.createElement('canvas'); cv.width = W * s; cv.height = H * s;
    const g = cv.getContext('2d'); g.scale(s, s);
    const vg = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    vig = { s, cv };
    return cv;
  }

  // camera shake offset in logical px (main.js applies it to the world layer only)
  FX.shakeOffset = function (game) {
    const sh = game.shake;
    if (sh <= 0) return [0, 0];
    return [(Math.random() - 0.5) * sh * 14, (Math.random() - 0.5) * sh * 14];
  };
})();
