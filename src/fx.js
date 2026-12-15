// World-space visual effects: particles (glow dots, streak sparks, 4-point stars, chunky outlined
// shards, big faceted crystal chunks, soft dust, confetti), shockwave rings, impact flashes (painted
// kick stars with chain pips, spiky stars, halos, light rays, pillars, crescents), colour smear
// trails on kicked critters, speed lines on the leaping boss, the boss wind-up (dust vortex, glowing
// ledge cracks, rising embers), running / landing dust, the falling-stalactite trickles and shatters,
// phase-change ceiling fall and "breathing", ambient motes and boss-arena embers, the victory
// celebration (confetti, curling ribbons, spinning coins, gems, sparkle bursts), the screen flash,
// knockout tint + vignette and the camera (directional, decaying shake plus a sprung kick-back).
// Game logic calls the spawn helpers (burst/dust/debris/puff) and emits events (see G.emit calls in
// game.js / entities.js); most effects here are driven by subscribing to those events.
// Layers (render.js): drawUnder (behind actors: wind-up cracks, kick smears, the earlier chain
// links' fading stars, shockwaves, knockout backlight) -> drawPuffs -> drawParticles -> drawOver ->
// drawKickFX (the newest kick star and its ring, right under the kicked critters) -> drawPost
// (screen space). ui.js calls drawCelebration on the results screen, behind its tablet.
// Cost model (headless software raster): stroked rings are nearly free, image blits cost by
// destination area and rotated blits ~3x more, so glows stay small, big shapes are thin strokes or
// rays, big sprites are pre-rendered at boot and spinning chunks use pre-rotated frames.
// Every list is capped. FX uses its own RNG so it never disturbs the gameplay random stream.
(function () {
  const G = window.G;
  const W = G.W, H = G.H;
  const TAU = Math.PI * 2;
  const CAP = 640, RING_CAP = 48, FLASH_CAP = 48, WAVE_CAP = 12, EMBERS = 26;
  const HUD_Y = 18; // confetti and celebration glimmers never enter the top HUD band

  // ------------------------------------------------------------ private RNG (reseeded on QA reset)
  let rs = 0x5eed1;
  const rnd = () => {
    rs = (rs + 0x6d2b79f5) | 0;
    let t = Math.imul(rs ^ (rs >>> 15), 1 | rs);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rr = (a, b) => a + (b - a) * rnd();
  const pick = (a) => a[(rnd() * a.length) | 0];
  const ease = (k) => 1 - (1 - k) * (1 - k) * (1 - k);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ------------------------------------------------------------ palettes
  const HOT = ['#ffffff', '#fff3b0', '#ffd166'];
  const WARM = ['#fff3b0', '#ffd166', '#ffb347', '#ff8a3d'];
  const CRYSTAL = ['#5ef0d4', '#2fbfae', '#b98cff', '#8a5ae0', '#d9fff7'];
  const STONE = ['#a8927c', '#86705f', '#655349', '#8fbf4a'];
  const ROCK = ['#9d8c9c', '#7c6a82', '#5f5068', '#b3a2ad'];
  const ICE = ['#e6fbff', '#bff0ff', '#8fe3ff', '#6fc6f0'];
  const CONFETTI = ['#ffd166', '#ff7ab8', '#5ef0d4', '#c77dff', '#ffffff', '#ffb347', '#7dffb0', '#8fb8ff'];
  const DUST = '#c4b2d2';
  const RUN_DUST = '#d2bfc9';      // warm grey-lilac: reads on the purple floor bricks
  const CEIL_DUST = ['#b8a6b8', '#a594a8', '#c9b8c4'];
  const TRICKLE = ['#d8c8d4', '#c9b8c8', '#e4d6dc'];
  const EMBER_COL = ['#ff8a3a', '#ffb347', '#ff5a3a', '#ffd27a'];
  // a kicked critter's smear colour (vivid version of its body colour)
  const TINT = { grub: '#d2dc3c', quill: '#b77dff', sting: '#ffcf3a', mole: '#e0a070', rime: '#8fe8ff', bat: '#a070ff', blob: '#4ff0a8', mini: '#4ff0a8' };
  // chain heat: gold -> orange -> red -> crimson -> magenta
  const LINK_COL = ['#ffd84a', '#ffd84a', '#ff9a2a', '#ff5a2a', '#ff3a4a', '#ff3a7a', '#ff4ab0'];
  const LINK_RING = ['#fff1b8', '#fff1b8', '#ffd09a', '#ffa47a', '#ff8a8a', '#ff8ab8', '#ff9ad8'];

  // ------------------------------------------------------------ colour helpers
  const rgbCache = Object.create(null);
  function rgb(col) {
    let v = rgbCache[col];
    if (v) return v;
    let h = typeof col === 'string' && col[0] === '#' ? col.slice(1) : 'ffffff';
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h.slice(0, 6), 16) || 0;
    return (rgbCache[col] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]);
  }
  const rgba = (c, a) => { const v = rgb(c); return `rgba(${v[0]},${v[1]},${v[2]},${a})`; };
  const mixCache = Object.create(null);
  const mix = (c, d, k) => {
    const key = c + d + k;
    const m = mixCache[key];
    if (m) return m;
    const a = rgb(c), b = rgb(d);
    const h = (i) => Math.round(a[i] + (b[i] - a[i]) * k).toString(16).padStart(2, '0');
    return (mixCache[key] = '#' + h(0) + h(1) + h(2));
  };

  // ------------------------------------------------------------ cached sprites
  const SPR = new Map();
  function cached(key, w, h, draw) {
    let cv = SPR.get(key);
    if (!cv) {
      cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      draw(cv.getContext('2d'), w, h);
      SPR.set(key, cv);
    }
    return cv;
  }
  // additive glow dot: white-hot core fading through the colour (visible core ~ 40% of radius)
  const glowSpr = (col) => cached('g' + col, 64, 64, (g, s) => {
    const r = s / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, rgba(mix(col, '#ffffff', 0.85), 1));
    gr.addColorStop(0.14, rgba(mix(col, '#ffffff', 0.35), 0.95));
    gr.addColorStop(0.34, rgba(col, 0.5));
    gr.addColorStop(0.62, rgba(col, 0.14));
    gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  // big soft halo (screen flash, flash cores)
  const haloSpr = (col) => cached('h' + col, 128, 128, (g, s) => {
    const r = s / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, rgba(mix(col, '#ffffff', 0.6), 1));
    gr.addColorStop(0.25, rgba(col, 0.55));
    gr.addColorStop(0.6, rgba(col, 0.16));
    gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  // soft dust / smoke puff (normal blend)
  const softSpr = (col) => cached('s' + col, 48, 48, (g, s) => {
    const r = s / 2, gr = g.createRadialGradient(r, r * 0.9, 0, r, r, r);
    gr.addColorStop(0, rgba(mix(col, '#ffffff', 0.25), 0.97));
    gr.addColorStop(0.42, rgba(col, 0.72));
    gr.addColorStop(0.78, rgba(col, 0.22));
    gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  // 4-point sparkle
  const starSpr = (col) => cached('t' + col, 64, 64, (g, s) => {
    const r = s / 2;
    let gr = g.createRadialGradient(r, r, 0, r, r, r * 0.6);
    gr.addColorStop(0, rgba(col, 0.55)); gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    const R = r * 0.98, k = R * 0.16;
    g.beginPath();
    g.moveTo(r, r - R); g.quadraticCurveTo(r + k, r - k, r + R, r); g.quadraticCurveTo(r + k, r + k, r, r + R);
    g.quadraticCurveTo(r - k, r + k, r - R, r); g.quadraticCurveTo(r - k, r - k, r, r - R); g.closePath();
    gr = g.createRadialGradient(r, r, 0, r, r, R);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, mix(col, '#ffffff', 0.6)); gr.addColorStop(1, rgba(col, 0.6));
    g.fillStyle = gr; g.fill();
  });
  // spiky impact star: outer colour spikes, inner white spikes, hot core
  const burstSpr = (col) => cached('b' + col, 160, 160, (g, s) => {
    const r = s / 2;
    let q = 91;
    const R = () => { q = (q * 1103515245 + 12345) & 0x7fffffff; return q / 0x7fffffff; };
    const n = 9, rot = -Math.PI / 2;
    const spikes = (scale, fill) => {
      g.beginPath();
      for (let i = 0; i < n * 2; i++) {
        const a = rot + (i / (n * 2)) * TAU + (i % 2 ? 0 : (R() - 0.5) * 0.18);
        const rad = (i % 2 ? r * 0.3 : r * (0.72 + R() * 0.26)) * scale;
        const x = r + Math.cos(a) * rad, y = r + Math.sin(a) * rad;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.closePath(); g.fillStyle = fill; g.fill();
    };
    let gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, rgba(col, 0.3)); gr.addColorStop(0.5, rgba(col, 0.08)); gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    spikes(1, rgba(col, 1));
    spikes(0.56, rgba(mix(col, '#ffffff', 0.75), 1));
    gr = g.createRadialGradient(r, r, 0, r, r, r * 0.24);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  // painted comic impact star for kicks and chain links: irregular hot spikes with a dark painted
  // outline, a golden inner star, white inner spikes and a white-hot core (drawn source-over so it
  // reads bold over anything; the kicked critters are drawn on top of it)
  const impactSpr = (col, v) => cached('i' + col + v, 256, 256, (g, s) => {
    const r = s / 2;
    let q = 23 + v * 977;
    const R = () => { q = (q * 1103515245 + 12345) & 0x7fffffff; return q / 0x7fffffff; };
    const n = 11, rot = -Math.PI / 2 + v * 0.29;
    const star = (t0, t1, val, off) => {
      g.beginPath();
      for (let i = 0; i < n * 2; i++) {
        const a = rot + off + (i / (n * 2)) * TAU + (R() - 0.5) * (i % 2 ? 0.1 : 0.22);
        const rad = (i % 2 ? val * (0.9 + R() * 0.2) : t0 + (t1 - t0) * R()) * r;
        const x = r + Math.cos(a) * rad, y = r + Math.sin(a) * rad;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.closePath();
    };
    let gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, rgba(col, 0.5)); gr.addColorStop(0.55, rgba(col, 0.14)); gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    star(0.72, 0.94, 0.5, 0);
    g.lineJoin = 'round'; g.lineWidth = 10; g.strokeStyle = '#2a0c1e'; g.stroke();
    gr = g.createRadialGradient(r, r, 0, r, r, r * 0.94);
    gr.addColorStop(0, '#fffbe6'); gr.addColorStop(0.32, mix(col, '#fff3b0', 0.6));
    gr.addColorStop(0.62, col); gr.addColorStop(1, mix(col, '#80102a', 0.35));
    g.fillStyle = gr; g.fill();
    star(0.5, 0.64, 0.3, Math.PI / n);
    g.fillStyle = mix(col, '#fff3b0', 0.72); g.fill();
    star(0.3, 0.4, 0.17, 0);
    g.fillStyle = '#ffffff'; g.fill();
    gr = g.createRadialGradient(r, r, 0, r, r, r * 0.22);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.7, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  // faceted crystal chunk (boss knockout / death): dark outline, shaded left facet, lit right
  // facet, bright cap facet and a white edge highlight. Three silhouettes.
  const CHUNK_SH = [
    [[0, -1], [0.5, -0.45], [0.46, 0.55], [0.08, 1], [-0.44, 0.66], [-0.52, -0.3]],
    [[-0.1, -1], [0.56, -0.62], [0.6, 0.3], [0.12, 1], [-0.5, 0.5], [-0.42, -0.5]],
    [[0.05, -1], [0.44, -0.2], [0.34, 0.82], [-0.2, 1], [-0.56, 0.3], [-0.36, -0.58]],
  ];
  // (pre-rotated in 16 steps: an axis-aligned blit is ~3x cheaper than a rotated one)
  const CHUNK_ROT = 16;
  const chunkSpr = (col, v, ai = 0) => cached('c' + col + v + '_' + ai, 72, 72, (g, s) => {
    const c0 = s / 2, k = s * 0.42, sh = CHUNK_SH[v % CHUNK_SH.length];
    if (ai) { g.translate(c0, c0); g.rotate((ai / CHUNK_ROT) * TAU); g.translate(-c0, -c0); }
    const P = (i) => [c0 + sh[i][0] * k * 1.3, c0 + sh[i][1] * k];
    const poly = (ids) => { g.beginPath(); ids.forEach((i, j) => { const p = Array.isArray(i) ? i : P(i); if (j) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.closePath(); };
    const mid = [c0 + 0.03 * k, c0 + 0.08 * k], top = [c0 + 0.03 * k, c0 - 0.3 * k];
    poly([0, 1, 2, 3, 4, 5]);
    g.lineJoin = 'round'; g.lineWidth = 7; g.strokeStyle = '#1a0b24'; g.stroke();
    g.fillStyle = col; g.fill();
    poly([top, 1, 2, 3, mid]); g.fillStyle = mix(col, '#ffffff', 0.32); g.fill();
    poly([top, 5, 4, 3, mid]); g.fillStyle = mix(col, '#1a0b24', 0.3); g.fill();
    poly([0, 1, top, 5]); g.fillStyle = mix(col, '#ffffff', 0.68); g.fill();
    g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2.6;
    const a = P(1), b = P(2);
    g.beginPath(); g.moveTo(a[0] - 2, a[1] + 4); g.lineTo(b[0] - 3, b[1] - 6); g.stroke();
  });
  // vertical light beam (horizontal falloff), stretched to any height
  const beamSpr = (col) => cached('m' + col, 64, 4, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, rgba(col, 0)); gr.addColorStop(0.35, rgba(col, 0.55));
    gr.addColorStop(0.5, rgba(mix(col, '#ffffff', 0.7), 1));
    gr.addColorStop(0.65, rgba(col, 0.55)); gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });

  // debris silhouettes (angle, radius) pairs, picked at random per shard
  const SHAPES = [
    [[0, 1], [2.3, 0.8], [4.1, 0.9]],
    [[0.3, 1], [1.9, 0.6], [3.3, 1], [4.8, 0.55]],
    [[0, 1], [1.4, 0.45], [3.1, 0.9], [4.6, 0.5]],
    [[0.6, 1], [2.6, 1], [4.4, 0.7]],
    [[0, 0.8], [1.6, 1], [3.0, 0.7], [4.4, 1]],
  ];

  // particle kinds (CHUNK: big outlined crystal chunk; COIN / GEM / CURL / CRING: celebration
  // coins, gems, curling ribbons and sparkle rings)
  const DOT = 0, SPARK = 1, STAR = 2, SHARD = 3, DUSTK = 4, CONF = 5, CHUNK = 6, COIN = 7, GEM = 8, CURL = 9, CRING = 10;
  const CHUNK_COL = ['#4ee6cc', '#2fbfae', '#a77cf5', '#8a5ae0'];
  const GEM_KEYS = ['gem_shield', 'gem_swift', 'gem_mega', 'gem_quake'];
  const RIBBON = ['#ff7ab8', '#ffd166', '#5ef0d4', '#c77dff', '#ffb347', '#8fb8ff'];

  // ------------------------------------------------------------ camera state
  const cam = { x: 0, y: 0, vx: 0, vy: 0, dx: 0.7, dy: 0.7 };
  const OFF = [0, 0];

  // render.js feature detection (B's new order calls drawKickFX; old order only drawPuffs)
  let hookKick = null, hookPuffs = null;
  function detectHooks() {
    if (hookKick !== null) return;
    const src = G.Render && G.Render.drawWorld ? String(G.Render.drawWorld) : '';
    hookKick = /drawKickFX/.test(src);
    hookPuffs = /drawPuffs/.test(src);
  }

  const FX = (G.FX = {
    particles: [],
    puffs: [],
    motes: [],
    embers: [],
    rings: [],
    flashes: [],
    waves: [],
    flashCol: '#fff0c8', flashX: W / 2, flashY: H / 2,
    celebT: 0, celebAcc: 0, dieAcc: 0, time: 0, _celebUI: null,
    phaseT: 0, phaseAcc: 0, phaseBeatN: 0, bossStepT: 0, stepSide: 0, sifts: [],
    koT: 0, wind: null, windAcc: 0, windRing: 0, celAcc: [0, 0, 0, 0],
    _ovf: 0, _ko: new WeakSet(),

    init() {
      this.motes = Array.from({ length: 34 }, () => ({
        x: rnd() * W, y: rnd() * H, s: rr(0.25, 1), ph: rnd() * TAU, r: rr(0.8, 2), c: rnd() < 0.5 ? 0 : rnd() < 0.7 ? 1 : 2,
      }));
      // pre-render the big sprites at boot so the first chain link or knockout never hitches
      for (let lv = 1; lv < LINK_COL.length; lv++) impactSpr(LINK_COL[lv], lv & 1);
      for (const col of CHUNK_COL) for (let v = 0; v < 3; v++) for (let ai = 0; ai < CHUNK_ROT; ai++) chunkSpr(col, v, ai);
    },
    clear() {
      this.particles = []; this.puffs = []; this.rings = []; this.flashes = []; this.waves = []; this.embers = [];
      this.celebT = 0; this.celebAcc = 0; this.dieAcc = 0; this._celebUI = null;
      this.phaseT = 0; this.phaseAcc = 0; this.phaseBeatN = 0; this.bossStepT = 0; this.sifts = [];
      this.koT = 0; this.wind = null; this.windAcc = 0; this.windRing = 0; this.celAcc = [0, 0, 0, 0];
      cam.x = cam.y = cam.vx = cam.vy = 0;
    },
    stats() {
      const g = G.Game;
      const kicked = g && g.enemies ? g.enemies.filter((e) => e.state === 'kicked' && !e.dead).length : 0;
      return {
        particles: this.particles.length, rings: this.rings.length, flashes: this.flashes.length,
        trails: kicked, dustWaves: this.waves.length, embers: this.embers.length,
        phaseFx: this.phaseT > 0 ? +this.phaseT.toFixed(1) : 0,
        confettiRain: this.celebT > 0 ? +this.celebT.toFixed(1) : 0,
        koTint: this.koT > 0 ? +this.koT.toFixed(2) : 0,
      };
    },

    // ------------------------------------------------------------ public spawners (called by logic)
    // generic burst: glow dots + streak sparks + a sparkle or two
    burst(x, y, n, cols) {
      cols = cols && cols.length ? cols : HOT;
      // everything starts spread out: a burst spawned inside a hit-stop must not freeze as a blob
      const ns = Math.min(12, Math.ceil(n * 0.6)), nd = Math.min(4, n - ns), spread = 3 + Math.min(12, n * 0.4);
      sparks(x, y, ns, cols, 70, 190, 0, Math.PI, { pre: spread + 4, pmin: spread * 0.5, size: 1.1 });
      dots(x, y, nd, cols, 40, 140, 1.1, 1.9, { g: 160, pre: spread, a: 0.75 });
      if (n >= 6) stars(x, y, Math.min(2, Math.max(1, n >> 3)), cols, 20, 70, 2.2, 3.6);
    },
    // soft dust puffs at the feet, spreading sideways
    dust(x, y, n, col = DUST) {
      const m = Math.max(1, Math.ceil(n * 0.7));
      for (let i = 0; i < m; i++) {
        const d = i % 2 ? 1 : -1;
        const p = part(DUSTK, x + rr(-4, 4), y - rr(0.5, 2.5), d * rr(14, 50), -rr(4, 22), rr(0.38, 0.62), rr(2.5, 3.8), col);
        p.dr = 4; p.g = -8; p.a = 0.66; p.grow = 1;
      }
      if (n >= 3) dots(x, y - 1, Math.min(3, n >> 1), [mix(col, '#ffffff', 0.4)], 20, 60, 0.7, 1.1, { g: 120, life: 0.35, a: 0.5 });
    },
    // chunky chips knocked off the underside of a ledge by a head bump
    debris(x, y, n = 4, col) {
      shards(x, y + 1, n, col ? [col, mix(col, '#000000', 0.25)] : STONE, 20, 80, 1.4, 2.5, { up: false, g: 520, life: 0.6 });
    },
    // wisp smoke puff (painted sprite, drawn by Art.puff)
    puff(x, y) { this.puffs.push({ x, y, t: 0 }); if (this.puffs.length > 24) this.puffs.shift(); },

    // ------------------------------------------------------------ update (world time, frozen in hit-stop)
    update(dt) {
      this.time += dt;
      const ps = this.particles;
      const plats = G.level ? G.level.plats : null;
      let j = 0;
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        p.life -= dt;
        if (p.life <= 0) continue;
        if (p.sw) {
          // swirling in to a point along a flattened spiral (boss wind-up dust); the velocity is
          // kept up to date so streaks still point along the motion
          p.ang += p.om * dt; p.rad = Math.max(0.5, p.rad - p.rs * dt);
          const nx = p.ox + Math.cos(p.ang) * p.rad, ny = p.oy + Math.sin(p.ang) * p.rad * p.sy;
          p.vx = (nx - p.x) / dt; p.vy = (ny - p.y) / dt; p.x = nx; p.y = ny;
          ps[j++] = p;
          continue;
        }
        const py = p.y;
        p.vy += p.g * dt;
        if (p.dr) { const f = Math.max(0, 1 - p.dr * dt); p.vx *= f; p.vy *= f; }
        if (p.vt) p.vy = Math.min(p.vy, p.vt);
        if (p.k === CONF || p.k === CURL) {
          p.ph += p.vr * dt;
          p.x += (p.vx + Math.sin(p.ph * 0.5) * 18) * dt;
        } else p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.bn && p.vy > 0 && plats) {
          for (let k = 0; k < plats.length; k++) {
            const pl = plats[k];
            if (pl.hidden || p.x < pl.x || p.x > pl.x + pl.w) continue;
            if (py <= pl.y && p.y >= pl.y) {
              p.y = pl.y - 0.5;
              p.vy = p.vy > 60 ? -p.vy * 0.36 : 0; p.vx *= 0.55; p.vr *= 0.5;
              break;
            }
          }
        }
        if (p.cel && p.y > H + 12) continue;
        ps[j++] = p;
      }
      ps.length = j;

      for (const f of this.puffs) f.t += dt;
      if (this.puffs.length && this.puffs[0].t >= 0.6) this.puffs = this.puffs.filter((f) => f.t < 0.6);
      compact(this.rings, dt);
      compact(this.flashes, dt);
      // a kick star rides over the actors only for its impact moment; its slow fade (which keeps
      // the previous chain links visible next to the newest one) drops behind every actor
      for (const f of this.flashes) if (f.kind === 'impact' && f.layer === 1 && f.t > 0.12) f.layer = 3;
      if (this.koT > 0) this.koT = Math.max(0, this.koT - dt);

      // travelling dust waves (boss stomps, rock shatters): spawn puffs at the moving front
      const wv = this.waves;
      j = 0;
      for (let i = 0; i < wv.length; i++) {
        const w = wv[i];
        w.d += w.v * dt;
        while (w.e < w.d && w.e < w.max) {
          const x = w.x + w.dir * w.e;
          if (x > -6 && x < W + 6) {
            const k = 1 - w.e / w.max;
            const p = part(DUSTK, x, w.y - rr(1, 3), w.dir * rr(20, 60), -rr(14, 40) * (0.5 + k), rr(0.4, 0.7), rr(2.6, 4) * (0.6 + 0.6 * k), w.col);
            p.dr = 3; p.g = -6; p.a = 0.6; p.grow = 1;
            if (rnd() < 0.3) shards(x, w.y - 1, 1, STONE, 30, 90, 1, 1.8, { up: true, g: 600, life: 0.5 });
          }
          w.e += w.step;
        }
        if (w.e < w.max) wv[j++] = w;
      }
      wv.length = j;

      this.emitters(dt);
    },

    // sustained emitters: victory confetti, death throes, phase-change ceiling fall, stalactites,
    // the boss's heavy footfalls
    emitters(dt) {
      const g = G.Game;
      if (this.celebT > 0) {
        this.celebT -= dt;
        // on the results screen most of it falls where the tablet leaves the screen open
        const vic = g && g.state === 'victory';
        this.celebAcc += dt * (vic ? 20 : 25);
        while (this.celebAcc >= 1) { this.celebAcc--; confetti(vic && rnd() < 0.8 ? sideX() : rr(-10, W + 10), rr(-24, -6), rr(-20, 20), rr(20, 60)); }
        if (rnd() < dt * 9) {
          const p = part(STAR, rr(10, W - 10), -6, rr(-8, 8), rr(22, 46), rr(4, 6), rr(2.2, 3.6), pick(['#fff3b0', '#ffd166', '#5ef0d4', '#ff9ad8']));
          p.vr = rr(-2, 2); p.tw = 1; p.cel = 1;
        }
        // a shower of spinning glimmer coins, tumbling gems and curling ribbons (mostly down the
        // side columns, which the results tablet leaves open), and sparkle bursts popping there
        const A = this.celAcc;
        A[0] += dt * 3.2; A[1] += dt * 1.6; A[2] += dt * 2.8; A[3] += dt * 2.6;
        while (A[0] >= 1) { A[0]--; coin(sideX(), rr(-20, -8), rr(-10, 10), rr(10, 40)); }
        while (A[1] >= 1) { A[1]--; gem(sideX(), rr(-20, -8), rr(-12, 12), rr(10, 30)); }
        while (A[2] >= 1) { A[2]--; ribbon(rnd() < 0.7 ? sideX() : rr(0, W), rr(-30, -10), rr(-14, 14), rr(10, 40)); }
        while (A[3] >= 1) { A[3]--; sparkleBurst(sideX(), rr(HUD_Y + 22, H - 26)); }
      }
      const b = g && g.boss;
      if (b && b.state === 'dying') {
        // the throes keep the camera rattling; embers and thin smoke rise off its back (never a
        // fog over the body: the boss must stay readable)
        g.shake = Math.max(g.shake, 0.2);
        this.dieAcc += dt * 16;
        while (this.dieAcc >= 1) {
          this.dieAcc--;
          const x = b.x + rr(0.12, 0.88) * b.w;
          if (rnd() < 0.7) {
            const p = part(DOT, x, b.y + rr(0, 0.5) * b.h, rr(-20, 20), -rr(40, 100), rr(0.5, 0.9), rr(1, 1.8), pick(['#ffb347', '#ff6b5a', '#ffd166']));
            p.g = -40; p.dr = 1;
          } else {
            const p = part(DUSTK, x, b.y + rr(-2, 4), rr(-10, 10), -rr(16, 36), rr(0.6, 0.9), rr(2.4, 3.6), pick(['#3a2740', '#4a3048']));
            p.g = -20; p.dr = 1.5; p.a = 0.35; p.grow = 1;
          }
        }
      } else if (b && b.state === 'windup') {
        windupFx(b, dt);
      } else if (b && !b.dead && b.state === 'walk' && b.onGround) {
        // heavy footfalls: a puff under alternating feet
        this.bossStepT -= dt * (b.charging ? 2.2 : 1);
        if (this.bossStepT <= 0) {
          this.bossStepT = 0.34;
          const side = (this.stepSide++ & 1) ? 1 : -1;
          const x = b.cx + side * b.w * 0.28, y = b.y + b.h;
          for (let i = 0; i < 2; i++) {
            const p = part(DUSTK, x + rr(-3, 3), y - rr(0.5, 2), -b.dir * rr(10, 34) + side * rr(0, 14), -rr(6, 18), rr(0.35, 0.55), rr(2.6, 3.6), DUST);
            p.dr = 3.5; p.g = -6; p.a = 0.5; p.grow = 1;
          }
        }
      }

      // the cracks a wind-up left in the ledge cool off after the leap
      const wd = this.wind;
      if (wd && (!b || b !== wd.b || b.state !== 'windup')) { wd.out += dt; if (wd.out > 0.7) this.wind = null; }

      // phase change: the ceiling sheds dust, pebbles and the odd chunk for a couple of seconds,
      // and the arena thumps like a heartbeat (all of it starts below the HUD band)
      if (this.phaseT <= 0 && this.sifts.length) this.sifts = [];
      if (this.phaseT > 0) {
        this.phaseT -= dt;
        const el = PHASE_DUR - this.phaseT;
        const beat = Math.floor(el * BEAT_HZ);
        if (beat > this.phaseBeatN) { this.phaseBeatN = beat; kick(0, 1.6); shake(0.14, 0, 1); }
        // a few columns of grit pour from cracks in the ceiling ...
        const fade = Math.min(1, this.phaseT / 0.6 + 0.2);
        for (const sf of this.sifts) {
          sf.acc += dt * 26 * fade;
          while (sf.acc >= 1) {
            sf.acc--;
            if (rnd() < 0.78) {
              const p = part(DUSTK, sf.x + rr(-2.5, 2.5), rr(HUD_Y + 3, HUD_Y + 10), rr(-4, 4), rr(50, 100), rr(1.1, 1.7), rr(1.5, 2.6), pick(TRICKLE));
              p.g = 110; p.dr = 0.4; p.a = 0.62; p.grow = 0.6;
            } else shards(sf.x + rr(-3, 3), rr(HUD_Y + 2, HUD_Y + 8), 1, ROCK, 10, 40, 0.8, 1.5, { up: false, g: 500, life: 1.8 });
          }
        }
        // ... while dust and pebbles rain all along it
        this.phaseAcc += dt * 40 * fade;
        while (this.phaseAcc >= 1) {
          this.phaseAcc--;
          const x = rr(4, W - 4), r = rnd();
          if (r < 0.55) {
            const p = part(DUSTK, x, rr(HUD_Y + 3, HUD_Y + 12), rr(-8, 8), rr(16, 50), rr(0.9, 1.4), rr(1.6, 3), pick(CEIL_DUST));
            p.g = 70; p.dr = 0.6; p.a = 0.5; p.grow = 0.7;
          } else if (r < 0.92) shards(x, rr(HUD_Y + 2, HUD_Y + 10), 1, ROCK, 5, 30, 0.9, 1.6, { up: false, g: 520, life: 1.7 });
          else shards(x, HUD_Y + 5, 1, ROCK, 10, 40, 2.2, 3, { up: false, g: 560, life: 1.9 });
        }
      }

      // falling stalactites (A: G.Game.drops): dust trickles from the ceiling crack while it hangs,
      // a dusty wake while it falls
      const drops = g && g.drops;
      if (drops && drops.length) {
        for (const d of drops) {
          const cx = d.x + d.w / 2;
          let acc = (dropAcc.get(d) || 0);
          if (d.state === 'warn') {
            const k = d.warnDur ? clamp(d.t / d.warnDur, 0, 1) : 0.5, cy = crackY(d);
            acc += dt * (12 + 26 * k);
            while (acc >= 1) {
              acc--;
              const sx = cx + (rnd() < 0.5 ? -1 : 1) * rr(2, 7);
              if (rnd() < 0.72) {
                const p = part(DUSTK, sx, cy + rr(0, 2), rr(-5, 5), rr(10, 34), rr(0.55, 0.9), rr(1.8, 2.8), pick(TRICKLE));
                p.g = 130; p.dr = 1; p.a = 0.75; p.grow = 0.5;
              } else shards(sx, cy + 1, 1, ROCK, 5, 25, 0.7, 1.2, { up: false, g: 480, life: 0.9 });
            }
          } else if (d.state === 'fall') {
            acc += dt * 30;
            while (acc >= 1) {
              acc--;
              const p = part(DUSTK, cx + rr(-3, 3), d.y + rr(0, 4), rr(-6, 6), (d.vy || 0) * 0.15, rr(0.25, 0.4), rr(1.4, 2.2), pick(CEIL_DUST));
              p.dr = 3; p.a = 0.45; p.grow = 0.8;
            }
          }
          dropAcc.set(d, acc);
        }
      }
    },

    // ------------------------------------------------------------ ambient (real time, never frozen)
    ambient(dt, t) {
      for (const mo of this.motes) {
        mo.y -= mo.s * 7 * dt;
        mo.x += Math.sin(t * 0.7 + mo.ph) * 4 * dt;
        if (mo.y < -4) { mo.y = H + 4; mo.x = rnd() * W; }
      }
      // boss arena from phase II: embers and ash drift down from the ceiling
      const g = G.Game, b = g && g.boss;
      const hot = !!(b && !b.dead && (b.phase || 1) >= 2 && (g.state === 'play' || g.state === 'clear'));
      const em = this.embers;
      if (hot && !em.length) {
        for (let i = 0; i < EMBERS; i++) em.push(ember(rr(-4, H)));
      }
      if (em.length) {
        let j = 0;
        for (let i = 0; i < em.length; i++) {
          const e = em[i];
          e.y += e.vy * dt;
          e.x += (e.vx + Math.sin(t * 1.3 + e.ph) * 9) * dt;
          e.rot += e.vr * dt;
          if (e.y > H + 4) { if (!hot) continue; Object.assign(e, ember(-4)); }
          em[j++] = e;
        }
        em.length = j;
      }
      // camera kick-back: a stiff, slightly underdamped spring back to centre
      const K = 900, D = 26;
      cam.vx += (-K * cam.x - D * cam.vx) * dt; cam.vy += (-K * cam.y - D * cam.vy) * dt;
      cam.x = clamp(cam.x + cam.vx * dt, -7, 7); cam.y = clamp(cam.y + cam.vy * dt, -7, 7);
      if (Math.abs(cam.x) < 0.03 && Math.abs(cam.vx) < 1) cam.x = cam.vx = 0;
      if (Math.abs(cam.y) < 0.03 && Math.abs(cam.vy) < 1) cam.y = cam.vy = 0;
    },

    // ------------------------------------------------------------ drawing (world layer, logical coords)
    drawAmbient(c, t) {
      this._frame = (this._frame || 0) + 1;
      const sq = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
      const g = G.Game;
      const boss = g && g.def && g.def.boss && g.state !== 'title' && g.state !== 'help';
      const cols = boss ? MOTE_BOSS : MOTE_COLS;
      c.globalCompositeOperation = 'lighter';
      for (const mo of this.motes) {
        const tw = 0.5 + 0.5 * Math.sin(t * 1.8 + mo.ph * 3);
        c.globalAlpha = 0.18 + 0.4 * tw;
        const r = mo.r * (1.6 + 0.5 * tw);
        c.drawImage(glowSpr(cols[mo.c]), mo.x - r, mo.y - r, r * 2, r * 2);
      }
      const em = this.embers;
      if (em.length) {
        // glowing embers (additive, flickering) ...
        for (const e of em) {
          if (e.ash) continue;
          const fl = 0.55 + 0.45 * Math.sin(t * 11 + e.ph * 5);
          c.globalAlpha = 0.45 + 0.5 * fl;
          const r = e.r * (1.7 + 0.6 * fl);
          c.drawImage(glowSpr(e.col), e.x - r, e.y - r, r * 2, r * 2);
        }
        // ... and grey ash flakes, one batched path
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = 0.6; c.fillStyle = '#8f7d8c';
        c.beginPath();
        for (const e of em) {
          if (!e.ash) continue;
          const s = e.r, cs = Math.cos(e.rot) * s, sn = Math.sin(e.rot) * s * 0.55;
          c.moveTo(e.x + cs, e.y + sn); c.lineTo(e.x - sn, e.y + cs * 0.55); c.lineTo(e.x - cs, e.y - sn); c.lineTo(e.x + sn, e.y - cs * 0.55); c.closePath();
        }
        c.fill();
      }
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.imageSmoothingQuality = sq;
    },

    // under the actors: ground shockwaves, kick rings and rays, the kicked critters' colour smears,
    // the knockout backlight, warning glows, the leaping boss's wake and the stalactites' streaks
    drawUnder(c, game) {
      const sq = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
      const t = game.t;
      // ground cracks under a winding-up boss
      if (this.wind) windCracks(c, this.wind, t);
      c.globalCompositeOperation = 'lighter';
      for (const e of game.enemies) {
        // a flipped critter about to wake pulses white (red is kept for danger telegraphs); the
        // frenzied last critter smoulders hot pink
        if (e.state === 'dazed' && e.dazeT < 1.5) {
          const k = 1 - e.dazeT / 1.5, pu = 0.5 + 0.5 * Math.sin(t * 18);
          c.globalAlpha = (0.25 + 0.45 * k) * (0.6 + 0.4 * pu);
          const r = 11 + 4 * k;
          c.drawImage(glowSpr('#fff4d0'), e.cx - r, e.y + e.h / 2 - r, r * 2, r * 2);
        } else if (e.frenzy && e.state !== 'kicked') {
          c.globalAlpha = 0.35 + 0.15 * Math.sin(t * 22 + e.x);
          const r = 13;
          c.drawImage(glowSpr('#ff4ab8'), e.cx - r, e.y + e.h / 2 - r, r * 2, r * 2);
        }
      }
      // kicked critters' colour smears run behind every actor (the flying critter itself is drawn
      // last of all); oldest kick first, so a freshly chained critter's narrower smear rides on top
      let nk = 0;
      for (const e of game.enemies) if (e.state === 'kicked' && !e.dead) KQ[nk++] = e;
      if (nk) {
        if (nk > 1) KQ.sort((a, b) => (kickAt.get(a) || 0) - (kickAt.get(b) || 0));
        for (let i = 0; i < nk; i++) kickTrail(c, KQ[i], t);
        KQ.length = 0;
        c.globalCompositeOperation = 'lighter';
      }
      // the fading stars of earlier kick links sit over the smears but behind every actor
      drawFlashes(c, this.flashes, 3);
      drawFlashes(c, this.flashes, 0);
      drawRings(c, this.rings, 0);
      const b = game.boss;
      if (b && b.state === 'leap' && b.leap) leapTrail(c, b);
      if (game.drops && game.drops.length) dropStreaks(c, game.drops);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.imageSmoothingQuality = sq;
    },

    // wisp smoke puffs. With an older render.js (no drawKickFX hook) this also draws the kick FX,
    // right before the kicked critters.
    drawPuffs(c) {
      this._puffFrame = this._frame;
      const A = G.Art;
      if (A.puff) for (const f of this.puffs) A.puff(c, f);
      detectHooks();
      if (!hookKick) this.drawKickFX(c, G.Game, true);
    },

    // Kick impacts (stars, rings, rays): drawn right before the kicked critters themselves, so the
    // flying critters always read on top of their own flash. (Their smear trails are in drawUnder.)
    drawKickFX(c, g, internal) {
      if (!internal) { detectHooks(); if (!hookPuffs && this._puffFrame !== this._frame && G.Art.puff) for (const f of this.puffs) G.Art.puff(c, f); }
      if (!this.flashes.length && !this.rings.length) return;
      const sq = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
      c.globalCompositeOperation = 'lighter';
      drawFlashes(c, this.flashes, 1);
      drawRings(c, this.rings, 1);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.imageSmoothingQuality = sq;
    },

    // Particles are drawn in colour batches where possible (one path per colour for debris,
    // confetti and sparks): per-call overhead, not pixels, dominates hundreds of tiny shapes.
    drawParticles(c) {
      const ps = this.particles;
      if (!ps.length) return;
      const sq = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
      const t = G.Game ? G.Game.t : 0;
      const onTop = this.celebOnTop();
      let cel = false, chunky = false, nch = 0;
      // pass 1: solid stuff (dust individually, debris batched by colour)
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (p.cel) { if (!onTop) cel = true; continue; }
        const k = p.life / p.max;
        if (p.k === DUSTK) {
          const r = p.s * (1 + (1 - k) * p.grow);
          c.globalAlpha = p.a * Math.min(1, k * 1.6);
          c.drawImage(p.im, p.x - r, p.y - r, r * 2, r * 2);
        } else if (p.k === SHARD) {
          bucket(B1, p.col, p);
          if (p.s >= 1.8) bucket(B2, p.hl, p);
          if (p.s >= 2.3) chunky = true;
        } else if (p.k === CHUNK) CH[nch++] = p;
      }
      c.globalAlpha = 1;
      fillBuckets(c, B1, polyPath);
      if (chunky) {
        // chunky debris gets a dark outline so it reads as solid rock / crystal over anything
        c.beginPath();
        for (let i = 0; i < ps.length; i++) { const p = ps[i]; if (p.k === SHARD && p.s >= 2.3) polyPath(c, p); }
        c.globalAlpha = 0.85; c.strokeStyle = '#21122a'; c.lineWidth = 0.6; c.stroke();
      }
      c.globalAlpha = 0.85;
      fillBuckets(c, B2, facetPath);
      if (nch) drawChunks(c, nch);
      // pass 2: light (glow dots, sparkles, crystal glints individually; sparks batched)
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (p.cel) continue;
        const k = p.life / p.max;
        if (p.k === DOT) {
          const r = p.s * 2.4 * (0.35 + 0.65 * k);
          c.globalAlpha = p.a * Math.min(1, k * 2);
          c.drawImage(p.im, p.x - r, p.y - r, r * 2, r * 2);
        } else if (p.k === SPARK) {
          // a dying spark shrinks (thinner, shorter) instead of fading, so sparks batch by width
          const w = Math.max(0.5, Math.round(p.s * (0.35 + 0.65 * k) * 2) / 2);
          bucket(B3, p.col + '|' + w, p);
        } else if (p.k === STAR) {
          let a = Math.min(1, k * 2.5);
          if (p.tw) a *= 0.55 + 0.45 * Math.sin(t * 14 + p.ph);
          const r = p.s * (p.tw ? 1 : 0.5 + 0.5 * Math.sqrt(k));
          c.globalAlpha = a;
          c.drawImage(p.im, p.x - r, p.y - r, r * 2, r * 2);
        } else if ((p.k === SHARD || p.k === CHUNK) && p.glint) {
          const tw = Math.sin(t * 9 + p.ph);
          if (tw > (p.k === CHUNK ? 0.2 : 0.55)) {
            c.globalAlpha = Math.min(1, (tw - 0.2) * 1.6) * Math.min(1, k * 3);
            const r = p.k === CHUNK ? p.s * 0.62 : p.s * 1.7;
            const gx = p.k === CHUNK ? p.x + Math.cos(p.rot - 1.9) * p.s * 0.6 : p.x, gy = p.k === CHUNK ? p.y + Math.sin(p.rot - 1.9) * p.s * 0.6 : p.y;
            c.drawImage(starSpr('#e6fffb'), gx - r, gy - r, r * 2, r * 2);
          }
        }
      }
      c.lineCap = 'round';
      c.globalCompositeOperation = 'source-over';
      for (const [key, arr] of B3) {
        if (!arr.length) continue;
        const bar = key.indexOf('|'), col = key.slice(0, bar), w = +key.slice(bar + 1);
        c.beginPath();
        for (const p of arr) {
          const k = p.life / p.max, sp = Math.hypot(p.vx, p.vy) + 1e-3;
          const len = (Math.min(p.len, sp * 0.045) * (0.4 + 0.6 * k)) / sp;
          c.moveTo(p.x - p.vx * len, p.y - p.vy * len); c.lineTo(p.x, p.y);
        }
        c.globalAlpha = 0.95; c.strokeStyle = col; c.lineWidth = w; c.stroke();
        if (w >= 1.5) { c.globalAlpha = 0.75; c.strokeStyle = '#ffffff'; c.lineWidth = w * 0.4; c.stroke(); }
        arr.length = 0;
      }
      c.globalAlpha = 1; c.lineCap = 'butt';
      if (cel) drawCel(c, ps, t);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.imageSmoothingQuality = sq;
    },

    // Celebration layer for the end screen: ui.js calls this every victory frame right after its
    // shade and BEFORE the HUD and the results tablet, so confetti, ribbons, coins, gems and
    // sparkle bursts fall behind both (and are clipped out of the top HUD band). During victory
    // (or while this is being called) drawParticles leaves them to it, so they are never drawn
    // twice; otherwise they stay in the world.
    drawCelebration(c) {
      const g = G.Game, t = g ? g.t : 0;
      this._celebUI = t;
      const ps = this.particles;
      let any = false;
      for (let i = 0; i < ps.length && !any; i++) if (ps[i].cel) any = true;
      if (!any) return;
      const sq = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
      drawCel(c, ps, t);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.imageSmoothingQuality = sq;
    },
    celebOnTop() { const g = G.Game; return !!g && (g.state === 'victory' || (this._celebUI != null && g.t - this._celebUI < 0.1 && g.t >= this._celebUI)); },

    // above the actors (but below kicked critters and their kick FX): impact flashes and rings
    drawOver(c, game) {
      if (!this.flashes.length && !this.rings.length) return;
      const sq = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
      c.globalCompositeOperation = 'lighter';
      drawFlashes(c, this.flashes, 2);
      drawRings(c, this.rings, 2);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.imageSmoothingQuality = sq;
    },

    drawPost(c, game) {
      // screen space (render.js drops the shake offset here) so it always covers the screen
      const q = c.imageSmoothingQuality;
      c.imageSmoothingQuality = 'low';
      const f = game.flashT;
      if (f > 0) {
        // a warm wash over the arena plus a tight bloom at the impact (kept small: big additive
        // blits are the most expensive thing a software rasterizer does)
        if (f > 0.09) { // full-screen wash only for the big moments (it is a full-frame blend)
          c.globalAlpha = Math.min(0.28, (f - 0.07) * 1.5);
          c.fillStyle = this.flashCol; c.fillRect(-12, -12, W + 24, H + 24);
        }
        const a = Math.min(0.32, f * 1.4);
        if (a > 0.12) {
          c.globalCompositeOperation = 'lighter';
          c.globalAlpha = a;
          const r = 40;
          c.drawImage(haloSpr(this.flashCol), this.flashX - r, this.flashY - r, r * 2, r * 2);
          c.globalCompositeOperation = 'source-over';
        }
        c.globalAlpha = 1;
      } else if (this.flashCol !== '#fff0c8') { this.flashCol = '#fff0c8'; this.flashX = W / 2; this.flashY = H / 2; }
      // (skipped when the world layer bakes the same vignette into its cached background)
      if (!(G.Art && G.Art.vignetteBaked)) c.drawImage(vignette(0), -12, -12, W + 24, H + 24);
      // knockout: a light golden wash over the whole arena (a plain fill: a full-screen image
      // blit costs ~3x as much); it holds through the freeze-frame, then ebbs
      if (this.koT > 0) {
        c.globalAlpha = 0.15 * Math.pow(this.koT / KO_TINT, 1.1);
        c.fillStyle = '#ffc65a'; c.fillRect(-12, -12, W + 24, H + 24);
        c.globalAlpha = 1;
      }
      // phase change: the arena "breathes" in red on every heartbeat thump
      if (this.phaseT > 0) {
        const el = PHASE_DUR - this.phaseT;
        const env = Math.min(1, el / 0.25) * Math.min(1, this.phaseT / 0.8);
        const beat = (el * BEAT_HZ) % 1, pulse = Math.exp(-beat * 4.5);
        c.globalAlpha = env * (0.3 + 0.7 * pulse);
        c.drawImage(vignette(1), -12, -12, W + 24, H + 24);
        c.globalAlpha = 1;
      }
      c.imageSmoothingQuality = q;
    },
  });

  const MOTE_COLS = ['#5ef0d4', '#f08ad8', '#ffd98a'];
  const MOTE_BOSS = ['#ff9a5a', '#f08ad8', '#ffcf6a'];
  const GHOST_T = [0.035, 0.07, 0.105];
  const GHOST_A = [0.34, 0.2, 0.1];
  const PHASE_DUR = 2.6, BEAT_HZ = 1.5;
  const KO_TINT = 0.95; // the knockout's golden screen tint (world seconds; holds through its freeze)
  // where a hanging stalactite's crack is: its own top edge (it hangs just under the HUD plates)
  const crackY = (d) => Math.max(HUD_Y + 5, d && d.state === 'warn' ? d.y : 0);
  const kickAt = new WeakMap();
  const chainedK = new WeakSet();
  const launchY = new WeakMap();
  const dropAcc = new WeakMap();
  const STEP = 1 / 120;

  function compact(arr, dt) {
    let j = 0;
    for (let i = 0; i < arr.length; i++) { const f = arr[i]; f.t += dt; if (f.t < f.dur) arr[j++] = f; }
    arr.length = j;
  }
  function ember(y) {
    const ash = rnd() < 0.4;
    return { x: rnd() * W, y, vx: rr(-5, 5), vy: ash ? rr(10, 20) : rr(14, 32), ph: rnd() * TAU, r: ash ? rr(0.8, 1.3) : rr(0.8, 1.4), ash, rot: rnd() * TAU, vr: rr(-3, 3), col: pick(EMBER_COL) };
  }

  // ------------------------------------------------------------ primitive spawners
  function part(k, x, y, vx, vy, life, s, col) {
    const p = {
      k, x, y, vx, vy, g: 0, dr: 0, life, max: life, s, col, im: null, rot: 0, vr: 0, a: 1,
      bn: 0, ph: rnd() * TAU, shape: null, hl: null, glint: 0, tw: 0, grow: 0, len: 12, vt: 0,
      cel: 0, pop: 0, sw: 0, ox: 0, oy: 0, ang: 0, rad: 0, rs: 0, om: 0, sy: 1, v: 0,
    };
    if (k === DOT || k === SPARK) p.im = glowSpr(col);
    else if (k === STAR) p.im = starSpr(col);
    else if (k === DUSTK) p.im = softSpr(col);
    const ps = FX.particles;
    if (ps.length < CAP) ps.push(p); else ps[FX._ovf++ % CAP] = p;
    return p;
  }
  // streak sparks fanned around angle `ang` (+-spread); `pre` pre-advances them so a frozen
  // impact frame already shows a radial spray instead of a clump
  function sparks(x, y, n, cols, s0, s1, ang, spread, o = {}) {
    const pre = o.pre || 0, size = o.size || 1, pmin = o.pmin != null ? o.pmin : pre * 0.15;
    for (let i = 0; i < n; i++) {
      const a = ang + (rnd() * 2 - 1) * spread, sp = rr(s0, s1), d = rr(pmin, pre);
      const ca = Math.cos(a), sa = Math.sin(a);
      const p = part(SPARK, x + ca * d, y + sa * d, ca * sp, sa * sp, rr(0.22, 0.45) * (o.life || 1), rr(1, 1.7) * size, pick(cols));
      p.g = o.g != null ? o.g : 240; p.dr = 3; p.len = o.len || 12;
    }
  }
  function dots(x, y, n, cols, s0, s1, z0, z1, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, sp = rr(s0, s1);
      const d = (o.pre || 0) * rr(0.35, 1);
      const p = part(DOT, x + Math.cos(a) * d, y + Math.sin(a) * d, Math.cos(a) * sp, Math.sin(a) * sp - (o.up || 0), rr(0.35, 0.7) * (o.life || 1), rr(z0, z1), pick(cols));
      p.g = o.g != null ? o.g : 80; p.dr = 2.2; p.a = o.a || 1;
    }
  }
  function stars(x, y, n, cols, s0, s1, z0, z1, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, sp = rr(s0, s1), d = (o.pre || 0) * rr(0.4, 1);
      const p = part(STAR, x + Math.cos(a) * d, y + Math.sin(a) * d, Math.cos(a) * sp, Math.sin(a) * sp - (o.up != null ? o.up : 20), rr(0.45, 0.8) * (o.life || 1), rr(z0, z1), pick(cols));
      p.g = o.g != null ? o.g : 30; p.dr = 2.5; p.rot = rnd() * 0.6; p.vr = rr(-3, 3);
    }
  }
  // chunky rotating debris that bounces on ledges; crystal shards glint; s >= 2.3 gets an outline
  function shards(x, y, n, cols, s0, s1, z0, z1, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = o.up === false ? rr(0.25, Math.PI - 0.25) : o.up ? rr(Math.PI + 0.35, TAU - 0.35) : rnd() * TAU;
      const sp = rr(s0, s1), d = (o.pre || 0) * rr(0.3, 1);
      const col = pick(cols);
      const p = part(SHARD, x + Math.cos(a) * d, y + Math.sin(a) * d, Math.cos(a) * sp, Math.sin(a) * sp - (o.lift || 0), rr(0.6, 1.1) * (o.life || 1), rr(z0, z1), col);
      p.g = o.g || 560; p.bn = 1; p.rot = rnd() * TAU; p.vr = rr(-14, 14);
      p.shape = pick(SHAPES); p.hl = mix(col, '#ffffff', 0.55); p.glint = o.glint ? 1 : 0;
    }
  }
  function confetti(x, y, vx, vy, life) {
    const col = pick(CONFETTI);
    const p = part(CONF, x, y, vx, vy, life || rr(6, 8), rr(2.2, 3.4), col);
    p.hl = mix(col, '#000000', 0.35); p.g = 90; p.dr = 0.6; p.vt = rr(34, 58); p.rot = rnd() * TAU; p.vr = rr(4, 9); p.cel = 1;
    return p;
  }
  // celebration pieces: x mostly where the results tablet leaves the screen open (ui.js may
  // publish its rect as G.UI.victoryRect; otherwise the current layout: a centred 252 px tablet)
  function sideX() {
    const r = (G.UI && G.UI.victoryRect) || { x: W / 2 - 126, w: 252 };
    const l = Math.max(0, r.x - 10), rt = Math.max(0, W - (r.x + r.w) - 10);
    const u = rnd() * (l + rt);
    return u < l ? 5 + u : r.x + r.w + 5 + (u - l);
  }
  function coin(x, y, vx, vy) {
    const p = part(COIN, x, y, vx, vy, rr(6, 8), rr(3.6, 4.6), '#ffd34a');
    p.g = 140; p.dr = 0.4; p.vt = rr(62, 84); p.rot = rnd() * TAU; p.vr = rr(5, 9) * (rnd() < 0.5 ? -1 : 1); p.cel = 1;
    return p;
  }
  function gem(x, y, vx, vy) {
    const key = pick(GEM_KEYS), im = G.IMG && G.IMG[key];
    const p = part(GEM, x, y, vx, vy, rr(6, 8), rr(4.2, 5.4), '#c77dff');
    p.im = im || chunkSpr(pick(CHUNK_COL), (rnd() * 3) | 0);
    p.g = 120; p.dr = 0.4; p.vt = rr(50, 70); p.rot = rr(-0.6, 0.6); p.vr = rr(-2.6, 2.6); p.cel = 1;
    return p;
  }
  function ribbon(x, y, vx, vy) {
    const p = part(CURL, x, y, vx, vy, rr(6, 9), rr(13, 21), pick(RIBBON));
    p.g = 80; p.dr = 0.6; p.vt = rr(30, 46); p.ang = rr(-0.5, 0.5); p.vr = rr(3, 6); p.cel = 1;
    return p;
  }
  // a sparkle burst: a big popping 4-point star, a ring and a spray of small stars
  function sparkleBurst(x, y) {
    const col = pick(['#fff3b0', '#ffd166', '#5ef0d4', '#ff9ad8', '#c9a8ff']);
    let p = part(STAR, x, y, 0, 0, rr(0.5, 0.7), rr(8, 11), '#fff6d8');
    p.pop = 1; p.cel = 1;
    p = part(CRING, x, y, 0, 0, 0.5, rr(16, 24), col);
    p.cel = 1;
    const n = 5 + ((rnd() * 3) | 0), a0 = rnd() * TAU;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rr(-0.2, 0.2), sp = rr(40, 90);
      p = part(STAR, x + Math.cos(a) * 4, y + Math.sin(a) * 4, Math.cos(a) * sp, Math.sin(a) * sp, rr(0.5, 0.8), rr(2.4, 3.6), rnd() < 0.5 ? col : '#ffffff');
      p.dr = 3; p.g = 30; p.cel = 1;
    }
  }
  // big faceted crystal chunks thrown outward from (x, y), evenly around a fan with jitter
  function chunks(x, y, n, s0, s1, sp0, sp1, o = {}) {
    const a0 = o.a0 != null ? o.a0 : -Math.PI / 2, spread = o.spread != null ? o.spread : Math.PI;
    for (let i = 0; i < n; i++) {
      const a = a0 + ((i + 0.5) / n - 0.5) * 2 * spread + rr(-0.18, 0.18), sp = rr(sp0, sp1), d = (o.pre || 0) * rr(0.75, 1);
      const col = CHUNK_COL[i % CHUNK_COL.length];
      const p = part(CHUNK, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, Math.cos(a) * sp, Math.sin(a) * sp - (o.lift || 0), rr(1.1, 1.5), rr(s0, s1), col);
      p.v = i % 3; p.im = chunkSpr(col, p.v);
      p.g = o.g || 430; p.bn = 1; p.rot = rnd() * TAU; p.vr = rr(7, 13) * (rnd() < 0.5 ? -1 : 1); p.glint = 1;
    }
  }
  function dustBurst(x, y, n, col, spd, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = o.ang != null ? o.ang + rr(-1, 1) * (o.spread || 0.6) : rnd() * TAU;
      const sp = rr(spd * 0.3, spd);
      const p = part(DUSTK, x + rr(-2, 2), y + rr(-2, 2), Math.cos(a) * sp, Math.sin(a) * sp, rr(0.45, 0.8) * (o.life || 1), rr(2.5, 4) * (o.size || 1), col);
      p.dr = 3.2; p.g = o.g != null ? o.g : -10; p.a = o.a || 0.6; p.grow = 1.1;
    }
  }

  // layers: 0 under the actors, 1 kick layer (under the kicked critters), 2 over the actors
  const layerOf = (o) => (o && o.under ? 0 : o && o.kick ? 1 : 2);
  function ring(x, y, r0, r1, dur, col, w, o) {
    if (FX.rings.length >= RING_CAP) FX.rings.shift();
    FX.rings.push({ x, y, r0, r1, t: o && o.delay ? -o.delay : 0, dur, col, w, sy: (o && o.sy) || 1, ain: !!(o && o.ain), soft: !(o && o.hard), layer: layerOf(o), half: (o && o.half) || 0 });
  }
  function flash(kind, x, y, r, dur, col, o) {
    if (FX.flashes.length >= FLASH_CAP) FX.flashes.shift();
    const f = { kind, x, y, r, dur, col, t: o && o.delay ? -o.delay : 0, rot: o && o.rot != null ? o.rot : rnd() * TAU, spin: (rnd() - 0.5) * 0.8, a: (o && o.a) || 1, r2: (o && o.r2) || 0, layer: layerOf(o), v: 0, pips: 0 };
    if (kind === 'rays') {
      f.n = (o && o.n) || 12; f.wd = (o && o.wd) || 2.5; f.ri = (o && o.ri) || r * 0.08;
      f.len = Array.from({ length: f.n }, () => rr(0.55, 1));
    }
    FX.flashes.push(f);
    return f;
  }
  function wave(x, y, dir, speed, max, col) {
    if (FX.waves.length >= WAVE_CAP) FX.waves.shift();
    FX.waves.push({ x, y, dir, v: speed, max, d: 0, e: 0, step: 7, col: col || DUST });
  }
  function screenFlash(col, t, x, y) {
    const g = G.Game;
    if (!g) return;
    if (t >= g.flashT * 0.8 || FX.flashCol === '#fff0c8') { FX.flashCol = col; FX.flashX = x != null ? x : W / 2; FX.flashY = y != null ? y : H / 2; }
    g.flashT = Math.max(g.flashT, t);
  }
  function shake(v, dx, dy) {
    const g = G.Game;
    if (!g) return;
    g.shake = Math.max(g.shake, v);
    if (dx != null) { const l = Math.hypot(dx, dy) || 1; cam.dx = Math.abs(dx / l); cam.dy = Math.abs(dy / l); }
  }
  // camera kick-back: a shove of roughly `px` logical px that springs back
  function kick(px, py) { cam.vx += px * 55; cam.vy += py * 55; }

  // ------------------------------------------------------------ drawing helpers
  function rotSprite(c, im, x, y, r, rot) {
    if (!rot) { c.drawImage(im, x - r, y - r, r * 2, r * 2); return; }
    c.translate(x, y); c.rotate(rot);
    c.drawImage(im, -r, -r, r * 2, r * 2);
    c.rotate(-rot); c.translate(-x, -y);
  }
  // colour batches, reused every frame
  const B1 = new Map(), B2 = new Map(), B3 = new Map();
  function bucket(map, key, p) { let a = map.get(key); if (!a) map.set(key, (a = [])); a.push(p); }
  function fillBuckets(c, map, path) {
    for (const [col, arr] of map) {
      if (!arr.length) continue;
      c.fillStyle = col; c.beginPath();
      for (const p of arr) path(c, p);
      c.fill(); arr.length = 0;
    }
  }
  // The celebration (confetti, curling ribbons, spinning glimmer coins, tumbling gems, sparkle
  // bursts), clipped out of the top HUD band. Paper and ribbons are batched by colour.
  function drawCel(c, ps, t) {
    const m = c.getTransform();
    c.save();
    c.beginPath(); c.rect(-12, HUD_Y, W + 24, H + 12 - HUD_Y); c.clip();
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    // ribbons: a fat colour stroke and a thin light edge along the curl
    for (let i = 0; i < ps.length; i++) { const p = ps[i]; if (p.k === CURL && p.y > HUD_Y - 26) bucket(B1, p.col, p); }
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const [col, arr] of B1) {
      if (!arr.length) continue;
      c.beginPath();
      for (const p of arr) ribbonPath(c, p);
      c.globalAlpha = 1; c.strokeStyle = col; c.lineWidth = 2; c.stroke();
      arr.length = 0;
    }
    c.lineCap = 'butt'; c.lineJoin = 'miter'; c.globalAlpha = 1;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (p.k === CONF && p.y > HUD_Y - 4) bucket(B1, Math.cos(p.ph) > 0 ? p.col : p.hl, p);
    }
    fillBuckets(c, B1, confPath);
    // coins spin (squashed across) and gems tumble; both are solid painted sprites
    const coinIm = G.IMG && G.IMG.coin;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (p.k !== COIN && p.k !== GEM) continue;
      if (p.y < HUD_Y - 12) continue;
      const fade = Math.min(1, (p.life / p.max) * 4);
      c.globalAlpha = fade;
      c.translate(p.x, p.y);
      if (p.k === COIN) {
        let sx = Math.cos(p.rot);
        if (Math.abs(sx) < 0.14) sx = sx < 0 ? -0.14 : 0.14;
        c.scale(sx, 1);
        if (coinIm) c.drawImage(coinIm, -p.s, -p.s, p.s * 2, p.s * 2);
        else { c.fillStyle = '#ffd34a'; c.beginPath(); c.arc(0, 0, p.s, 0, TAU); c.fill(); c.strokeStyle = '#7a4a10'; c.lineWidth = 0.7; c.stroke(); }
      } else {
        c.rotate(p.rot);
        const im = p.im, h = p.s * 2, w = im ? (h * im.width) / im.height : h;
        if (im) c.drawImage(im, -w / 2, -h / 2, w, h);
      }
      c.setTransform(m);
    }
    // light: twinkling and popping 4-point stars, gem and coin glints, sparkle rings
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (!p.cel) continue;
      const k = p.life / p.max;
      if (p.k === STAR) {
        let a, r;
        if (p.tw) { a = Math.min(1, k * 2.5) * (0.55 + 0.45 * Math.sin(t * 14 + p.ph)); r = p.s; }
        else if (p.pop) { const u = Math.sin(Math.PI * Math.min(1, (1 - k) * 1.25)); a = 1; r = p.s * (0.25 + 0.75 * u); }
        else { a = Math.min(1, k * 2.5); r = p.s * (0.5 + 0.5 * Math.sqrt(k)); }
        c.globalAlpha = a;
        c.drawImage(p.im, p.x - r, p.y - r, r * 2, r * 2);
      } else if (p.k === COIN || p.k === GEM) {
        const tw = p.k === COIN ? Math.abs(Math.cos(p.rot)) - 0.82 : Math.sin(t * 7 + p.ph) - 0.6;
        if (tw > 0) {
          c.globalAlpha = Math.min(1, tw * 5) * Math.min(1, k * 4);
          const r = p.s * 1.25, gx = p.x - p.s * 0.35, gy = p.y - p.s * 0.4;
          c.drawImage(starSpr('#fff6d0'), gx - r, gy - r, r * 2, r * 2);
        }
      }
    }
    c.globalCompositeOperation = 'source-over';
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (p.k !== CRING) continue;
      const k = 1 - p.life / p.max, rad = 2 + (p.s - 2) * ease(k);
      c.globalAlpha = Math.pow(1 - k, 1.2) * 0.9;
      c.strokeStyle = p.col; c.lineWidth = 1.6 * (1 - 0.6 * k);
      c.beginPath(); c.arc(p.x, p.y, rad, 0, TAU); c.stroke();
    }
    c.restore();
  }
  // a curling ribbon: its head leads the fall, the tail trails above it and curls
  function ribbonPath(c, p) {
    const tilt = p.ang + 0.4 * Math.sin(p.ph * 0.3);
    const L = p.s, n = 5, ax = Math.sin(tilt), ay = -Math.cos(tilt), amp = 2.6;
    let px = p.x, py = p.y;
    c.moveTo(px, py);
    for (let i = 1; i <= n; i++) {
      const u = i / n, o = Math.sin(p.ph * 1.4 + i * 1.4) * amp * (0.35 + 0.65 * u);
      const x = p.x + ax * L * u - ay * o, y = p.y + ay * L * u + ax * o;
      c.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
      px = x; py = y;
    }
    c.lineTo(px, py);
  }
  // big outlined crystal chunks: a faint motion streak, then the spinning sprite
  const CH = [];
  function drawChunks(c, n) {
    c.globalCompositeOperation = 'source-over';
    c.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const p = CH[i], sp = Math.hypot(p.vx, p.vy);
      if (sp < 50) continue;
      const l = Math.min(16, sp * 0.06) / sp;
      c.globalAlpha = 0.3 * Math.min(1, (p.life / p.max) * 3);
      c.strokeStyle = p.col; c.lineWidth = p.s * 0.9;
      c.beginPath(); c.moveTo(p.x - p.vx * l, p.y - p.vy * l); c.lineTo(p.x, p.y); c.stroke();
    }
    c.lineCap = 'butt';
    c.globalAlpha = 1;
    for (let i = 0; i < n; i++) {
      const p = CH[i], k = p.life / p.max;
      const r = p.s * Math.min(1, k * 4);
      const ai = ((Math.round((p.rot / TAU) * CHUNK_ROT) % CHUNK_ROT) + CHUNK_ROT) % CHUNK_ROT;
      c.drawImage(chunkSpr(p.col, p.v, ai), p.x - r, p.y - r, r * 2, r * 2);
    }
    CH.length = 0;
  }
  // debris outline as a sub-path; it shrinks away over its last third of life
  function polyPath(c, p) {
    const sh = p.shape, s = p.s * Math.min(1, (p.life / p.max) * 3);
    for (let i = 0; i < sh.length; i++) {
      const a = p.rot + sh[i][0], r = sh[i][1] * s;
      const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.closePath();
  }
  // lit facet: the first two vertices plus the centre
  function facetPath(c, p) {
    const sh = p.shape, s = p.s * Math.min(1, (p.life / p.max) * 3) * 0.9;
    c.moveTo(p.x, p.y);
    for (let i = 0; i < 2; i++) {
      const a = p.rot + sh[i][0], r = sh[i][1] * s;
      c.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
    }
    c.closePath();
  }
  // a fluttering paper rectangle (flip shown by squashing its height)
  function confPath(c, p) {
    const sc = Math.min(1, p.life * 1.5);
    const w = p.s * sc, h = p.s * 0.55 * Math.cos(p.ph) * sc;
    const cs = Math.cos(p.rot), sn = Math.sin(p.rot);
    c.moveTo(p.x + cs * w - sn * h, p.y + sn * w + cs * h);
    c.lineTo(p.x - cs * w - sn * h, p.y - sn * w + cs * h);
    c.lineTo(p.x - cs * w + sn * h, p.y - sn * w - cs * h);
    c.lineTo(p.x + cs * w + sn * h, p.y + sn * w - cs * h);
    c.closePath();
  }
  function drawFlashes(c, flashes, layer) {
    for (const f of flashes) {
      if (f.t < 0 || f.layer !== layer) continue;
      const k = Math.min(1, f.t / f.dur);
      switch (f.kind) {
        case 'impact': {
          // pops in oversized on the impact frame, settles, then shrinks a little as it fades
          const sc = k < 0.1 ? 1.12 - 1.2 * k : 1 - (0.2 * (k - 0.1)) / 0.9;
          const a = f.a * (k < 0.22 ? 1 : Math.pow(1 - (k - 0.22) / 0.78, 1.25));
          const r = f.r * sc;
          c.globalCompositeOperation = 'source-over';
          c.globalAlpha = a;
          c.drawImage(impactSpr(f.col, f.v), f.x - r, f.y - r, r * 2, r * 2);
          if (f.pips) chainPips(c, f.x, f.y, f.r * 0.88 * sc, f.pips, a);
          c.globalCompositeOperation = 'lighter';
          break;
        }
        case 'burst': {
          const a = k < 0.35 ? 1 : 1 - (k - 0.35) / 0.65;
          const r = f.r * (0.82 + 0.38 * ease(k));
          c.globalAlpha = a * f.a;
          c.globalCompositeOperation = 'source-over';
          // big stars stay axis-aligned: a rotated blit of a large sprite is the slow path
          rotSprite(c, burstSpr(f.col), f.x, f.y, r, f.r >= 16 ? 0 : f.rot + k * f.spin);
          c.globalCompositeOperation = 'lighter';
          if (f.r2) { c.globalAlpha = a * 0.8 * f.a; rotSprite(c, burstSpr('#ffffff'), f.x, f.y, f.r2 * (1 - 0.4 * k), f.r2 >= 16 ? 0 : -f.rot * 1.7 - k * f.spin); }
          break;
        }
        case 'glow': {
          const a = f.a * (k < 0.15 ? 1 : Math.pow(1 - (k - 0.15) / 0.85, 1.6));
          const r = Math.min(26, f.r) * (0.9 + 0.25 * k);
          c.globalAlpha = a;
          c.drawImage(haloSpr(f.col), f.x - r, f.y - r, r * 2, r * 2);
          break;
        }
        case 'rays': {
          // plain source-over fill: additive fills of long thin triangles are a slow path
          c.globalCompositeOperation = 'source-over';
          const a = Math.pow(1 - k, 1.5) * f.a * 0.85;
          const L = f.r * (0.45 + 0.55 * ease(Math.min(1, k * 1.6)));
          c.globalAlpha = a;
          c.fillStyle = f.col;
          c.beginPath();
          for (let i = 0; i < f.n; i++) {
            const an = f.rot + (i / f.n) * TAU + k * 0.25, len = L * f.len[i], wd = f.wd * (1 - 0.5 * k);
            const ca = Math.cos(an), sa = Math.sin(an);
            c.moveTo(f.x + ca * f.ri - sa * wd, f.y + sa * f.ri + ca * wd);
            c.lineTo(f.x + ca * len, f.y + sa * len);
            c.lineTo(f.x + ca * f.ri + sa * wd, f.y + sa * f.ri - ca * wd);
          }
          c.fill();
          c.globalCompositeOperation = 'lighter';
          break;
        }
        case 'pillar': {
          const a = f.a * (k < 0.2 ? k / 0.2 : Math.pow(1 - (k - 0.2) / 0.8, 1.3));
          const w = f.r * (1.2 - 0.6 * k);
          c.globalAlpha = a;
          c.drawImage(beamSpr(f.col), f.x - w, -4, w * 2, f.y + 4);
          const gr = f.r * 2.2;
          c.drawImage(haloSpr(f.col), f.x - gr, f.y - gr * 0.6, gr * 2, gr * 1.2);
          break;
        }
        case 'crescent': {
          const a = k < 0.3 ? 1 : 1 - (k - 0.3) / 0.7;
          const r = f.r * (0.7 + 0.3 * ease(k));
          c.lineCap = 'round';
          c.strokeStyle = f.col;
          for (const [lw, al] of [[4.5, 0.3], [2, 1]]) {
            c.globalAlpha = a * al; c.lineWidth = lw * (1 - 0.5 * k);
            c.beginPath(); c.ellipse(f.x, f.y, r, r * 0.62, 0, 0.12 * Math.PI, 0.88 * Math.PI); c.stroke();
          }
          c.globalAlpha = a * 0.8;
          const gr = 7 * (1 - 0.5 * k);
          c.drawImage(glowSpr(f.col), f.x - gr, f.y - gr * 0.6, gr * 2, gr * 1.6);
          c.lineCap = 'butt';
          break;
        }
      }
    }
  }
  // one gold pip per chain link on an arc under the star: the count grows with every link
  function chainPips(c, x, y, R, n, a) {
    n = Math.min(n, 6);
    const step = 0.42, r = 2.7 + 0.15 * n;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const an = Math.PI / 2 + (i - (n - 1) / 2) * step, px = x + Math.cos(an) * R, py = y + Math.sin(an) * R;
      c.moveTo(px, py - r); c.lineTo(px + r * 0.72, py); c.lineTo(px, py + r); c.lineTo(px - r * 0.72, py); c.closePath();
    }
    c.globalAlpha = a; c.lineJoin = 'round';
    c.strokeStyle = '#2a0c1e'; c.lineWidth = 1.3; c.stroke();
    c.fillStyle = '#ffe27a'; c.fill();
    c.lineJoin = 'miter';
  }
  // rings are plain strokes (source-over is ~3x cheaper than additive on big circles)
  function drawRings(c, rings, layer) {
    const op = c.globalCompositeOperation;
    c.globalCompositeOperation = 'source-over';
    for (const r of rings) {
      if (r.layer !== layer || r.t < 0) continue;
      const k = Math.min(1, r.t / r.dur);
      const a = r.ain ? Math.sin(Math.PI * k) : Math.pow(1 - k, 1.3);
      const rad = Math.max(0.5, r.r0 + (r.r1 - r.r0) * ease(k));
      const lw = r.w * (1 - 0.55 * k);
      c.strokeStyle = r.col;
      c.beginPath();
      if (r.half) c.ellipse(r.x, r.y, rad, rad * r.sy, 0, r.half > 0 ? 0 : Math.PI, r.half > 0 ? Math.PI : TAU);
      else if (r.sy === 1) c.arc(r.x, r.y, rad, 0, TAU); else c.ellipse(r.x, r.y, rad, rad * r.sy, 0, 0, TAU);
      // a soft outer stroke while the ring is small (wide strokes on huge rings cost more)
      if (r.soft && rad < 64) { c.globalAlpha = a * 0.22; c.lineWidth = lw * 2.6; c.stroke(); }
      c.globalAlpha = a; c.lineWidth = lw;
      c.stroke();
    }
    c.globalCompositeOperation = op;
  }

  // ------------------------------------------------------------ kicked-critter smear trail
  const TP = new Float32Array(2 * 11), NR = new Float32Array(2 * 11), TW = new Float32Array(11), KQ = [];
  function kickTrail(c, e, t) {
    const A = G.Art, grav = G.GRAV || 1050, N = 10;
    const hw = e.w / 2, hh = e.h / 2;
    const k0 = kickAt.get(e), y0 = launchY.get(e);
    const flight = k0 != null ? Math.max(0, FX.time - k0 - STEP) : 1;
    const vx = e.vx || 0, vy = e.vy || 0;
    // a fixed slice of recent flight (60-80 px long); past the launch point the smear runs flat,
    // so a critter launched this very frame already shows its push
    const Ttr = Math.max(0.16, (flight < 0.25 ? 80 : 62) / Math.max(80, Math.abs(vx)));
    // before the launch the smear holds the critter's present height (never below the launch
    // line), so two critters bowled off the same spot keep separate lanes
    const yFlat = y0 != null ? Math.min(y0, e.y) : e.y;
    for (let i = 0; i <= N; i++) {
      const T = (Ttr * i) / N;
      let y = e.y - vy * T + 0.5 * grav * T * T;
      if (T > flight) y = yFlat;
      else if (y0 != null && y > y0) y = y0;
      TP[i * 2] = e.x - vx * T + hw; TP[i * 2 + 1] = y + hh;
      TW[i] = Math.pow(1 - i / N, 0.6);
    }
    const tint = TINT[e.type] || '#ffd84a';
    // a critter knocked by another flying critter shares its lane: its smear is the narrower core
    const W0 = Math.max(9, e.h * 1.05) * (chainedK.has(e) && flight < 0.12 ? 0.6 : 1);
    // 1) the colour smear: one tapered polygon with a gradient, opaque at the critter fading out
    c.globalCompositeOperation = 'source-over';
    c.beginPath();
    for (let i = 0; i <= N; i++) {
      const j = Math.min(N, i + 1), h = j - 1;
      let dx = TP[j * 2] - TP[h * 2], dy = TP[j * 2 + 1] - TP[h * 2 + 1];
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const w = (W0 * TW[i]) / 2;
      if (i) c.lineTo(TP[i * 2] - dy * w, TP[i * 2 + 1] + dx * w); else c.moveTo(TP[0] - dy * w, TP[1] + dx * w);
      NR[i * 2] = TP[i * 2] + dy * w; NR[i * 2 + 1] = TP[i * 2 + 1] - dx * w;
    }
    for (let i = N; i >= 0; i--) c.lineTo(NR[i * 2], NR[i * 2 + 1]);
    c.closePath();
    const gr = c.createLinearGradient(TP[0], TP[1], TP[N * 2], TP[N * 2 + 1]);
    gr.addColorStop(0, rgba(tint, 0.9)); gr.addColorStop(0.45, rgba(tint, 0.7));
    gr.addColorStop(0.8, rgba(tint, 0.28)); gr.addColorStop(1, rgba(tint, 0));
    c.fillStyle = gr; c.globalAlpha = 1;
    c.fill();
    // 2) a hot core and speed lines on top of the smear (additive)
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    c.strokeStyle = mix(tint, '#ffffff', 0.3);
    c.globalAlpha = 0.25; c.lineWidth = W0 * 0.24;
    c.beginPath(); c.moveTo(TP[0], TP[1]);
    for (let i = 1; i <= 5; i++) c.lineTo(TP[i * 2], TP[i * 2 + 1]);
    c.stroke();
    // speed lines along the flight, either side of the smear
    c.strokeStyle = '#fff6dc'; c.lineWidth = 0.8;
    c.beginPath();
    for (const [side, n0, n1] of SPEED_LINES) {
      for (let i = n0; i <= n1; i++) {
        const ax = TP[i * 2], ay = TP[i * 2 + 1];
        const j = Math.min(N, i + 1);
        let dx = TP[j * 2] - TP[(j - 1) * 2], dy = TP[j * 2 + 1] - TP[(j - 1) * 2 + 1];
        const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
        const o = side * W0 * 0.62 * TW[i];
        if (i === n0) c.moveTo(ax - dy * o, ay + dx * o); else c.lineTo(ax - dy * o, ay + dx * o);
      }
    }
    c.globalAlpha = 0.45; c.stroke();
    c.lineCap = 'butt';
    // 3) afterimages of the critter itself along its real flight
    if (A.enemy) {
      c.globalCompositeOperation = 'source-over';
      const ex = e.x, ey = e.y, er = e.rot;
      for (let gi = GHOST_T.length - 1; gi >= 0; gi--) {
        const T = GHOST_T[gi];
        if (T > flight) continue;
        e.x = ex - vx * T; e.y = ey - vy * T + 0.5 * grav * T * T; e.rot = er - 14 * Math.sign(vx || 1) * T;
        if (y0 != null && e.y > y0) e.y = y0;
        c.globalAlpha = GHOST_A[gi];
        A.enemy(c, e, t);
      }
      e.x = ex; e.y = ey; e.rot = er;
    }
    c.globalAlpha = 1;
  }
  // [side, first sample, last sample]
  const SPEED_LINES = [[1, 1, 7], [-1, 2, 9], [0.35, 4, 10]];

  // ------------------------------------------------------------ boss wind-up
  // Dust swirls in to its feet along a flattened spiral, embers and warning sparks rise off its
  // body, converging rings tighten at its feet and glowing cracks split the ledge face under it,
  // spitting dust and chips. The cracks cool off for a moment after the leap.
  function makeWind(b) {
    const pl = b.plat, top = pl ? pl.y : b.y + b.h, face = pl ? Math.max(5, Math.min(pl.h || 8, 16)) : 8;
    const cracks = [];
    const crack = (x, y, side, steps, len) => {
      const pts = [x, y];
      for (let i = 0; i < steps; i++) {
        x += side * rr(0.7, 1.3) * len;
        // zig-zag across the ledge face, drifting downward
        y = clamp(top + face * (0.15 + 0.7 * rnd()) * (0.5 + 0.5 * (i + 1) / steps) + (i % 2 ? -1 : 1), top + 0.5, top + face - 0.8);
        pts.push(x, y);
      }
      cracks.push({ pts, n: steps });
      return pts;
    };
    for (const side of [-1, 1]) {
      const a = crack(b.cx + side * b.w * rr(0.1, 0.2), top + 0.5, side, 6 + ((rnd() * 2) | 0), 5.5);
      crack(b.cx + side * b.w * rr(0.32, 0.42), top + 0.5, side, 4, 4.5);
      // a short branch off the long crack
      const j = 2 + ((rnd() * 2) | 0);
      crack(a[j * 2], a[j * 2 + 1], side, 2, 4);
    }
    return { b, x: b.cx, y: top, cracks, out: 0, acc: 0, acc2: 0, ph: rnd() * TAU };
  }
  function swirl(p, ox, oy, rad, sy, om) {
    p.sw = 1; p.ox = ox; p.oy = oy; p.rad = rad; p.sy = sy; p.ang = rnd() * TAU;
    p.om = om; p.rs = (rad / p.max) * 0.9;
    p.x = ox + Math.cos(p.ang) * rad; p.y = oy + Math.sin(p.ang) * rad * sy;
  }
  function windupFx(b, dt) {
    const k = clamp(b.t / (b.windupDur || 0.45), 0, 1);
    const fx = b.cx, fy = b.y + b.h;
    let w = FX.wind;
    if (!w || w.b !== b || w.out > 0) w = FX.wind = makeWind(b);
    FX.windRing -= dt;
    if (FX.windRing <= 0) {
      // converging rings tighten round its feet (back half behind it, front half in front)
      FX.windRing = 0.12;
      const col = rnd() < 0.5 ? '#ff9a4a' : '#ffd08a';
      ring(fx, fy, 56, 8, 0.3, col, 2.4, { sy: 0.3, under: true, ain: true, hard: true, half: -1 });
      ring(fx, fy, 56, 8, 0.3, col, 2.4, { sy: 0.3, ain: true, hard: true, half: 1 });
    }
    const spin = b.dir < 0 ? -1 : 1;
    // dust sucked in to the feet along the vortex (windVortex draws its arms), mostly round the
    // front of its feet where it reads against the ledge
    FX.windAcc += dt * (70 + 50 * k);
    while (FX.windAcc >= 1) {
      FX.windAcc--;
      const p = part(DUSTK, fx, fy, 0, 0, rr(0.32, 0.45), rr(4.6, 6.4), pick(['#e6d4d8', '#d9c3bd', '#f0e0d8']));
      swirl(p, fx, fy - 3, rr(32, 62), 0.2, spin * rr(2, 3));
      if (rnd() < 0.75) { p.ang = (spin > 0 ? rr(-0.3, 1.6) : rr(1.5, 3.4)); p.x = fx + Math.cos(p.ang) * p.rad; p.y = fy - 3 + Math.sin(p.ang) * p.rad * 0.2; }
      p.a = 0.8; p.grow = -0.6;
    }
    w.acc2 += dt * (45 + 60 * k);
    while (w.acc2 >= 1) {
      w.acc2--;
      if (rnd() < 0.68) {
        // embers rising off its back
        const p = part(DOT, b.x + rr(0.05, 0.95) * b.w, b.y + rr(0.05, 0.8) * b.h, rr(-16, 16), -rr(40, 90), rr(0.55, 0.9), rr(1.3, 2.2), pick(EMBER_COL));
        p.g = -90; p.dr = 1;
      } else {
        // warning sparks shooting up off it
        sparks(b.cx + rr(-0.45, 0.45) * b.w, b.y + rr(0, 0.45) * b.h, 1, ['#ff6a2a', '#ffb347', '#ffe08a', '#ffffff'], 110, 200, -Math.PI / 2, 0.4, { g: -80, life: 1.2, size: 1.2, len: 14 });
      }
    }
    // the cracks spit dust and chips, mostly out at their ends (more the closer the leap)
    w.acc += dt * (12 + 30 * k);
    while (w.acc >= 1) {
      w.acc--;
      const cr = pick(w.cracks), upto = Math.max(1, Math.ceil(cr.n * (0.3 + 0.7 * k)));
      const i = Math.max(1, upto - ((rnd() * rnd() * upto) | 0)), x = cr.pts[i * 2], y = w.y;
      if (rnd() < 0.72) {
        const p = part(DUSTK, x + rr(-1.5, 1.5), y - rr(0.5, 2), rr(-12, 12), -rr(30, 70), rr(0.4, 0.62), rr(2.4, 3.6), pick(['#e0ccc8', '#cdb8bc', '#f0e0d8']));
        p.dr = 2.6; p.g = -10; p.a = 0.75; p.grow = 1.1;
      } else shards(x, y - 1, 1, STONE, 50, 120, 1.3, 2.1, { up: true, g: 520, life: 0.6 });
    }
  }
  // a dust vortex on the ground plane round its feet: tapered spiral arms that wind inward
  // (drawn behind the boss, so only the arms in front of its feet show over the ledge)
  const VX = new Float32Array(2 * 13);
  function windVortex(c, w, k, t) {
    const b = w.b, cx = w.x, cy = w.y - 3, spin = b.dir < 0 ? -1 : 1, arms = 5, N = 12;
    const Ro = 66 - 18 * k, Ri = 7, sy = 0.2, rot = w.ph + spin * t * 6;
    c.lineCap = 'round';
    c.globalCompositeOperation = 'source-over';
    for (let a = 0; a < arms; a++) {
      const a0 = rot + (a / arms) * TAU;
      for (let i = 0; i <= N; i++) {
        const u = i / N, rad = Ro + (Ri - Ro) * u, an = a0 + spin * u * 2.2;
        VX[i * 2] = cx + Math.cos(an) * rad; VX[i * 2 + 1] = cy + Math.sin(an) * rad * sy;
      }
      // tail to head: thin and faint out at the rim, thick and warm near the feet
      for (let seg = 0; seg < 3; seg++) {
        const i0 = seg * 4, i1 = i0 + 4;
        c.beginPath(); c.moveTo(VX[i0 * 2], VX[i0 * 2 + 1]);
        for (let i = i0 + 1; i <= i1; i++) c.lineTo(VX[i * 2], VX[i * 2 + 1]);
        c.globalAlpha = (0.32 + 0.26 * seg) * (0.55 + 0.45 * k);
        c.strokeStyle = seg === 2 ? '#ffc890' : '#f0e2da'; c.lineWidth = 1.2 + 1.1 * seg;
        c.stroke();
      }
    }
    c.lineCap = 'butt';
  }
  function windCracks(c, w, t) {
    const b = w.b, k = w.out > 0 ? 1 : clamp(b.t / (b.windupDur || 0.45), 0, 1);
    const fade = w.out > 0 ? Math.max(0, 1 - w.out / 0.7) : 1;
    if (fade <= 0) return;
    if (!w.out) windVortex(c, w, k, t);
    const reveal = 0.35 + 0.65 * k;
    c.beginPath();
    for (const cr of w.cracks) {
      const P = cr.pts, segs = cr.n * reveal, whole = Math.floor(segs);
      c.moveTo(P[0], P[1]);
      for (let i = 1; i <= whole; i++) c.lineTo(P[i * 2], P[i * 2 + 1]);
      const f = segs - whole;
      if (f > 0.02 && whole < cr.n) c.lineTo(P[whole * 2] + (P[whole * 2 + 2] - P[whole * 2]) * f, P[whole * 2 + 1] + (P[whole * 2 + 3] - P[whole * 2 + 1]) * f);
    }
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 0.95 * fade; c.strokeStyle = '#1a0810'; c.lineWidth = 2.8; c.stroke();
    c.globalCompositeOperation = 'lighter';
    const pu = (0.8 + 0.2 * Math.sin(t * 31)) * fade * (0.65 + 0.35 * k);
    c.globalAlpha = 0.85 * pu; c.strokeStyle = '#ff5a14'; c.lineWidth = 2.6; c.stroke();
    c.globalAlpha = pu; c.strokeStyle = '#fff0c0'; c.lineWidth = 1.2; c.stroke();
    // a hot glow pooling under its feet, and a bead of light at each crack's growing tip
    const r = 12 + 16 * k;
    c.globalAlpha = (0.3 + 0.45 * k) * fade;
    c.drawImage(glowSpr('#ff7a3a'), w.x - r * 1.7, w.y - r * 0.55, r * 3.4, r * 1.1);
    c.globalAlpha = 0.8 * pu;
    const im = glowSpr('#ffb060');
    for (const cr of w.cracks) {
      const i = Math.min(cr.n, Math.ceil(cr.n * reveal));
      c.drawImage(im, cr.pts[i * 2] - 4, cr.pts[i * 2 + 1] - 4, 8, 8);
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.lineCap = 'butt'; c.lineJoin = 'miter';
  }

  // ------------------------------------------------------------ boss leap wake (under it)
  const LP = new Float32Array(2 * 11);
  function leapTrail(c, b) {
    const L = b.leap, k = clamp(b.t / (L.dur || 1), 0, 1);
    if (k <= 0.02) return;
    const N = 10, span = Math.min(k, 0.6);
    for (let i = 0; i <= N; i++) {
      const kk = k - (span * i) / N;
      LP[i * 2] = L.x0 + (L.x1 - L.x0) * kk + b.w / 2;
      LP[i * 2 + 1] = L.y0 + (L.y1 - L.y0) * kk - Math.sin(Math.PI * kk) * L.arc + b.h / 2;
    }
    // a faint dusty wake as wide as the body tracing the arc it flew (the speed lines off its
    // trailing edge are drawn with the sprite itself)
    const W0 = b.w * 0.9;
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = '#c89a8a';
    c.beginPath();
    for (let i = 0; i <= N; i++) {
      const j = Math.min(N, i + 1), h = j - 1;
      let dx = LP[j * 2] - LP[h * 2], dy = LP[j * 2 + 1] - LP[h * 2 + 1];
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const w = (W0 / 2) * (1 - i / N);
      if (i) c.lineTo(LP[i * 2] - dy * w, LP[i * 2 + 1] + dx * w); else c.moveTo(LP[0] - dy * w, LP[1] + dx * w);
      NR[i * 2] = LP[i * 2] + dy * w; NR[i * 2 + 1] = LP[i * 2 + 1] - dx * w;
    }
    for (let i = N; i >= 0; i--) c.lineTo(NR[i * 2], NR[i * 2 + 1]);
    c.closePath();
    c.globalAlpha = 0.14; c.fill();
  }

  // ------------------------------------------------------------ falling stalactite streaks
  function dropStreaks(c, drops) {
    c.lineCap = 'round';
    c.strokeStyle = '#fff0dc';
    for (const d of drops) {
      if (d.state !== 'fall' || !(d.vy > 40)) continue;
      const cx = d.x + d.w / 2, top = d.y + 3, len = Math.min(46, d.vy * 0.09);
      c.globalAlpha = 0.5; c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(cx - 3, top); c.lineTo(cx - 3, top - len * 0.8);
      c.moveTo(cx + 3, top + 1); c.lineTo(cx + 3, top - len * 0.6);
      c.stroke();
      c.globalAlpha = 0.35; c.lineWidth = 2;
      c.beginPath(); c.moveTo(cx, top); c.lineTo(cx, top - len); c.stroke();
    }
    c.lineCap = 'butt';
  }

  // vignette pre-rendered once per display scale (0: the usual dark edge, 1: the red phase breath)
  const vig = [null, null];
  function vignette(kind) {
    const s = (G.Main && G.Main.scale) || 1;
    const v = vig[kind];
    if (v && v.s === s) return v.cv;
    const cv = document.createElement('canvas'); cv.width = (W + 24) * s; cv.height = (H + 24) * s;
    const g = cv.getContext('2d'); g.scale(s, s); g.translate(12, 12);
    const vg = g.createRadialGradient(W / 2, H / 2, H * (kind ? 0.3 : 0.4), W / 2, H / 2, H * 0.95);
    if (kind) { vg.addColorStop(0, 'rgba(150,10,30,0)'); vg.addColorStop(0.55, 'rgba(160,14,34,0.3)'); vg.addColorStop(1, 'rgba(130,8,26,0.75)'); }
    else { vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)'); }
    g.fillStyle = vg; g.fillRect(-12, -12, W + 24, H + 24);
    vig[kind] = { s, cv };
    return cv;
  }

  // camera offset in logical px (main.js applies it to the world layer only): a smooth rumble
  // scaled by game.shake and biased along the last impact's axis, plus the sprung kick-back
  FX.shakeOffset = function (game) {
    const sh = Math.max(0, game.shake || 0);
    let x = cam.x, y = cam.y;
    if (sh > 0) {
      const t = game.t, amp = 6.5 * Math.min(1.1, sh);
      const nx = Math.sin(t * 71 + 0.3) * 0.55 + Math.sin(t * 113 + 2.1) * 0.3 + Math.sin(t * 167 + 4.2) * 0.15;
      const ny = Math.sin(t * 83 + 1.7) * 0.55 + Math.sin(t * 127 + 0.4) * 0.3 + Math.sin(t * 151 + 3.3) * 0.15;
      x += nx * amp * (0.35 + 0.65 * cam.dx);
      y += ny * amp * (0.35 + 0.65 * cam.dy);
    } else { cam.dx = cam.dy = 0.7; }
    // whole device pixels only (a fractional offset resamples every blit), and within the 7 px
    // the sprite layer overscans so the frame edge never shows
    const s = (G.Main && G.Main.scale) || 1;
    OFF[0] = Math.round(clamp(x, -7, 7) * s) / s; OFF[1] = Math.round(clamp(y, -7, 7) * s) / s;
    return [OFF[0], OFF[1]];
  };

  // ------------------------------------------------------------ composite effects
  // Kick impact at the contact point: a bold painted star (dark-outlined hot spikes, golden and
  // white inner spikes, white-hot core) with a ring around it and one chain pip per link. Each
  // link's star is ~1.4x the last (gold -> orange -> red -> crimson) and keeps fading slowly for
  // half a second, so the previous links' smaller stars still show next to the newest one. Rays
  // spread behind every actor; sparks and stars start at the star's rim so none hide under it.
  const IMPACT_R = [0, 15, 21, 30, 35, 39, 42];
  function impact(x, y, lv, dir) {
    const col = LINK_COL[lv], rc = LINK_RING[lv], R = IMPACT_R[lv];
    const f = flash('impact', x, y, R, 0.5, col, { kick: true });
    f.v = lv & 1; f.pips = lv;
    // a bold ring hugs the star on the impact frame and spreads out
    ring(x, y, R * 1.12, R * 1.7, 0.32, rc, 1.9 + 0.3 * lv, { kick: true, hard: true });
    ring(x, y, R * 0.9, R * 2.3, 0.34, col, 1.4 + 0.25 * lv, { under: true, delay: 0.03 });
    if (lv >= 2) flash('rays', x, y, R * 2.7, 0.3, mix(col, '#ffffff', 0.35), { n: 6 + 2 * lv, wd: 1.1 + 0.35 * lv, a: 0.8, ri: R * 0.8, under: true });
    if (lv >= 4) ring(x, y, R * 1.2, R * 2.8, 0.4, '#ffffff', 1.3, { under: true, delay: 0.05, hard: true });
    const ang = dir ? (dir > 0 ? -0.35 : Math.PI + 0.35) : -Math.PI / 2;
    const hot = lv >= 3 ? ['#fff3b0', '#ffb347', '#ff8a3d', col] : lv === 2 ? ['#fff3b0', '#ffd166', '#ffb347', col] : ['#ffffff', '#fff3b0', '#ffd166'];
    const pre = R * 1.1;
    sparks(x, y, 5 + 3 * lv, hot, 110 + 20 * lv, 230 + 40 * lv, ang, dir ? 1.15 : Math.PI, { pre: pre + 6, pmin: pre * 0.85, size: 1.05 + 0.12 * lv, len: 9 + 2.5 * lv });
    if (dir) sparks(x, y, 2 + lv, hot, 60, 140, ang + Math.PI, 0.9, { pre, pmin: pre * 0.8 });
    if (lv >= 2) stars(x, y, lv, ['#fff3b0', col], 40, 110, 2.6, 3.6 + 0.3 * lv, { pre: pre + 2 });
  }
  // multi-layer rupture on the dying boss: the glow sits behind the body, the core over it stays
  // compact, and chunky crystal chunks (>= 5 px) fly off
  function explosion(x, y, r, big) {
    flash('glow', x, y, r * 1.3, 0.32, '#ff8a3d', { a: 0.55, under: true });
    flash('burst', x, y, Math.min(9, r * 0.5), 0.2, '#ffb347', { a: 0.85 });
    ring(x, y, r * 0.4, r * 2.4, 0.36, '#ffd6a0', 1.7, { hard: true });
    sparks(x, y, Math.round(r * 0.6), ['#ffffff', '#ffd166', '#ffb347', '#ff6b5a', '#c77dff'], 120, 300, 0, Math.PI, { pre: r * 0.7, size: 1.2, len: 13 });
    shards(x, y, big ? 6 : 4, CRYSTAL, 80, 210, 3.6, 5, { pre: r * 0.35, glint: true, lift: 80 });
    if (big) shards(x, y, 3, ['#4a6a3a', '#3f5e45', '#6a5a3a'], 60, 160, 2.4, 3.2, { pre: 4, lift: 60 });
    dots(x, y, 3, ['#ffd166', '#ff8a3d'], 30, 110, 1.4, 2.4, { g: -30 });
  }
  const crystalBack = (b) => [b.cx + rr(-18, 18), b.y + rr(2, 12)];
  const mouthOf = (b) => [b.cx + b.dir * 24, b.y + 16];

  // ------------------------------------------------------------ event subscriptions
  const on = (n, fn) => G.on(n, fn);
  on('qaReset', () => { rs = 0x5eed1; FX.clear(); FX.phaseBeatN = 0; cam.dx = cam.dy = 0.7; });

  // --- kicks and chain links: bigger, hotter every link, centred on the contact point
  on('kick', (d) => {
    const e = d.enemy;
    if (!e) return;
    const lv = clamp(d.combo || 1, 1, 6), dir = d.dir || 0;
    launchY.set(e, e.y); kickAt.set(e, FX.time);
    if (d.chained) chainedK.add(e); else chainedK.delete(e);
    let x = e.cx - dir * e.w * 0.5, y = e.y + e.h * 0.55;
    const g = G.Game;
    if (d.chained && g && g.enemies) {
      // knocked by another flying critter: the star is centred where the two of them meet
      let best = null, bd = 1e9;
      for (const o of g.enemies) {
        if (o === e || o.state !== 'kicked' || o.dead || (d.player && o.kicker !== d.player)) continue;
        const dd = Math.hypot(o.cx - e.cx, o.y + o.h / 2 - (e.y + e.h / 2));
        if (dd < bd) { bd = dd; best = o; }
      }
      if (best && bd < 40) { x = (best.cx + e.cx) / 2; y = (best.y + best.h / 2 + e.y + e.h / 2) / 2 - 1; }
    }
    // the earlier links' stars step back (behind the actors, a little dimmer) and keep fading
    for (const f of FX.flashes) if (f.kind === 'impact' && f.layer === 1) { f.layer = 3; f.a *= 0.9; }
    impact(x, y, lv, dir);
    kick(dir * (1 + 0.55 * lv), -0.5 - 0.2 * lv);
    shake(0.08 + 0.035 * lv, 1, 0.45);
    if (lv >= 3) screenFlash(LINK_COL[lv], 0.03 + 0.015 * lv, x, y);
  });

  // --- head bumps: a crescent cracks out of the ledge underside, chips and dust spray down,
  // a puff hops off the top
  on('bump', (d) => {
    const p = d.plat;
    if (!p) return;
    const x = d.x, y = p.y + p.h;
    // all of it behind the bumper (its squashed head stays readable): the crescent and star frame
    // the head, sparks and dust spray out sideways along the underside
    flash('crescent', x, y + 1, 18, 0.42, '#fff2c0', { under: true });
    flash('burst', x, y + 1, 8, 0.2, '#ffe28a', { under: true });
    ring(x, y + 1, 4, 24, 0.28, '#ffe8b0', 1.6, { sy: 0.4, under: true });
    for (const side of [-1, 1]) {
      const a = side < 0 ? Math.PI - 0.45 : 0.45;
      sparks(x + side * 5, y + 1, 4, ['#ffffff', '#ffe28a', '#ffd166'], 80, 170, a, 0.4, { pre: 6, pmin: 3, g: 300 });
      dustBurst(x + side * 7, y + 2, 2, '#b8a6c0', 40, { ang: side < 0 ? Math.PI - 0.3 : 0.3, spread: 0.4, a: 0.6, size: 0.8, g: 20 });
    }
    dustBurst(x, p.y - 1, 3, DUST, 26, { ang: -Math.PI / 2, spread: 1.2, a: 0.45, size: 0.8 });
    if (d.player && d.player.megaT > 0) ring(x, y, 4, 48, 0.35, '#c77dff', 2, { under: true });
  });
  // --- bonk: pop on the flipped critter
  on('bonk', (d) => {
    const e = d.enemy;
    if (!e) return;
    const x = e.cx, y = e.y + e.h * 0.5;
    flash('burst', x - 7, e.y - 1, 6, 0.18, '#ffe28a', { under: true });
    ring(x, y, 6, 17, 0.26, '#ffe8a8', 1.1, { under: true, hard: true });
    stars(x, e.y - 2, 3, ['#fff3b0', '#ffd166', '#ffffff'], 30, 80, 2.4, 3.6, { pre: 8, up: 50 });
  });

  // --- players: run dust, landing and jumping puffs
  on('footstep', (d) => {
    const p = d.player;
    if (!p) return;
    const dir = d.dir || p.facing || 1, x = d.x != null ? d.x : p.cx, y = d.y != null ? d.y : p.y + p.h;
    const icy = p.plat && p.plat.isIce && p.plat.isIce(x);
    const col = icy ? '#e2f4ff' : RUN_DUST;
    const n = d.kick ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const q = part(DUSTK, x - dir * rr(0, 3), y - rr(1, 2.5), -dir * rr(18, 44) * (d.kick ? 1.25 : 1), -rr(6, 20), rr(0.4, 0.6), rr(3, 4.2) * (d.kick ? 1.15 : 1), col);
      q.dr = 3.8; q.g = -10; q.a = 0.82; q.grow = 0.9;
    }
    if (d.kick) dots(x, y - 1, 2, [icy ? '#ffffff' : '#efe2ea'], 20, 50, 0.6, 1, { g: 140, life: 0.3, a: 0.5 });
  });
  on('land', (d) => {
    const p = d.player;
    if (!p) return;
    const x = p.cx, y = p.y + p.h;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const q = part(DUSTK, x + side * rr(2, 5), y - rr(1, 2.5), side * rr(36, 78), -rr(4, 14), rr(0.38, 0.55), rr(2.8, 3.8), RUN_DUST);
        q.dr = 5; q.g = -6; q.a = 0.75; q.grow = 0.9;
      }
    }
    ring(x, y, 3, 16, 0.24, '#eadcd0', 1.3, { sy: 0.3, under: true });
  });
  on('jump', (d) => {
    const p = d.player;
    if (!p) return;
    ring(p.cx, p.y + p.h, 2, 10, 0.2, '#eadcd0', 1, { sy: 0.3, under: true });
  });

  // --- Quake Stone: a ring that sweeps the arena, warm flash, every ledge coughs up dust
  on('quake', () => {
    const q = G.level && G.level.quake;
    const x = q ? q.x + q.w / 2 : 240, y = q ? q.y + q.h / 2 : 204;
    // the core stays off the stone itself so its squash reads: a crescent cracks out under it
    // where the head hit, light rays and sparks start outside it, the halo is faint
    const by = q ? q.y + q.h : y + 10;
    flash('crescent', x, by + 1, 20, 0.4, '#fff2c0', { under: true });
    flash('burst', x, by + 3, 10, 0.24, '#ffc24a', { under: true });
    flash('glow', x, y, 30, 0.4, '#ffb35a', { a: 0.3 });
    flash('rays', x, y, 125, 0.42, '#ffe2a0', { n: 12, wd: 3, a: 0.35, ri: 18 });
    ring(x, y, 36, 330, 0.8, '#ffe6a8', 4.2);
    ring(x, y, 22, 210, 0.6, '#ff9a4a', 2.4, { delay: 0.05 });
    sparks(x, y, 24, WARM.concat(['#ffffff']), 170, 420, -Math.PI / 2, Math.PI, { pre: 34, pmin: 15, size: 1.35, len: 16 });
    stars(x, y, 6, ['#fff3b0', '#ffd166'], 60, 180, 3, 4.5, { pre: 26 });
    shards(x, y, 8, ['#8f86b8', '#6d6596', '#ffb347'], 90, 220, 1.8, 2.8, { pre: 16, lift: 80 });
    if (G.level) {
      // every ledge coughs up a line of dust and sheds chips from its underside
      for (const pl of G.level.plats) {
        if (pl.isQuake || pl.hidden) continue;
        const step = pl.isFloor ? 28 : 20;
        for (let px = pl.x + rr(2, 10); px < pl.x + pl.w; px += step * rr(0.75, 1.25)) {
          if (rnd() < 0.2) continue;
          const p = part(DUSTK, px, pl.y - rr(0.5, 3), rr(-18, 18), -rr(16, 56), rr(0.55, 0.95), rr(2.6, 4.4), rnd() < 0.5 ? '#d2c2de' : '#b8a4c8');
          p.dr = 2.6; p.g = -6; p.a = rr(0.45, 0.62); p.grow = rr(0.6, 1.1);
        }
        if (!pl.isFloor) for (let px = pl.x + 14; px < pl.x + pl.w; px += 44) shards(px, pl.y + pl.h, 2, STONE, 10, 50, 1.4, 2.4, { up: false, g: 520, life: 0.8 });
      }
    }
    screenFlash('#ffc070', 0.2, x, y);
    shake(0.55, 0.3, 1);
    kick(0, 4.5);
  });

  // --- critters (the burrow spawn tell itself is drawn by the world layer)
  on('spawn', (d) => spawnPuff(d.enemy, false));
  on('recycle', (d) => spawnPuff(d.enemy, true));
  function spawnPuff(e, angry) {
    if (!e) return;
    if (e.type === 'bat') {
      // drops in from the ceiling: a shiver of dust and a glint where it will come from
      const x = e.cx;
      dustBurst(x, 6, 4, '#8a7a9a', 30, { ang: Math.PI / 2, spread: 0.8, g: 60, a: 0.5 });
      stars(x, 10, 2, ['#e0c8ff'], 10, 30, 2.4, 3.2, { up: 0 });
      return;
    }
    const left = e.x < W / 2;
    const A = G.Art;
    const m = A.burrowMouth ? A.burrowMouth(left ? 0 : W, G.TOP_TIER_Y, !left) : { x: left ? 18 : W - 18, y: G.TOP_TIER_Y - 8 };
    dustBurst(m.x, m.y + 5, 5, angry ? '#a0705a' : '#a8927c', 50, { ang: left ? -0.3 : Math.PI + 0.3, spread: 0.7, g: 30, a: 0.6, size: 0.9 });
    if (angry) dots(m.x, m.y, 4, ['#ff9a2a', '#ffb347'], 20, 70, 1, 1.8, { g: -20 });
  }
  on('wake', (d) => {
    const e = d.enemy;
    if (!e) return;
    const x = e.cx, y = e.y + e.h / 2;
    ring(x, y, 4, 22, 0.32, '#ffffff', 2);
    flash('glow', x, y, 16, 0.3, '#fff4d0', { a: 0.9 });
    sparks(x, y, 7, ['#ffffff', '#fff4d0', '#ffe6a0'], 70, 160, -Math.PI / 2, 1, { pre: 6 });
  });
  on('angry', (d) => {
    const e = d.enemy;
    if (!e) return;
    ring(e.cx, e.y + e.h / 2, 3, 18, 0.3, '#ff9a2a', 1.6);
    dustBurst(e.cx, e.y, 4, '#d8c8d8', 30, { ang: -Math.PI / 2, spread: 0.9, a: 0.5, size: 0.8, g: -30 });
  });
  on('frenzy', (d) => {
    const e = d.enemy;
    if (!e) return;
    ring(e.cx, e.y + e.h / 2, 4, 30, 0.4, '#ff4ab8', 2.4);
    flash('burst', e.cx, e.y + e.h / 2, 10, 0.25, '#ff4ab8');
  });
  on('swoop', (d) => {
    const e = d.enemy;
    if (!e) return;
    // dive-bomb glint
    const p = part(STAR, e.cx, e.y + e.h * 0.4, 0, 0, 0.35, 6, '#ff6a6a');
    p.vr = 6;
    ring(e.cx, e.y + e.h * 0.4, 2, 14, 0.25, '#ff6a6a', 1.4);
  });
  on('shatter', (d) => {
    const e = d.enemy;
    if (!e) return;
    const x = e.cx, y = e.y + e.h / 2;
    flash('burst', x, y, 11, 0.24, '#bff0ff', { r2: 6 });
    ring(x, y, 4, 28, 0.32, '#dff8ff', 1.8);
    shards(x, y, 12, ICE, 80, 200, 1.6, 3, { pre: 5, glint: true, lift: 70 });
    stars(x, y, 3, ['#e6fbff', '#8fe3ff'], 30, 90, 2.4, 3.4);
  });
  on('split', (d) => {
    const e = d.enemy;
    if (!e) return;
    ring(e.cx, e.y + e.h / 2, 4, 24, 0.3, '#7dffb0', 1.8);
    shards(e.cx, e.y + e.h / 2, 7, ['#5fd49a', '#a5d85a', '#3fae7a'], 60, 150, 1.4, 2.4, { lift: 60 });
  });
  on('snuff', (d) => {
    const w = d.wisp;
    if (!w) return;
    const x = w.cx, y = w.y + w.h / 2;
    ring(x, y, 3, 20, 0.3, '#ffb347', 1.6);
    dustBurst(x, y, 4, '#7a6a7a', 26, { g: -30, a: 0.55 });
    dots(x, y, 6, ['#ffb347', '#ff6b5a'], 20, 70, 1, 1.8, { g: -60 });
  });

  // --- pickups
  on('collect', (d) => {
    const k = d.pickup;
    if (!k) return;
    const x = k.cx, y = k.y + 4;
    if (k.kind === 'coin') {
      ring(x, y, 2, 13, 0.26, '#ffd34a', 1.2);
      stars(x, y, 3, ['#fff6c0', '#ffd34a'], 20, 70, 2.2, 3.4, { pre: 3, up: 40 });
      return;
    }
    const col = (G.Art.gemColor && G.Art.gemColor[k.kind]) || '#c77dff';
    flash('burst', x, y, 12, 0.3, col, { r2: 6 });
    ring(x, y, 3, 30, 0.4, col, 2);
    ring(x, y, 2, 18, 0.3, '#ffffff', 1.2, { delay: 0.06 });
    stars(x, y, 6, [col, '#ffffff'], 40, 110, 2.6, 4, { pre: 4, up: 30 });
  });

  // --- players
  on('hurt', (d) => {
    const p = d.player;
    if (!p) return;
    const x = p.cx, y = p.y + p.h / 2;
    flash('burst', x, y, 15, 0.3, '#ff5a6a', { r2: 7 });
    ring(x, y, 5, 44, 0.42, '#ff6a7a', 2.6);
    sparks(x, y, 14, ['#ff5a6a', '#ffffff', '#ffb0b8'], 100, 240, 0, Math.PI, { pre: 8, size: 1.2 });
    screenFlash('#ff3a5a', 0.12, x, y);
    kick(rr(-2, 2), -2.5);
  });
  on('shieldPop', (d) => {
    const p = d.player;
    if (!p) return;
    const x = p.cx, y = p.y + p.h / 2;
    ring(x, y, 10, 34, 0.38, '#8fd8ff', 2.4);
    flash('glow', x, y, 22, 0.3, '#8fd8ff', { a: 0.8 });
    shards(x, y, 8, ['#cfefff', '#8fd8ff', '#ffffff'], 60, 150, 1.2, 2.2, { pre: 10, glint: true, lift: 40 });
  });
  on('respawn', (d) => {
    const p = d.player;
    if (!p) return;
    const col = (G.Art.playerPalette && G.Art.playerPalette[p.idx] && G.Art.playerPalette[p.idx].light) || '#fff3c0';
    flash('pillar', p.cx, p.y + p.h, 7, 0.75, col, { a: 0.9 });
    ring(p.cx, p.y + p.h, 3, 26, 0.4, col, 1.8, { sy: 0.35 });
    stars(p.cx, p.y + p.h / 2, 5, [col, '#ffffff'], 10, 50, 2.4, 3.4, { up: 50, g: -20 });
  });
  on('oneUp', (d) => {
    const p = d.player;
    if (!p) return;
    ring(p.cx, p.y + p.h / 2, 6, 34, 0.45, '#7dffb0', 2);
    stars(p.cx, p.y, 6, ['#7dffb0', '#ffffff'], 30, 90, 2.6, 3.6, { up: 40 });
  });
  on('waveClear', (d) => {
    const g = G.Game;
    if (d.def && d.def.boss) { startCelebration(9); return; }
    if (!g) return;
    for (const p of g.players) if (p.alive) {
      ring(p.cx, p.y + p.h / 2, 6, 30, 0.45, '#ffd166', 1.6);
      stars(p.cx, p.y + p.h / 2, 5, ['#fff3b0', '#ffd166', '#5ef0d4'], 30, 90, 2.4, 3.6, { up: 60 });
    }
  });
  on('victory', () => {
    startCelebration(10);
    // party cannons in both bottom corners: confetti, ribbons, coins and gems
    for (const side of [-1, 1]) {
      const x = side < 0 ? 12 : W - 12;
      const dir = () => { const a = -Math.PI / 2 - side * rr(0.25, 0.8), sp = rr(140, 330); return [Math.cos(a) * sp, Math.sin(a) * sp]; };
      for (let i = 0; i < 34; i++) { const v = dir(); confetti(x, H - 30, v[0], v[1], rr(5, 7)).dr = 1.6; }
      for (let i = 0; i < 8; i++) { const v = dir(); ribbon(x, H - 30, v[0], v[1]).dr = 1.6; }
      for (let i = 0; i < 6; i++) { const v = dir(); coin(x, H - 30, v[0], v[1]).dr = 1.2; }
      for (let i = 0; i < 4; i++) { const v = dir(); gem(x, H - 30, v[0], v[1]).dr = 1.2; }
      sparkleBurst(x + side * -18, H - 40);
    }
  });
  function startCelebration(sec) { FX.celebT = Math.max(FX.celebT, sec); }

  // --- falling stalactites
  on('dropWarn', (d) => {
    const s = d.drop;
    if (!s) return;
    const x = s.x + s.w / 2, y = crackY(s) + 1;
    dustBurst(x, y, 3, CEIL_DUST[0], 22, { ang: Math.PI / 2, spread: 1.2, g: 60, a: 0.55, size: 0.7 });
    shards(x, y, 2, ROCK, 10, 40, 0.8, 1.3, { up: false, g: 480, life: 0.9 });
  });
  on('dropFall', (d) => {
    const s = d.drop;
    if (!s) return;
    const x = s.x + s.w / 2, y = Math.max(HUD_Y + 7, s.y + 2);
    ring(x, y, 2, 12, 0.22, '#e8d8c8', 1.3, { sy: 0.5, hard: true });
    dustBurst(x, y + 1, 4, CEIL_DUST[1], 40, { ang: Math.PI / 2, spread: 1, g: 60, a: 0.6, size: 0.8 });
    shards(x, y, 3, ROCK, 20, 60, 0.9, 1.5, { up: false, g: 520, life: 0.9 });
  });
  on('dropShatter', (d) => {
    const s = d.drop;
    const x = d.x != null ? d.x : s ? s.x + s.w / 2 : W / 2, y = d.y != null ? d.y : s ? s.y + s.h : H - 24;
    if (d.cleared) { // swept away at the knockout: a quiet crumble
      dustBurst(x, y - 4, 2, CEIL_DUST[0], 24, { a: 0.45, size: 0.8 });
      shards(x, y - 4, 3, ROCK, 20, 70, 1, 1.8, { g: 520, life: 0.7 });
      return;
    }
    flash('burst', x, y - 3, 7, 0.16, '#ffe2b0');
    ring(x, y, 3, 30, 0.3, '#d8c4b4', 1.4, { sy: 0.32, under: true, hard: true });
    shards(x, y - 4, 7, ROCK, 60, 190, 2.5, 3.6, { up: true, lift: 60, life: 1.1 });
    shards(x, y - 6, 3, CRYSTAL, 70, 170, 2.5, 3.2, { up: true, glint: true, lift: 80, life: 1.1 });
    shards(x, y - 3, 5, ROCK, 40, 140, 1, 1.6, { up: true, lift: 40 });
    dustBurst(x, y - 3, 6, '#b8a6b0', 60, { ang: -Math.PI / 2, spread: 1.4, a: 0.6, size: 1.15, g: -10 });
    sparks(x, y - 2, 5, ['#fff3d0', '#ffd8a0'], 80, 180, -Math.PI / 2, 1.2, { pre: 3 });
    wave(x - 6, y, -1, 220, 30, '#b8a6b0'); wave(x + 6, y, 1, 220, 30, '#b8a6b0');
    shake(0.16, 0, 1);
    kick(0, 1.4);
  });

  // --- boss
  on('bossLand', (d) => {
    const b = d.boss;
    if (!b) return;
    const x = b.cx, y = b.y + b.h;
    ring(x, y, 10, 120, 0.5, '#ffd6a0', 2.6, { sy: 0.24, under: true });
    ring(x, y, 6, 80, 0.42, '#fff3d8', 1.6, { sy: 0.24, delay: 0.05, under: true });
    wave(x - 18, y, -1, 260, 120); wave(x + 18, y, 1, 260, 120);
    dustBurst(x, y - 3, 8, DUST, 70, { ang: -Math.PI / 2, spread: 1.4, a: 0.6, size: 1.3 });
    shards(x, y - 2, 6, STONE, 70, 160, 1.6, 2.8, { up: true });
    shake(0.35, 0.2, 1);
    kick(0, 3.5);
  });
  on('bossStomp', (d) => {
    const b = d.boss;
    if (!b) return;
    const x = b.cx, y = b.y + b.h;
    ring(x, y, 20, 250, 0.7, '#ffcf8a', 4, { sy: 0.2, under: true });
    flash('glow', x, y, 40, 0.35, '#ffb35a', { a: 0.6, under: true });
    wave(x - 30, y, -1, 330, W); wave(x + 30, y, 1, 330, W);
    sparks(x, y - 2, 12, WARM, 120, 260, -Math.PI / 2, 1.2, { pre: 10 });
    kick(0, 2.5);
  });
  on('bossLeap', (d) => {
    const b = d.boss;
    if (!b) return;
    dustBurst(b.cx, b.y + b.h - 2, 7, DUST, 60, { ang: -Math.PI / 2, spread: 1.3, a: 0.55, size: 1.2 });
    ring(b.cx, b.y + b.h, 6, 50, 0.35, '#ffe0b0', 2, { sy: 0.25, under: true });
    shards(b.cx, b.y + b.h - 1, 4, STONE, 50, 120, 1.4, 2.4, { up: true });
  });
  on('bossWindup', (d) => {
    const b = d.boss;
    if (!b) return;
    // anticipation: the ledge cracks under it and energy gathers at its feet (windupFx keeps it
    // going for the whole wind-up)
    FX.wind = makeWind(b); FX.windRing = 0; FX.windAcc = 0;
    ring(b.cx, b.y + b.h / 2, 46, 8, Math.max(0.25, b.windupDur || 0.45) * 0.9, '#ffcf8a', 1.6, { ain: true, under: true });
    dustBurst(b.cx, b.y + b.h - 2, 5, DUST, 40, { ang: -Math.PI / 2, spread: 1.4, a: 0.45 });
    shards(b.cx, b.y + b.h - 1, 3, STONE, 40, 100, 1.2, 2, { up: true, life: 0.6 });
  });
  on('bossSpitStart', (d) => {
    const b = d.boss;
    if (!b) return;
    const [x, y] = mouthOf(b);
    ring(x, y, 22, 4, 0.5, '#9dff7a', 1.8, { ain: true });
    flash('glow', x, y, 14, 0.55, '#7dff8a', { a: 0.6 });
  });
  on('bossSpit', (d) => {
    const b = d.boss;
    if (!b) return;
    const [x, y] = mouthOf(b);
    ring(x, y, 3, 20, 0.28, '#9dff7a', 1.6);
    shards(x, y, 6, ['#5fd49a', '#a5d85a', '#3fae7a'], 60, 140, 1.2, 2.2, { lift: 40 });
  });
  on('bossCrack', (d) => {
    const b = d.boss;
    if (!b) return;
    const n = clamp(d.crack || 1, 1, 4);
    const [x, y] = crystalBack(b);
    flash('burst', x, y, 9 + 2 * n, 0.24, '#ffe28a', { r2: 5 });
    ring(x, y, 4, 24 + 6 * n, 0.3, '#fff3c0', 1.8);
    sparks(x, y, 10 + 4 * n, ['#ffffff', '#ffe28a', '#5ef0d4'], 120, 260, -Math.PI / 2, 1.2, { pre: 8, size: 1.2 });
    shards(x, y, 2 + n, CRYSTAL, 60, 150, 2.4, 3.4, { up: true, glint: true });
    kick(rr(-1, 1), 1.5);
  });
  on('bossFlip', (d) => {
    const b = d.boss;
    if (!b) return;
    const x = b.cx, y = b.y + b.h / 2;
    flash('burst', x, y, 30, 0.34, '#ffc23d', { r2: 14, under: true });
    flash('rays', x, y, 100, 0.4, '#fff0c0', { n: 12, wd: 2.6, a: 0.4, under: true });
    flash('burst', x, y - 6, 10, 0.2, '#fff0b0', { a: 0.8 });
    ring(x, y, 14, 100, 0.48, '#fff4c8', 3);
    ring(x, y, 10, 70, 0.4, '#ffc23d', 2, { delay: 0.06 });
    sparks(x, y, 22, HOT.concat(['#ffb347']), 150, 340, 0, Math.PI, { pre: 26, pmin: 14, size: 1.3, len: 14 });
    stars(x, y, 6, ['#fff3b0', '#ffd166', '#ffffff'], 50, 150, 3, 4.6, { pre: 20 });
    shards(x, y, 7, CRYSTAL, 80, 200, 2.6, 3.6, { pre: 10, glint: true, lift: 60 });
    screenFlash('#fff4d0', 0.08, x, y);
    shake(0.4, 0.3, 1);
    kick(0, 2.5);
  });
  on('bossHurt', (d) => {
    const b = d.boss;
    if (!b) return;
    const x = b.cx, y = b.y + b.h / 2;
    const ko = !(d.hp > 0); // the killing blow gets the knockout instead of a flash over the body
    if (!ko) {
      flash('burst', x, y, 20, 0.3, '#b98cff', { r2: 10 });
      flash('glow', x, y, 26, 0.3, '#e0c8ff', { a: 0.35 });
      ring(x, y, 20, 95, 0.5, '#ffffff', 3.4);
      ring(x, y, 8, 66, 0.42, '#c77dff', 2.4, { delay: 0.05 });
      screenFlash('#ffffff', 0.12, x, y);
    }
    sparks(x, y, ko ? 12 : 18, ['#e6d0ff', '#5ef0d4', '#c77dff', '#ffffff'], 150, 340, 0, Math.PI, { pre: 30, pmin: 18, size: 1.35, len: 15 });
    shards(x, y - 6, ko ? 5 : 12, CRYSTAL, 90, 240, 3.4, 4.8, { pre: 16, glint: true, lift: 90 });
    if (!ko) stars(x, y, 5, ['#ffffff', '#c77dff'], 40, 120, 3, 4.4, { pre: 12 });
    shake(0.6, 0.35, 1);
    kick(0, 4);
  });
  // phase change: a big red shockwave, the ceiling sheds for a couple of seconds and the arena
  // breathes (red heartbeat vignette + camera thumps)
  on('bossPhase', (d) => {
    const b = d.boss;
    if (!b) return;
    const x = b.cx, y = b.y + b.h / 2;
    ring(x, y, 24, 360, 0.9, '#ff4a3a', 4.5, { under: true });
    ring(x, y, 14, 240, 0.7, '#ffd0a0', 2.4, { delay: 0.08, under: true });
    ring(x, b.y + b.h, 10, 150, 0.6, '#ff8a5a', 3, { sy: 0.24, under: true });
    flash('rays', x, y, 150, 0.6, '#ff6a4a', { n: 14, wd: 3.2, a: 0.5, under: true });
    flash('burst', x, y, 26, 0.32, '#ff5a3a', { r2: 12, under: true });
    sparks(x, y, 18, ['#ff6a4a', '#ffb347', '#ffffff'], 140, 320, 0, Math.PI, { pre: 26, pmin: 16, size: 1.3, len: 14 });
    dustBurst(x, b.y + 4, 6, '#d8b8c8', 40, { ang: -Math.PI / 2, spread: 1.2, a: 0.5, g: -40, size: 1.2 });
    screenFlash('#ff3a3a', 0.12, x, y);
    shake(0.5, 0.2, 1);
    kick(0, 3);
    FX.phaseT = PHASE_DUR; FX.phaseAcc = 0; FX.phaseBeatN = 0;
    FX.sifts = [];
    for (let i = 0; i < 4; i++) {
      let sx = rr(24, W - 24);
      if (Math.abs(sx - x) < 40) sx = (sx + W / 2) % W;
      FX.sifts.push({ x: clamp(sx, 20, W - 20), acc: rnd() });
    }
  });
  on('bossRecover', (d) => {
    const b = d.boss;
    if (!b) return;
    ring(b.cx, b.y + b.h, 8, 60, 0.4, '#ff8a5a', 2, { sy: 0.28, under: true });
    dustBurst(b.cx, b.y + b.h - 3, 6, DUST, 50, { ang: -Math.PI / 2, spread: 1.3, a: 0.5 });
  });
  // The killing blow: a white-hot freeze-frame. The big star, rays and rings sit BEHIND the boss
  // (a backlight that frames its silhouette); over the body only a short, translucent flash.
  function knockout(b) {
    if (!b || FX._ko.has(b)) return;
    FX._ko.add(b);
    const x = b.cx, y = b.y + b.h / 2;
    flash('burst', x, y, 26, 0.36, '#ffe28a', { under: true });
    flash('rays', x, y, 160, 0.6, '#fff6d8', { n: 12, wd: 3.4, a: 0.6, under: true });
    ring(x, y, 34, 300, 0.85, '#ffffff', 5, { under: true });
    ring(x, y, 20, 200, 0.7, '#ffc23d', 3, { delay: 0.06, under: true });
    ring(x, b.y + b.h, 16, 120, 0.6, '#ffe6b0', 2.6, { sy: 0.24, under: true });
    flash('glow', x, y, 20, 0.12, '#ffffff', { a: 0.5 });
    sparks(x, y, 24, ['#ffffff', '#fff3b0', '#ffd166', '#ff7ab8', '#c77dff', '#5ef0d4'], 160, 420, 0, Math.PI, { pre: 40, pmin: 22, size: 1.5, len: 18 });
    // its crystal crown bursts: big faceted teal and purple chunks fly out all round, plus chips
    // (two fans, out to the left and right where the arena is open, a little upward)
    chunks(x - 6, y - 4, 6, 7.5, 10, 150, 260, { a0: Math.PI + 0.22, spread: 0.85, pre: 24, lift: 50 });
    chunks(x + 6, y - 4, 6, 7.5, 10, 150, 260, { a0: -0.22, spread: 0.85, pre: 24, lift: 50 });
    shards(x, y, 8, CRYSTAL, 100, 280, 3, 4.4, { pre: 22, glint: true, lift: 110 });
    stars(x, y, 6, ['#ffffff', '#fff3b0', '#c77dff'], 60, 180, 3.4, 5, { pre: 30 });
    screenFlash('#ffffff', 0.22, x, y);
    FX.koT = KO_TINT;
    shake(0.7, 0.5, 1);
    kick(0, 5);
  }
  on('bossDie', (d) => knockout(d.boss));
  on('knockout', (d) => knockout(d.boss));
  // death throes: A's ruptures (bossPop) become compact explosions that throw crystal chunks
  on('bossPop', (d) => {
    const b = d.boss;
    const x = d.x != null ? d.x : b ? b.cx : W / 2, y = d.y != null ? d.y : b ? b.y + b.h / 2 : H / 2;
    const k = d.k || 0;
    explosion(x, y, (d.big ? 16 : 11) + 5 * k, !!d.big);
    if (d.big) { screenFlash('#ffc080', 0.12, x, y); chunks(x, y, 3, 5, 7, 120, 220, { pre: 6, lift: 60 }); }
    kick(rr(-2, 2), rr(1, 2.5) * (d.big ? 1.5 : 1));
  });
  on('bossExplode', (d) => {
    const b = d.boss;
    const x = b ? b.cx : W / 2, y = b ? b.y + b.h / 2 : H / 2;
    flash('burst', x, y, 46, 0.6, '#ffd166', { r2: 28 });
    flash('glow', x, y, 26, 0.55, '#fff0d0', { a: 0.8 });
    flash('rays', x, y, 280, 0.75, '#fff6d8', { n: 18, wd: 4.5, a: 0.5 });
    ring(x, y, 40, 380, 1, '#ffffff', 6);
    ring(x, y, 24, 280, 0.85, '#ffd166', 3.6, { delay: 0.07 });
    ring(x, y, 12, 200, 0.75, '#c77dff', 2.6, { delay: 0.14 });
    sparks(x, y, 60, ['#ffffff', '#fff3b0', '#ffd166', '#ffb347', '#ff7ab8', '#c77dff', '#5ef0d4'], 180, 480, 0, Math.PI, { pre: 50, size: 1.6, len: 20 });
    shards(x, y, 20, CRYSTAL, 120, 320, 2.8, 4.8, { pre: 20, glint: true, lift: 140 });
    chunks(x, y, 14, 6, 9.5, 160, 320, { spread: Math.PI, pre: 16, lift: 90 });
    stars(x, y, 14, ['#ffffff', '#fff3b0', '#5ef0d4', '#ff9ad8'], 60, 220, 3.4, 5.2, { pre: 30 });
    dustBurst(x, y, 8, '#4a3048', 90, { a: 0.55, size: 1.4, g: -20 });
    screenFlash('#ffffff', 0.3, x, y);
    shake(0.9, 0.6, 1);
    kick(0, 6);
    startCelebration(9);
  });
})();
