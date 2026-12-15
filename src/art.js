// Every visual is drawn procedurally here. Swap these functions for sprites later.
(function () {
  const G = window.G;
  const W = G.W, H = G.H;
  const A = (G.Art = {});

  function rr(c, x, y, w, h, r) {
    c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h);
  }
  function circ(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); }
  function ell(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2); }
  A.rr = rr;

  // tier tint: calm -> furious
  // (red is reserved for danger telegraphs: tiers climb amber -> orange -> violet)
  const TIER = {
    grub:  ['#7bbf4a', '#d8c23a', '#e8873a', '#b45ae8'],
    quill: ['#8d6ad8', '#d8a83a', '#e88a3a', '#c04ae8'],
    sting: ['#f2c84b', '#f2a33b', '#f2803b', '#c050e0'],
    mole:  ['#9a8070', '#c9a24a', '#d08040', '#a850d8'],
    rime:  ['#8fe3ff', '#d8d47a', '#e8a060', '#c08cff'],
    bat:   ['#7a5ab8', '#c8a040', '#d88040', '#b040d8'],
    blob:  ['#5fd49a', '#c8d85a', '#e0a24a', '#b458e8'],
    mini:  ['#5fd49a', '#c8d85a', '#e0a24a', '#b458e8'],
  };

  // Draw fn at x, plus wrapped copies when straddling the screen edge.
  A.wrapped = function (c, e, fn, margin = 24) {
    fn(0);
    if (e.x < margin) { c.save(); c.translate(W, 0); fn(W); c.restore(); }
    if (e.x + e.w > W - margin) { c.save(); c.translate(-W, 0); fn(-W); c.restore(); }
  };

  // ---------------------------------------------------------- background
  A.buildBackground = function () {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'); const R = G.rng(4242);
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#0a0818'); grd.addColorStop(0.55, '#1a1233'); grd.addColorStop(1, '#2b1838');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);

    // distant pillars
    for (let i = 0; i < 9; i++) {
      const x = R() * W, w = 14 + R() * 26;
      const pg = g.createLinearGradient(x, 0, x + w, 0);
      pg.addColorStop(0, 'rgba(40,28,70,0.0)'); pg.addColorStop(0.5, 'rgba(52,36,88,0.55)'); pg.addColorStop(1, 'rgba(40,28,70,0.0)');
      g.fillStyle = pg; g.fillRect(x, 0, w, H);
    }
    // glow pools
    const glow = (x, y, r, col) => {
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'lighter'; g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalCompositeOperation = 'source-over';
    };
    for (let i = 0; i < 7; i++) glow(R() * W, 60 + R() * 170, 40 + R() * 60, i % 2 ? 'rgba(60,200,190,0.10)' : 'rgba(170,80,220,0.10)');

    // ceiling layers with stalactites
    const layers = [['#140f28', 22, 46], ['#1c1536', 12, 30], ['#251b45', 4, 18]];
    for (const [col, base, amp] of layers) {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, 0);
      for (let x = 0; x <= W; x += 4) {
        let y = base + R() * 6;
        if (R() < 0.09) y += amp * (0.5 + R());
        g.lineTo(x, y);
        if (R() < 0.06) { g.lineTo(x + 2, y + amp * (0.6 + R())); }
      }
      g.lineTo(W, 0); g.closePath(); g.fill();
    }
    // crystals
    const crystal = (x, y, s, col, up) => {
      g.fillStyle = col; g.beginPath();
      g.moveTo(x, y); g.lineTo(x + s * 0.4, y + (up ? -s : s)); g.lineTo(x + s * 0.8, y); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath();
      g.moveTo(x + s * 0.2, y); g.lineTo(x + s * 0.4, y + (up ? -s : s) * 0.8); g.lineTo(x + s * 0.4, y); g.closePath(); g.fill();
    };
    for (let i = 0; i < 26; i++) {
      const x = R() * W, col = R() < 0.5 ? '#3fd6c6' : '#b26cf0';
      glow(x + 3, 22, 14, col === '#3fd6c6' ? 'rgba(63,214,198,0.25)' : 'rgba(178,108,240,0.25)');
      crystal(x, 14 + R() * 12, 4 + R() * 7, col, false);
    }
    // back floor mounds + glow mushrooms
    g.fillStyle = '#20163a'; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, 220 + Math.sin(x * 0.03) * 8 + R() * 6);
    g.lineTo(W, H); g.fill();
    for (let i = 0; i < 16; i++) {
      const x = R() * W, y = 226 + R() * 16, s = 2 + R() * 4, col = R() < 0.5 ? '#5ef0d4' : '#f08ad8';
      glow(x, y - s, s * 4, col === '#5ef0d4' ? 'rgba(94,240,212,0.25)' : 'rgba(240,138,216,0.22)');
      g.fillStyle = '#d9cfe8'; g.fillRect(x - 0.5, y - s, 1.5, s);
      g.fillStyle = col; ell(g, x + 0.25, y - s, s, s * 0.55); g.fill();
    }
    // wall moss/vines on mid layer
    for (let i = 0; i < 18; i++) {
      const x = R() * W, len = 10 + R() * 40;
      g.strokeStyle = 'rgba(80,140,90,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, 20);
      for (let y = 20; y < 20 + len; y += 4) g.lineTo(x + Math.sin(y * 0.3 + i) * 2, y);
      g.stroke();
    }
    return cv;
  };

  // ---------------------------------------------------------- platforms
  A.platform = function (c, p, t, charges) {
    if (p.hidden) return;
    if (p.isQuake) return A.quakeStone(c, p, t, charges);
    if (p.isFloor) {
      c.fillStyle = '#3a2a3a'; c.fillRect(0, p.y, W, p.h);
      for (let row = 0; row < 3; row++) for (let i = -1; i < W / 16 + 1; i++) {
        const x = i * 16 + (row % 2) * 8, y = p.y + 3 + row * 8;
        c.fillStyle = ['#5a4252', '#4f3a4a', '#634a5a'][(i * 7 + row * 3 + 99) % 3];
        c.fillRect(x + 1, y, 14, 7);
      }
      c.fillStyle = '#4f9a48'; c.fillRect(0, p.y, W, 3);
      c.fillStyle = '#76c35e'; for (let x = 0; x < W; x += 6) c.fillRect(x, p.y, 3, 1);
      return;
    }
    for (let i = 0; i < p.tiles; i++) {
      const tx = p.x + i * 8, w = Math.min(8, p.x + p.w - tx);
      const off = Math.round(p.offsetAt(tx + 4));
      const y = p.y + off;
      const l = 30 + p.shade[i] * 10;
      c.fillStyle = `hsl(18,22%,${l}%)`; c.fillRect(tx, y, w, p.h);
      c.fillStyle = `hsl(18,22%,${l + 9}%)`; c.fillRect(tx, y + 2, w, 1);
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(tx + w - 1, y + 2, 1, p.h - 2); c.fillRect(tx, y + p.h - 2, w, 2);
      c.fillStyle = '#4f9a48'; c.fillRect(tx, y, w, 2);
      if (p.moss[i] > 0.6) { c.fillStyle = '#3f7f3a'; c.fillRect(tx + ((p.moss[i] * 37) % 6), y + p.h, 1, 2 + ((p.moss[i] * 10) % 4)); }
      if (p.ice[i] > 0) {
        const a = Math.min(1, p.ice[i] / 2);
        c.fillStyle = `rgba(170,235,255,${0.85 * a})`; c.fillRect(tx, y - 1, w, 4);
        c.fillStyle = `rgba(255,255,255,${0.9 * a})`; c.fillRect(tx + ((i * 3) % 5), y - 1, 2, 1);
        c.fillStyle = `rgba(170,235,255,${0.6 * a})`; c.fillRect(tx + 3, y + p.h, 1, 2);
      }
    }
  };

  A.quakeStone = function (c, p, t, charges) {
    const off = p.offsetAt(0), x = p.x, y = p.y + off;
    c.fillStyle = '#4a4466'; rr(c, x, y, p.w, p.h, 3); c.fill();
    c.fillStyle = '#625b86'; rr(c, x + 1, y + 1, p.w - 2, 4, 2); c.fill();
    const pulse = 0.55 + Math.sin(t * 4) * 0.25;
    const col = charges >= 3 ? '#ffb347' : charges === 2 ? '#ffd166' : '#ff6b5a';
    c.save(); c.globalAlpha = pulse; c.fillStyle = col;
    // rune: Q-ish glyph
    c.lineWidth = 1.5; c.strokeStyle = col; circ(c, x + 12, y + 7, 4); c.stroke();
    c.beginPath(); c.moveTo(x + 14, y + 9); c.lineTo(x + 17, y + 12); c.stroke();
    c.restore();
    for (let i = 0; i < 3; i++) { c.fillStyle = i < charges ? col : '#2b2640'; c.fillRect(x + 4 + i * 6, y + p.h - 3, 4, 2); }
  };

  A.burrow = function (c, x, y, flip) {
    // hollow-log burrow mouths at the arena corners
    c.save(); c.translate(x, y); if (flip) c.scale(-1, 1);
    c.fillStyle = '#5b3b26'; rr(c, -2, -22, 32, 22, 6); c.fill();
    c.fillStyle = '#7a5235'; for (let i = 0; i < 4; i++) c.fillRect(2 + i * 7, -20, 2, 18);
    c.fillStyle = '#3d2618'; ell(c, 28, -11, 6, 10); c.fill();
    c.fillStyle = '#0c0712'; ell(c, 28, -11, 4, 8); c.fill();
    c.fillStyle = '#4f9a48'; rr(c, -2, -23, 24, 3, 1); c.fill();
    c.restore();
  };

  // ---------------------------------------------------------- player ("Thunkling")
  const PPAL = [
    { body: '#e8a33d', dark: '#a8621c', light: '#ffd27a', belly: '#f8dca8', helm: '#9aa0b8', helmD: '#6b7088' },
    { body: '#3ec7b5', dark: '#1f7f78', light: '#9af0e0', belly: '#d2f7ee', helm: '#b8a09a', helmD: '#88706b' },
  ];
  A.playerPalette = PPAL;
  A.player = function (c, p, t) {
    if (p.out) return;
    const pal = PPAL[p.idx];
    const blink = p.invuln > 0 && !p.dead && Math.floor(t * 18) % 2 === 0;
    c.save();
    c.translate(Math.round(p.x + p.w / 2), Math.round(p.y + p.h));
    if (p.dead) { c.translate(0, -p.h / 2); c.rotate(Math.min(Math.PI, p.deathT * 8)); c.translate(0, p.h / 2); }
    c.scale(p.facing * p.sx, p.sy);
    if (blink) c.globalAlpha = 0.35;
    const moving = p.onGround && Math.abs(p.vx) > 12;
    const st = moving ? Math.sin(p.anim * 0.32) : 0;
    const air = !p.onGround && !p.dead;
    // feet
    c.fillStyle = pal.dark;
    rr(c, -6 + st * 2, -3 - (air ? 1 : 0), 5, 3, 1); c.fill();
    rr(c, 1 - st * 2, -3 - (air ? 2 : 0), 5, 3, 1); c.fill();
    // body
    c.fillStyle = pal.body; rr(c, -5, -10, 10, 8, 3); c.fill();
    c.fillStyle = pal.belly; ell(c, 0.5, -6, 3, 2.5); c.fill();
    // arms
    c.fillStyle = pal.dark;
    const arm = air ? -3 : st * 1.5;
    circ(c, -5.5, -7 + arm, 1.8); c.fill(); circ(c, 5.5, -7 - arm, 1.8); c.fill();
    // head
    c.fillStyle = pal.body; rr(c, -7, -19, 14, 11, 5); c.fill();
    c.fillStyle = pal.light; rr(c, -5, -17, 4, 2, 1); c.fill();
    // stone bonk-cap
    c.fillStyle = pal.helm; rr(c, -7, -20, 14, 4, 2); c.fill();
    c.fillStyle = pal.helmD; c.fillRect(-7, -17, 14, 1);
    c.fillStyle = '#fff'; c.fillRect(-4, -20, 3, 1);
    // eyes
    if (p.dead) {
      c.strokeStyle = '#2a1a1a'; c.lineWidth = 1;
      for (const ex of [0.5, 4.5]) { c.beginPath(); c.moveTo(ex - 1.5, -15); c.lineTo(ex + 1.5, -12); c.moveTo(ex + 1.5, -15); c.lineTo(ex - 1.5, -12); c.stroke(); }
    } else {
      const bl = (Math.floor(t * 10 + p.idx * 7) % 37) === 0;
      c.fillStyle = '#fff'; ell(c, 1, -13.5, 2, bl ? 0.4 : 2.4); c.fill(); ell(c, 5, -13.5, 1.8, bl ? 0.4 : 2.2); c.fill();
      if (!bl) { c.fillStyle = '#1a1020'; c.fillRect(1.5, -14, 1.2, 2); c.fillRect(5.3, -14, 1.2, 2); }
      c.fillStyle = pal.dark; c.fillRect(2, -10.5, 3, 1);
    }
    c.restore();
    // shield bubble
    if (p.shield && !p.dead) {
      c.save(); c.globalAlpha = 0.45 + Math.sin(t * 6) * 0.15;
      c.strokeStyle = '#8fd8ff'; c.lineWidth = 1.2; circ(c, p.x + p.w / 2, p.y + p.h / 2 - 1, 13); c.stroke();
      c.globalAlpha *= 0.4; c.fillStyle = '#8fd8ff'; c.fill(); c.restore();
    }
    if (p.megaT > 0 && !p.dead) { c.save(); c.globalAlpha = 0.5 + Math.sin(t * 12) * 0.3; c.fillStyle = '#c77dff'; c.fillRect(p.x, p.y - 4, p.w, 2); c.restore(); }
    if (p.swiftT > 0 && !p.dead && Math.abs(p.vx) > 40) { c.save(); c.globalAlpha = 0.35; c.fillStyle = '#7dffb0'; c.fillRect(p.x - Math.sign(p.vx) * 6, p.y + 6, p.w, 2); c.fillRect(p.x - Math.sign(p.vx) * 10, p.y + 11, p.w, 2); c.restore(); }
    if (p.stunT > 0 && !p.dead) A.stars(c, p.x + p.w / 2, p.y - 4, t);
  };

  // ---------------------------------------------------------- shared cached FX sprites
  // Everything below is pre-rendered once per display scale (no per-frame gradients/canvases).
  const dispScale = () => (G.Main && G.Main.scale) || 1;
  A.dispScale = dispScale;
  const mkCanvas = (w, h) => { const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.ceil(w)); cv.height = Math.max(1, Math.ceil(h)); return cv; };
  A.mkCanvas = mkCanvas;

  // soft radial glow, one 64px sprite per colour ('r,g,b'); drawn additively
  const glowCache = {};
  function glowSprite(rgb) {
    let cv = glowCache[rgb];
    if (cv) return cv;
    cv = mkCanvas(64, 64);
    const g = cv.getContext('2d');
    const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, `rgba(${rgb},1)`); rg.addColorStop(0.3, `rgba(${rgb},0.55)`);
    rg.addColorStop(0.65, `rgba(${rgb},0.16)`); rg.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    return (glowCache[rgb] = cv);
  }
  A.glowSprite = glowSprite;
  A.drawGlow = function (c, x, y, r, rgb, a, ry) {
    if (a <= 0.01 || r <= 0) return;
    const pa = c.globalAlpha, op = c.globalCompositeOperation, q = c.imageSmoothingQuality;
    // soft gradients don't need the (costly) high-quality resampler
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = pa * Math.min(1, a); c.imageSmoothingQuality = 'low';
    const h = ry == null ? r : ry;
    c.drawImage(glowSprite(rgb), x - r, y - h, r * 2, h * 2);
    c.globalAlpha = pa; c.globalCompositeOperation = op; c.imageSmoothingQuality = q;
  };

  // soft contact shadow (dark ellipse), one sprite
  let shadowCv = null;
  A.shadow = function (c, x, y, w, a) {
    if (a <= 0.02) return;
    if (!shadowCv) {
      shadowCv = mkCanvas(64, 64);
      const g = shadowCv.getContext('2d');
      const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      rg.addColorStop(0, 'rgba(6,2,12,0.95)'); rg.addColorStop(0.55, 'rgba(6,2,12,0.6)'); rg.addColorStop(1, 'rgba(6,2,12,0)');
      g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    }
    const pa = c.globalAlpha;
    c.globalAlpha = pa * Math.min(1, a);
    c.drawImage(shadowCv, x - w / 2, y - w * 0.16, w, w * 0.32);
    c.globalAlpha = pa;
  };

  // dizzy star: outlined 5-point star, cached per colour at display resolution (8 logical px box)
  const starCache = {};
  function starSprite(col) {
    const s = dispScale(), id = col + s;
    if (starCache[id]) return starCache[id];
    const L = 8, cv = mkCanvas(L * s, L * s), g = cv.getContext('2d');
    g.scale(s, s); g.translate(L / 2, L / 2);
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 1.45 : 3.3, a = -Math.PI / 2 + (i * Math.PI) / 5;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 1.3; g.strokeStyle = '#1c0b14'; g.stroke();
    g.fillStyle = col; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(-0.7, -0.8, 0.8, 0, Math.PI * 2); g.fill();
    return (starCache[id] = cv);
  }
  A.starSprite = starSprite;
  const STAR_COL = ['#ffe066', '#fff0a8', '#ffffff']; // brighter (not redder) as the wake-up nears
  // Orbiting dizzy stars. o: { n, rx, ry, size (logical px), urgency 0..1 (wake-up warning), frac (time left 0..1) }
  A.stars = function (c, x, y, t, o = {}) {
    const n = o.n || 3, rx = o.rx || 8, ry = o.ry || 2.6, size = o.size || 4.6, u = o.urgency || 0;
    const spin = t * (5 + 9 * u);
    const col = STAR_COL[u > 0.66 ? 2 : u > 0.25 ? 1 : 0];
    if (o.frac != null) {
      // countdown halo: the orbit ring itself drains as the wake-up nears
      c.save();
      c.lineWidth = 0.9; c.lineCap = 'round';
      c.strokeStyle = u > 0.25 ? `rgba(255,${Math.round(235 + 20 * u)},${Math.round(170 + 85 * u)},${0.5 + 0.4 * u})` : 'rgba(255,240,190,0.45)';
      c.beginPath(); c.ellipse(x, y, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, Math.min(1, o.frac))); c.stroke();
      c.restore();
    }
    const im = starSprite(col);
    for (let i = 0; i < n; i++) {
      const a = spin + (i * Math.PI * 2) / n, depth = Math.sin(a);
      const sz = size * (0.82 + 0.18 * depth) * (u > 0.66 ? 1 + 0.15 * Math.sin(t * 30 + i) : 1);
      const box = sz * 8 / 6.6;
      c.drawImage(im, x + Math.cos(a) * rx - box / 2, y + depth * ry - box / 2, box, box);
    }
  };

  // classic "anger vein" mark for angry / frenzied critters
  A.angerMark = function (c, x, y, t, s = 1, hue = '#ff9a2a') {
    const k = s * (1 + 0.18 * Math.abs(Math.sin(t * 9)));
    c.save(); c.translate(x, y); c.scale(k, k);
    c.lineCap = 'round';
    for (const [w, col] of [[2.6, '#2a0608'], [1.3, hue]]) {
      c.lineWidth = w; c.strokeStyle = col; c.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4, cx = Math.cos(a) * 2.2, cy = Math.sin(a) * 2.2;
        c.moveTo(cx + Math.cos(a + 1.2) * 1.4, cy + Math.sin(a + 1.2) * 1.4);
        c.quadraticCurveTo(cx * 0.35, cy * 0.35, cx + Math.cos(a - 1.2) * 1.4, cy + Math.sin(a - 1.2) * 1.4);
      }
      c.stroke();
    }
    c.restore();
  };

  // Wake-up tell for a flipped critter in its last ~1.2 s (frac: time left 0..1): a white
  // countdown ring that shrinks onto the critter while its arc drains, plus a flashing white "!"
  // badge above it. White on a dark keyline: distinct from every tier hue and from danger red.
  A.wakeTell = function (c, x, y, frac, t, size = 14) {
    const f = Math.max(0, Math.min(1, frac)), u = 1 - f;
    const r = size * 0.5 + 3 + 9 * f;
    const beat = Math.floor(t * (8 + 8 * u)) % 2 === 0;
    c.save();
    c.lineCap = 'round';
    // the full ring (faint) + the remaining-time arc (bright), both on a dark keyline
    c.globalAlpha = 0.55 + 0.35 * u;
    c.lineWidth = 3.2; c.strokeStyle = 'rgba(16,6,24,0.8)';
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 1; c.strokeStyle = 'rgba(255,255,255,0.45)';
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
    c.globalAlpha = 1;
    c.lineWidth = 1.9; c.strokeStyle = beat ? '#ffffff' : '#fff6c8';
    c.beginPath(); c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.03, f)); c.stroke();
    // ticks closing in from outside
    c.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4, r0 = r + 2.5, r1 = r + 5 - 1.5 * u;
      c.beginPath(); c.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); c.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); c.stroke();
    }
    // flashing "!" badge
    const bx = x, by = Math.max(24, y - r - 9 - Math.abs(Math.sin(t * 12)) * 1.5);
    const sc = beat ? 1.08 : 0.94;
    c.translate(bx, by); c.scale(sc, sc);
    c.beginPath();
    if (c.roundRect) c.roundRect(-4.2, -6.2, 8.4, 12.4, 3.2); else c.rect(-4.2, -6.2, 8.4, 12.4);
    c.lineWidth = 2.4; c.strokeStyle = '#140818'; c.stroke();
    c.fillStyle = beat ? '#ffffff' : '#ffe9a0'; c.fill();
    c.fillStyle = '#140818';
    c.beginPath(); c.moveTo(-1.4, -4.4); c.lineTo(1.4, -4.4); c.lineTo(0.75, 1.2); c.lineTo(-0.75, 1.2); c.closePath(); c.fill();
    c.beginPath(); c.arc(0, 3.4, 1.25, 0, Math.PI * 2); c.fill();
    c.restore();
    if (beat) A.drawGlow(c, bx, by, 9, '255,255,235', 0.35);
  };

  // ---------------------------------------------------------- boss telegraphs (in-world)
  // Landing reticle on the target ledge during 'windup' and 'leap' (needs boss.leap).
  A.bossTelegraph = function (c, b, t) {
    const L = b.leap, st = b.state;
    if (b.dead) return;
    let k, cx, plat, gy;
    if (st === 'enter') {
      // dropping into the arena: mark the ledge it will crash onto
      cx = b.x + b.w / 2;
      for (const p of G.level.plats) if (!p.hidden && cx >= p.x && cx <= p.x + p.w && p.y >= b.y + b.h - 1 && (!plat || p.y < plat.y)) plat = p;
      if (!plat) return;
      gy = plat.y;
      k = Math.max(0.25, Math.min(1, 1 - (gy - b.y - b.h) / 260));
    } else {
      if (!L || (st !== 'windup' && st !== 'leap')) return;
      const wd = b.windupDur || (G.BOSS && G.BOSS.windup) || 0.45;
      k = st === 'windup' ? 0.25 + 0.25 * Math.min(1, b.t / wd) : 0.5 + 0.5 * Math.min(1, b.t / (L.dur || 0.85));
      cx = L.x1 + b.w / 2;
      plat = L.plat;
      gy = plat ? plat.y + (plat.offsetAt ? plat.offsetAt(cx) : 0) : L.y1 + b.h;
    }
    const hw = b.w / 2 + 8; // 76 logical px wide at full size
    const beat = 0.5 + 0.5 * Math.sin(t * (9 + 22 * k));
    c.save();
    // warning column rising off the target
    A.drawGlow(c, cx, gy - 10, hw * 1.1, '255,70,40', 0.18 + 0.3 * k + 0.12 * beat, 22);
    // landing shadow: grows and darkens as the boss comes down
    A.shadow(c, cx, gy, hw * 2 * (0.55 + 0.45 * k), 0.45 + 0.5 * k);
    // glowing reticle: danger-zone fill + ring
    c.globalCompositeOperation = 'lighter';
    const ry = 4.2;
    c.fillStyle = `rgba(255,60,30,${0.1 + 0.22 * k + 0.08 * beat})`;
    c.beginPath(); c.ellipse(cx, gy, hw, ry, 0, 0, Math.PI * 2); c.fill();
    for (const [lw, a] of [[4, 0.25 + 0.3 * k], [1.4, 0.6 + 0.4 * beat]]) {
      c.lineWidth = lw; c.strokeStyle = `rgba(255,${Math.round(110 - 60 * k)},40,${Math.min(1, a)})`;
      c.beginPath(); c.ellipse(cx, gy, hw, ry, 0, 0, Math.PI * 2); c.stroke();
    }
    // inner ring tightens with k
    c.lineWidth = 0.8; c.strokeStyle = `rgba(255,200,120,${0.35 + 0.5 * beat})`;
    c.beginPath(); c.ellipse(cx, gy, hw * (0.62 - 0.22 * k), ry * (0.62 - 0.22 * k), 0, 0, Math.PI * 2); c.stroke();
    c.globalCompositeOperation = 'source-over';
    // lock-on brackets converge from outside onto the ring
    const gap = hw + 10 * (1 - k) + 1.5;
    c.lineJoin = 'round'; c.lineCap = 'round';
    for (const sd of [-1, 1]) {
      const x0 = cx + sd * gap;
      for (const [lw, col] of [[2.8, '#2a0608'], [1.3, k > 0.75 && beat > 0.5 ? '#fff0c0' : '#ff6a3a']]) {
        c.lineWidth = lw; c.strokeStyle = col; c.beginPath();
        c.moveTo(x0 - sd * 5, gy - 6); c.lineTo(x0, gy - 6); c.lineTo(x0, gy + 4); c.lineTo(x0 - sd * 5, gy + 4); c.stroke();
      }
    }
    // incoming chevrons sliding down onto the target
    for (let i = 0; i < 3; i++) {
      const ph = (t * 2.4 + i / 3) % 1;
      const yy = gy - 34 + ph * 22, a = Math.sin(ph * Math.PI) * (0.45 + 0.55 * k);
      c.globalAlpha = a;
      for (const [lw, col] of [[3, '#2a0608'], [1.5, '#ff7a3a']]) {
        c.lineWidth = lw; c.strokeStyle = col; c.beginPath();
        c.moveTo(cx - 6, yy - 3.5); c.lineTo(cx, yy + 1.5); c.lineTo(cx + 6, yy - 3.5); c.stroke();
      }
    }
    c.restore();
  };

  // Crack meter: crackNeed pips floating above the boss, ALWAYS shown (even at 0/3): empty pips are
  // hollow diamonds with a bright cream outline on a dark keyline, lit ones are solid amber and glow.
  A.bossPips = function (c, b, t) {
    if (!b || b.dead || b.state === 'dying' || b.state === 'enter') return;
    const dz = b.state === 'dazed';
    const need = Math.max(1, Math.min(6, b.crackNeed || (G.Game && G.Game.diff && G.Game.diff.crack) || 3));
    const lit = dz ? need : Math.min(need, b.crack || 0);
    let top = b.y - (dz ? 34 : 28);
    const bt = b.state === 'leap' && A.bossTop ? A.bossTop(b) : null;
    if (bt != null) top = Math.min(top, bt - 9); // clear of the stretched leap pose
    const cx = b.x + b.w / 2, y = Math.max(22, top);
    const sp = 11, x0 = cx - ((need - 1) * sp) / 2;
    const warn = dz && b.dazeT != null && b.dazeT < 1.2 && Math.floor(t * 10) % 2 === 0;
    c.save();
    c.lineJoin = 'round';
    for (let i = 0; i < need; i++) {
      const x = x0 + i * sp, on = i < lit;
      const pulse = on ? 1 + 0.12 * Math.sin(t * 10 + i) : 1;
      const hw = 3.9 * pulse, hh = 5 * pulse;
      if (on) A.drawGlow(c, x, y, 11 * pulse, dz ? '255,220,120' : '255,170,60', dz ? 0.9 : 0.75);
      c.beginPath();
      c.moveTo(x, y - hh); c.lineTo(x + hw, y); c.lineTo(x, y + hh); c.lineTo(x - hw, y); c.closePath();
      c.lineWidth = 2.8; c.strokeStyle = '#140818'; c.stroke();
      c.fillStyle = on ? (warn ? '#ffffff' : dz ? '#ffe27a' : '#ffb347') : 'rgba(34,18,44,0.82)'; c.fill();
      c.lineWidth = 1.1; c.strokeStyle = on ? '#fff6d8' : '#ffe4b0'; c.stroke();
      if (on) { c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(x - 1.2, y - 3, 1.1, 2.4); }
      else { c.fillStyle = 'rgba(255,228,176,0.35)'; c.fillRect(x - 0.5, y - 1.6, 1, 3.2); }
    }
    c.restore();
  };

  // Burrow-mouth tell: warm glow (and glinting eyes) inside the log when a critter is about to emerge.
  A.burrowTell = function (c, x, y, flip, k, t, eyes) {
    if (k <= 0.02) return;
    const mx = flip ? x - 22.5 : x + 22.5, my = y - 10;
    A.drawGlow(c, mx, my, 15, '255,190,90', 0.35 + 0.35 * k, 13);
    A.drawGlow(c, mx, my, 6, '255,230,160', 0.5 * k, 8);
    if (eyes) {
      const bl = Math.floor(t * 3) % 5 === 0 ? 0.3 : 1;
      c.save(); c.globalAlpha = Math.min(1, k * 1.5);
      c.fillStyle = '#fff6c8';
      for (const ex of [-1.6, 1.6]) { c.beginPath(); c.ellipse(mx + ex + (flip ? -0.8 : 0.8), my - 0.5, 0.9, 1.3 * bl, 0, 0, Math.PI * 2); c.fill(); }
      c.restore();
    }
  };
  A.burrowMouth = function (x, y, flip) { return { x: flip ? x - 22.5 : x + 22.5, y: y - 10, rx: 5.5, ry: 8.5 }; };

  // Spawn tell drawn over the burrow log for the whole lead-in and emerge: a thick pulsing ring
  // around the mouth plus a bold "!" badge above the log (k: 0..1 strength, hot: recycled/angrier).
  A.spawnBadge = function (c, x, y, flip, k, t, hot) {
    if (k <= 0.02) return;
    const m = A.burrowMouth(x, y, flip);
    const a = Math.min(1, k * 3.5), beat = 0.5 + 0.5 * Math.sin(t * 11);
    const col = hot ? '#ff6a3a' : '#ffd040';
    c.save();
    c.globalAlpha = a;
    // ring: dark-backed thick stroke that breathes, plus a ping expanding out of it
    const r = 11 + 2.2 * beat;
    c.lineWidth = 3.8; c.strokeStyle = 'rgba(28,8,12,0.75)';
    c.beginPath(); c.arc(m.x, m.y, r, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 2.1; c.strokeStyle = col;
    c.beginPath(); c.arc(m.x, m.y, r, 0, Math.PI * 2); c.stroke();
    const ph = (t * 1.6) % 1;
    c.globalAlpha = a * (1 - ph) * 0.8; c.lineWidth = 1.4;
    c.beginPath(); c.arc(m.x, m.y, r + 2 + ph * 12, 0, Math.PI * 2); c.stroke();
    // "!" badge above the log, popping in with a little overshoot and bobbing
    const pu = Math.min(1, k * 4) - 1, pop = 1 + 2.7 * pu * pu * pu + 1.7 * pu * pu; // ease-out-back
    const bx = m.x + (flip ? 3 : -3), by = y - 37 + Math.sin(t * 7) * 1.2;
    const s = pop * (1 + 0.08 * beat);
    c.globalAlpha = a;
    c.translate(bx, by); c.scale(s, s);
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath();
    c.arc(0, 0, 7, Math.PI * 0.62, Math.PI * 2.38);
    c.lineTo(0, 10.5); c.closePath();
    c.lineWidth = 3; c.strokeStyle = '#1c0b14'; c.stroke();
    c.fillStyle = col; c.fill();
    c.fillStyle = 'rgba(255,255,255,0.45)'; c.beginPath(); c.ellipse(-2.4, -3.2, 2.6, 1.5, -0.5, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1c0b14';
    c.beginPath(); c.moveTo(-1.5, -4.6); c.lineTo(1.5, -4.6); c.lineTo(0.8, 1.2); c.lineTo(-0.8, 1.2); c.closePath(); c.fill();
    c.beginPath(); c.arc(0, 3.6, 1.35, 0, Math.PI * 2); c.fill();
    c.restore();
  };

  // Dangler dive warning: red dashed drop-line from the perched bat to where it will strike,
  // and a small target reticle there (k: 0..1 as the dive nears; locked: aimed at a player)
  A.diveWarn = function (c, x0, y0, x1, y1, k, locked, t) {
    if (k <= 0.02) return;
    const beat = 0.5 + 0.5 * Math.sin(t * (10 + 10 * k));
    const a = Math.min(1, 0.35 + 0.65 * k);
    c.save();
    c.lineCap = 'round';
    c.setLineDash([3.2, 2.6]); c.lineDashOffset = -t * 26;
    c.globalAlpha = a * 0.7; c.lineWidth = 2.4; c.strokeStyle = '#2a0608';
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    c.globalAlpha = a; c.lineWidth = 1.2; c.strokeStyle = locked ? '#ff3a2a' : '#ff5a3a';
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    c.setLineDash([]);
    const r = 5.5 + 1.5 * (1 - k) + beat * 0.8, ry = locked ? r : r * 0.42;
    A.drawGlow(c, x1, y1, r + 6, '255,50,40', (0.25 + 0.35 * beat) * a, locked ? r + 6 : ry + 4);
    for (const [lw, col] of [[2.6, '#2a0608'], [1.3, '#ff3a2a']]) {
      c.lineWidth = lw; c.strokeStyle = col;
      c.beginPath(); c.ellipse(x1, y1, r, ry, 0, 0, Math.PI * 2); c.stroke();
      c.beginPath();
      for (const sd of [-1, 1]) { c.moveTo(x1 + sd * (r - 2), y1); c.lineTo(x1 + sd * (r + 3), y1); }
      if (locked) for (const sd of [-1, 1]) { c.moveTo(x1, y1 + sd * (r - 2)); c.lineTo(x1, y1 + sd * (r + 3)); }
      c.stroke();
    }
    c.fillStyle = '#ffd0c0'; c.beginPath(); c.arc(x1, y1, 0.9, 0, Math.PI * 2); c.fill();
    c.restore();
  };

  // Co-op marker above each hero: a team-coloured down chevron with one or two dots (P1 / P2),
  // shapes rather than digits so it never reads as part of a score floater
  // ang: rotation (0 = pointing down at a hero below it; +-PI/2 when it sits beside the hero)
  A.playerTag = function (c, x, y, idx, rgb, t, ang = 0) {
    const bob = Math.sin(t * 4 + idx * 1.7) * 0.7;
    c.save();
    c.translate(x - Math.sin(ang) * bob, y + Math.cos(ang) * bob);
    if (ang) c.rotate(ang);
    c.lineJoin = 'round'; c.lineCap = 'round';
    const chev = () => { c.beginPath(); c.moveTo(-4, -3.6); c.lineTo(0, 0); c.lineTo(4, -3.6); };
    chev(); c.lineWidth = 4; c.strokeStyle = '#1c0b14'; c.stroke();
    chev(); c.lineWidth = 2; c.strokeStyle = `rgb(${rgb})`; c.stroke();
    const dots = idx ? [-2.1, 2.1] : [0];
    for (const dx of dots) {
      c.beginPath(); c.arc(dx, -6.6, 1.75, 0, Math.PI * 2);
      c.lineWidth = 1.2; c.strokeStyle = '#1c0b14'; c.stroke();
      c.fillStyle = `rgb(${rgb})`; c.fill();
    }
    c.restore();
  };

  // ---------------------------------------------------------- boss-arena stalactites
  // A cached procedural rock spike (outlined + rim-lit like the painted actors), 18x30 logical
  // with its tip at the bottom centre. Built once per display scale.
  const SPIKE_W = 18, SPIKE_H = 30;
  let spikeCv = null, spikeS = 0;
  function spikeSprite() {
    const s = dispScale();
    if (spikeCv && spikeS === s) return spikeCv;
    spikeS = s;
    const pad = 3, cv = mkCanvas((SPIKE_W + pad * 2) * s, (SPIKE_H + pad * 2) * s), g = cv.getContext('2d');
    g.scale(s, s); g.translate(pad, pad);
    const pts = [[0, 1.5], [2.5, -0.5], [5, 1], [7.5, -1], [10, 0.6], [12.5, -0.8], [15.5, 0.8], [18, -0.2], [17, 4], [14.5, 7], [15, 11], [12.5, 15], [12, 20], [10.4, 24], [9, 30], [7.6, 25], [5.6, 21], [5.8, 16], [3.4, 11], [3.6, 6], [1, 3]];
    const path = () => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts) g.lineTo(p[0], p[1]); g.closePath(); };
    path();
    g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = '#12061a'; g.stroke();
    const gr = g.createLinearGradient(0, 0, SPIKE_W, 0);
    gr.addColorStop(0, '#8d7a98'); gr.addColorStop(0.45, '#5c4a68'); gr.addColorStop(1, '#2e2238');
    g.fillStyle = gr; g.fill();
    g.save(); path(); g.clip();
    // facets: lit left planes, shadowed right planes, strata bands
    g.fillStyle = 'rgba(255,240,255,0.22)';
    g.beginPath(); g.moveTo(1, 3); g.lineTo(6, 1); g.lineTo(8, 14); g.lineTo(9, 30); g.lineTo(5.6, 21); g.lineTo(3.4, 11); g.closePath(); g.fill();
    g.fillStyle = 'rgba(10,0,20,0.35)';
    g.beginPath(); g.moveTo(12, 0); g.lineTo(18, 0); g.lineTo(15, 11); g.lineTo(12, 20); g.lineTo(9, 30); g.lineTo(10.5, 14); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(20,6,30,0.55)'; g.lineWidth = 0.7;
    for (const [y, w] of [[5, 15], [12, 10], [19, 6]]) { g.beginPath(); g.moveTo(9 - w / 2, y); g.lineTo(9 + w / 2, y + 1.2); g.stroke(); }
    // embedded crystal shards glinting near the root
    for (const [x, y, w, h, col] of [[4, 1, 3, 6, '#ff6a8a'], [10.5, 2, 2.5, 5, '#ffb0c8'], [7, 8, 2, 4, '#ff8aa8']]) {
      g.fillStyle = col; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w / 2, y + h); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(x + 0.4, y + 0.3, 0.7, h * 0.45);
    }
    g.restore();
    // rim light down the left edge
    g.strokeStyle = 'rgba(255,236,250,0.55)'; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(1.4, 3.4); g.lineTo(3.8, 6.2); g.lineTo(3.7, 11); g.lineTo(6.1, 16); g.lineTo(5.9, 21); g.lineTo(7.8, 25); g.stroke();
    spikeCv = cv;
    return cv;
  }
  A.spikeSprite = spikeSprite;
  // falling stalactite (drop: {x, y, w, h, vy, state, t, warnDur})
  A.drop = function (c, d, t) {
    const cx = d.x + d.w / 2, tip = d.y + d.h;
    let ox = 0, sx = 1, sy = 1;
    const warn = d.state === 'warn';
    const k = warn ? Math.min(1, d.t / (d.warnDur || 0.8)) : 1;
    if (warn) ox = Math.sin(t * 56 + d.x) * (0.25 + 1.3 * k * k);
    else { const v = Math.min(1, (d.vy || 0) / 520); sy = 1 + 0.32 * v; sx = 1 - 0.12 * v; }
    // motion streaks above a falling spike
    if (!warn && d.vy > 60) {
      const v = Math.min(1, d.vy / 520);
      c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      for (const [dx, l, lw] of [[-5, 1, 1.4], [0, 1.3, 2], [5, 0.9, 1.4]]) {
        c.globalAlpha = 0.25 + 0.35 * v; c.lineWidth = lw; c.strokeStyle = '#ffd8c8';
        const y0 = tip - SPIKE_H * sy - 2;
        c.beginPath(); c.moveTo(cx + dx, y0); c.lineTo(cx + dx, y0 - (10 + 26 * v) * l); c.stroke();
      }
      c.restore();
    }
    const im = spikeSprite(), pad = 3;
    c.save();
    c.translate(cx + ox, tip);
    c.scale(sx, sy);
    // hazard glow: builds while it hangs, steady red while it falls
    A.drawGlow(c, 0, -SPIKE_H * 0.4, 16, '255,60,60', warn ? (0.2 + 0.45 * k) * (0.6 + 0.4 * Math.sin(t * 22)) : 0.55, 22);
    const q = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
    c.drawImage(im, -SPIKE_W / 2 - pad, -SPIKE_H - pad, SPIKE_W + pad * 2, SPIKE_H + pad * 2);
    c.imageSmoothingQuality = q;
    c.restore();
    if (warn) {
      // crack glint where it is tearing loose from the ceiling, with grit trickling down (kept
      // below the HUD band: the spike's root can sit behind the top plates)
      const root = tip - SPIKE_H + 2, high = root < 20, by = high ? 22 : root, gx = high ? cx + 4 : cx + 7;
      c.save();
      c.lineCap = 'round'; c.lineJoin = 'round';
      c.globalAlpha = 0.5 + 0.5 * k;
      for (const [lw, col] of [[1.6, '#1c0b14'], [0.7, '#ffd8a0']]) {
        c.lineWidth = lw; c.strokeStyle = col; c.beginPath();
        if (high) {
          // its root is up behind the HUD plates: the fracture splits across the spike's body
          c.moveTo(cx - 5.5, by - 1); c.lineTo(cx - 2, by + 1); c.lineTo(cx + 1, by - 1.5); c.lineTo(cx + 5, by + 0.5);
          c.moveTo(cx + 1, by - 1.5); c.lineTo(cx + 2, by - 4);
        } else {
          c.moveTo(cx - 9, by - 1); c.lineTo(cx - 13, by - 3); c.lineTo(cx - 17, by - 2);
          c.moveTo(cx + 9, by - 1); c.lineTo(cx + 12, by + 1); c.lineTo(cx + 16, by);
          c.moveTo(cx - 4, by - 1); c.lineTo(cx - 6, by - 5);
        }
        c.stroke();
      }
      const gl = 0.5 + 0.5 * Math.sin(t * 13 + d.x);
      A.drawGlow(c, gx, by - 1, 6 + 3 * gl, '255,230,190', 0.6 * gl + 0.3 * k);
      const st = A.starSprite('#fff4d0'), sz = 4 + 3 * gl;
      c.drawImage(st, gx - sz / 2, by - 1 - sz / 2, sz, sz);
      c.fillStyle = '#d8c8d8';
      for (let i = 0; i < 3; i++) {
        const ph = (t * 1.8 + i * 0.37 + d.x * 0.01) % 1;
        c.globalAlpha = (1 - ph) * (0.4 + 0.5 * k);
        c.fillRect(cx - 4 + i * 4 + Math.sin(i * 7) * 1.5, by + 4 + ph * 22, 0.9, 1.4);
      }
      c.restore();
    }
  };
  // ground warning where a stalactite will land: a pulsing red reticle on the ledge top it will
  // hit plus a dashed fall column (tightens and brightens as impact nears)
  A.dropTell = function (c, d, t) {
    const cx = d.x + d.w / 2, gy = d.groundY != null ? d.groundY : G.FLOOR_Y, tip = d.y + d.h;
    const warn = d.state === 'warn';
    const k = warn ? 0.35 + 0.4 * Math.min(1, d.t / (d.warnDur || 0.8)) : 0.75 + 0.25 * Math.min(1, Math.max(0, (tip - 32) / Math.max(1, gy - 32)));
    const beat = 0.5 + 0.5 * Math.sin(t * (12 + 16 * k));
    const hw = 9.5;
    c.save();
    // fall column
    if (gy - tip > 6) {
      c.lineCap = 'round'; c.setLineDash([2.6, 3]); c.lineDashOffset = -t * 30;
      c.globalAlpha = 0.3 + 0.35 * k; c.lineWidth = 1; c.strokeStyle = '#ff5a4a';
      c.beginPath(); c.moveTo(cx, tip + 3); c.lineTo(cx, gy - 4); c.stroke();
      c.setLineDash([]);
    }
    c.globalAlpha = 1;
    A.drawGlow(c, cx, gy - 5, hw * 1.3, '255,50,40', 0.2 + 0.3 * k + 0.15 * beat, 9);
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = `rgba(255,50,30,${0.12 + 0.2 * k + 0.1 * beat})`;
    c.beginPath(); c.ellipse(cx, gy, hw, 2.8, 0, 0, Math.PI * 2); c.fill();
    c.globalCompositeOperation = 'source-over';
    for (const [lw, col] of [[2.8, 'rgba(42,6,8,0.85)'], [1.4, `rgba(255,${Math.round(90 - 50 * beat)},50,1)`]]) {
      c.lineWidth = lw; c.strokeStyle = col;
      c.beginPath(); c.ellipse(cx, gy, hw, 2.8, 0, 0, Math.PI * 2); c.stroke();
      const ir = hw * (0.75 - 0.4 * k);
      c.beginPath(); c.ellipse(cx, gy, ir, ir * 0.3, 0, 0, Math.PI * 2); c.stroke();
    }
    // down chevron hovering over the spot
    const yy = gy - 9 - beat * 2.5;
    for (const [lw, col] of [[2.8, '#2a0608'], [1.4, '#ff6a4a']]) {
      c.lineWidth = lw; c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(cx - 4, yy - 3); c.lineTo(cx, yy + 1); c.lineTo(cx + 4, yy - 3); c.stroke();
    }
    c.restore();
  };


  // ---------------------------------------------------------- enemies
  A.enemy = function (c, e, t) {
    const col = TIER[e.type][Math.min(3, e.tier + (e.angry ? 1 : 0) + (e.frenzy ? 1 : 0))];
    const dazed = e.state === 'dazed';
    let shakeX = 0;
    if (dazed && e.dazeT < 1.5) shakeX = Math.sin(t * 60) * 1.2;
    c.save();
    c.translate(Math.round(e.x + e.w / 2 + shakeX), Math.round(e.y + e.h));
    if (e.state === 'kicked') { c.translate(0, -e.h / 2); c.rotate(e.rot); c.translate(0, e.h / 2); }
    if (e.state === 'emerge') c.globalAlpha = Math.min(1, e.t * 2);
    const upside = dazed && e.type !== 'bat' ? true : e.state === 'perch';
    if (upside) { c.translate(0, -e.h / 2); c.scale(1, -1); c.translate(0, e.h / 2); }
    c.scale(e.dir < 0 ? -1 : 1, 1);
    const flash = e.flash > 0 && Math.floor(t * 30) % 2 === 0;
    const blinkWarn = dazed && e.dazeT < 1.5 && Math.floor(t * 12) % 2 === 0;
    (DRAW[e.type] || DRAW.grub)(c, e, t, flash || blinkWarn ? '#ffffff' : col, dazed);
    c.restore();
    if (dazed) A.stars(c, e.x + e.w / 2, e.y - 3, t);
  };

  const eye = (c, x, y, r, dazed) => {
    c.fillStyle = '#fff'; circ(c, x, y, r); c.fill();
    if (dazed) { c.strokeStyle = '#222'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(x - r * 0.6, y - r * 0.6); c.lineTo(x + r * 0.6, y + r * 0.6); c.moveTo(x + r * 0.6, y - r * 0.6); c.lineTo(x - r * 0.6, y + r * 0.6); c.stroke(); }
    else { c.fillStyle = '#140c18'; circ(c, x + r * 0.35, y, r * 0.5); c.fill(); }
  };
  const shade = (c, col) => { c.fillStyle = col; };

  const DRAW = {
    grub(c, e, t, col, dz) {
      const wob = dz ? 0 : Math.sin(e.anim * 10);
      for (let i = 0; i < 3; i++) {
        shade(c, col); circ(c, -5 + i * 4.5, -4.5 - (i === 2 ? 1 : 0) + (i % 2 ? wob * 0.8 : 0), i === 2 ? 5 : 4); c.fill();
      }
      c.fillStyle = 'rgba(0,0,0,0.2)'; c.fillRect(-8, -2, 14, 1);
      c.fillStyle = '#2b2a1a'; for (let i = 0; i < 4; i++) c.fillRect(-7 + i * 4, -1 + (i % 2 ? wob * 0.5 : 0), 1.5, 1.5);
      eye(c, 5.5, -6.5, 1.8, dz);
      c.fillStyle = '#2b2a1a'; c.fillRect(7, -10, 1, 2); c.fillRect(5, -11, 1, 2);
    },
    quill(c, e, t, col, dz) {
      const spikeCol = e.angry ? '#ff5a4a' : '#e8e0ff';
      c.fillStyle = spikeCol;
      for (let i = -3; i <= 3; i++) {
        const a = -Math.PI / 2 + i * 0.38, bx = Math.cos(a) * 6, by = -6 + Math.sin(a) * 6;
        c.beginPath(); c.moveTo(bx - 1.5, by + 1); c.lineTo(bx + Math.cos(a) * (e.angry ? 6 : 4), by + Math.sin(a) * (e.angry ? 6 : 4)); c.lineTo(bx + 1.5, by + 1); c.fill();
      }
      c.fillStyle = col; ell(c, 0, -6, 8, 6); c.fill();
      c.fillStyle = '#f3d9c0'; ell(c, 5, -4.5, 3.5, 3); c.fill();
      eye(c, 4.5, -7, 1.6, dz);
      c.fillStyle = '#2a1a1a'; c.fillRect(8, -5, 1.5, 1.5);
      const leg = dz ? 0 : Math.sin(e.anim * 12) * 1.5;
      c.fillStyle = '#3a2a3a'; c.fillRect(-5 + leg, -1, 3, 1.5); c.fillRect(2 - leg, -1, 3, 1.5);
    },
    sting(c, e, t, col, dz) {
      const fl = dz ? 0 : Math.sin(t * 50);
      c.fillStyle = 'rgba(220,240,255,0.7)';
      ell(c, -1, -11 - fl, 4, 2.2 + fl); c.fill(); ell(c, 2, -11 + fl, 3.4, 2 - fl * 0.5); c.fill();
      c.fillStyle = col; ell(c, 0, -5.5, 6.5, 5); c.fill();
      c.fillStyle = '#2a1a14'; c.fillRect(-3, -10, 1.6, 9); c.fillRect(0.5, -10.5, 1.6, 10);
      c.beginPath(); c.moveTo(-6, -5); c.lineTo(-9.5, -4); c.lineTo(-6, -3); c.fill();
      eye(c, 4, -6.5, 1.8, dz);
    },
    mole(c, e, t, col, dz) {
      if (e.state === 'under') {
        c.fillStyle = '#5a3f2a'; ell(c, 0, -1.5, 8, 3); c.fill();
        c.fillStyle = '#7a5a3a'; for (let i = 0; i < 4; i++) c.fillRect(-6 + i * 4, -3 - ((i + Math.floor(t * 12)) % 2), 2, 2);
        return;
      }
      c.fillStyle = col; ell(c, 0, -6, 8, 6); c.fill();
      c.fillStyle = '#e0c8b8'; ell(c, 2, -4, 4, 3); c.fill();
      c.fillStyle = '#ff8fb0'; circ(c, 8, -6, 2); c.fill();
      c.fillStyle = '#f2ead8'; const cl = dz ? 0 : Math.sin(e.anim * 12);
      c.fillRect(4 + cl, -1.5, 3, 1.5); c.fillRect(-5 - cl, -1.5, 3, 1.5);
      c.fillStyle = '#1a1020'; c.fillRect(4, -9, 1.5, dz ? 0.6 : 1.5);
      if (dz) eye(c, 4.5, -8.5, 1.3, true);
    },
    rime(c, e, t, col, dz) {
      c.fillStyle = col;
      c.beginPath(); c.moveTo(-7, -2); c.lineTo(-5, -8); c.lineTo(0, -10); c.lineTo(5, -8); c.lineTo(7, -2); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.moveTo(-4, -7); c.lineTo(0, -9); c.lineTo(-1, -5); c.fill();
      c.fillStyle = '#e8fbff'; for (let i = 0; i < 3; i++) c.fillRect(-5 + i * 4, -1 + (dz ? 0 : Math.sin(e.anim * 16 + i) * 0.7), 1.5, 1.5);
      eye(c, 3.5, -5.5, 1.5, dz);
      c.fillStyle = 'rgba(200,240,255,0.6)'; if (!dz && Math.floor(t * 8) % 2) c.fillRect(-8, -3 - (t * 20) % 4, 1, 1);
    },
    bat(c, e, t, col, dz) {
      const flying = e.state !== 'perch' && !dz;
      const flap = flying ? Math.sin(t * 28) : 0;
      c.fillStyle = col;
      if (flying || dz) {
        c.beginPath(); c.moveTo(-2, -7); c.lineTo(-9, -10 - flap * 4); c.lineTo(-7, -5); c.lineTo(-10, -3 + flap * 2); c.lineTo(-2, -4); c.fill();
        c.beginPath(); c.moveTo(2, -7); c.lineTo(9, -10 - flap * 4); c.lineTo(7, -5); c.lineTo(10, -3 + flap * 2); c.lineTo(2, -4); c.fill();
      } else {
        rr(c, -5, -10, 10, 8, 3); c.fill();
      }
      c.fillStyle = col; circ(c, 0, -6, 4); c.fill();
      c.fillStyle = col; c.beginPath(); c.moveTo(-3, -9); c.lineTo(-2, -12); c.lineTo(-1, -9); c.moveTo(1, -9); c.lineTo(2, -12); c.lineTo(3, -9); c.fill();
      c.fillStyle = dz ? '#fff' : '#ffef5a'; c.fillRect(-2, -7, 1.5, 1.5); c.fillRect(1, -7, 1.5, 1.5);
      c.fillStyle = '#fff'; c.fillRect(-1, -4, 0.8, 1); c.fillRect(0.6, -4, 0.8, 1);
    },
    blob(c, e, t, col, dz) {
      const s = dz ? 1 : 1 + Math.sin(e.anim * 6) * 0.08;
      c.save(); c.globalAlpha *= 0.9;
      c.fillStyle = col; c.beginPath();
      c.moveTo(-9, 0); c.quadraticCurveTo(-10 * s, -13 / s, 0, -13 / s); c.quadraticCurveTo(10 * s, -13 / s, 9, 0); c.closePath(); c.fill();
      c.restore();
      c.fillStyle = 'rgba(255,255,255,0.45)'; ell(c, -3, -9, 2.5, 1.5); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.2)'; circ(c, -2, -4, 1.4); c.fill(); circ(c, 3, -3, 1); c.fill();
      eye(c, 2, -7, 1.8, dz); eye(c, 6, -6.5, 1.5, dz);
    },
    mini(c, e, t, col, dz) {
      const s = 1 + Math.sin(e.anim * 10) * 0.1;
      c.fillStyle = col; c.beginPath(); c.moveTo(-5, 0); c.quadraticCurveTo(-5 * s, -8 / s, 0, -8 / s); c.quadraticCurveTo(5 * s, -8 / s, 5, 0); c.closePath(); c.fill();
      eye(c, 2, -4, 1.3, dz);
    },
  };
  A.enemyPreview = function (c, type, x, y, t) {
    const e = { type, x: x - G.ENEMIES[type].w / 2, y: y - G.ENEMIES[type].h, w: G.ENEMIES[type].w, h: G.ENEMIES[type].h, tier: 0, dir: 1, anim: t, state: type === 'bat' ? 'swoop' : 'walk', t: 1, flash: 0, rot: 0 };
    A.enemy(c, e, t);
  };

  // ---------------------------------------------------------- boss
  A.boss = function (c, b, t) {
    if (b.dead) return;
    c.save();
    const wob = b.wobble > 0 ? Math.sin(t * 60) * 2 : 0;
    const dying = b.state === 'dying';
    c.translate(Math.round(b.x + b.w / 2 + wob + (dying ? (Math.random() - 0.5) * 4 : 0)), Math.round(b.y + b.h));
    const dazed = b.state === 'dazed';
    if (dazed) { c.translate(0, -b.h / 2); c.scale(1, -1); c.translate(0, b.h / 2); }
    c.scale(b.dir < 0 ? -1 : 1, 1);
    const fl = (b.flash > 0 || b.invuln > 0) && Math.floor(t * 24) % 2 === 0;
    const body = fl ? '#fff' : dying ? '#6a3a5a' : ['#3f6e45', '#5a6e3a', '#7a4a3a', '#8a2f3f'][Math.min(3, b.phase - 1 + (b.charging ? 1 : 0))];
    const breathe = Math.sin(t * 3) * 1.2;
    // legs
    c.fillStyle = '#2b4a30';
    const st = b.state === 'walk' && b.onGround ? Math.sin(b.anim * 8) * 2 : 0;
    rr(c, -24 + st, -9, 12, 9, 4); c.fill(); rr(c, 10 - st, -9, 12, 9, 4); c.fill();
    // body
    c.fillStyle = body; ell(c, 0, -20 - breathe * 0.5, 30, 19 + breathe * 0.5); c.fill();
    c.fillStyle = dazed ? '#f2e6c8' : '#e9d9a8'; ell(c, 4, -12, 20, 9); c.fill();
    // spots
    c.fillStyle = 'rgba(0,0,0,0.18)'; circ(c, -14, -28, 4); c.fill(); circ(c, -4, -33, 3); c.fill(); circ(c, -20, -18, 3); c.fill();
    // crystal crown
    for (let i = 0; i < 5; i++) {
      c.fillStyle = i % 2 ? '#b26cf0' : '#3fd6c6';
      const x = -12 + i * 6, h = 8 + (i === 2 ? 5 : 0);
      c.beginPath(); c.moveTo(x - 3, -36); c.lineTo(x, -36 - h); c.lineTo(x + 3, -36); c.fill();
    }
    // mouth
    const open = b.mouth > 0 ? 6 + Math.sin(t * 30) : b.state === 'leap' ? 4 : 1.5;
    c.fillStyle = '#2a0f18'; rr(c, 4, -22, 24, open * 2, 3); c.fill();
    c.fillStyle = '#fff';
    for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(6 + i * 4.5, -22); c.lineTo(8 + i * 4.5, -22 + 3); c.lineTo(10 + i * 4.5, -22); c.fill(); }
    // eyes
    const eyeCol = b.charging ? '#ff4a4a' : '#ffd166';
    for (const [ex, ey] of [[12, -31], [22, -29]]) {
      c.fillStyle = '#fff'; circ(c, ex, ey, 4); c.fill();
      if (dazed || dying) { c.strokeStyle = '#222'; c.lineWidth = 1; c.beginPath(); c.moveTo(ex - 2, ey - 2); c.lineTo(ex + 2, ey + 2); c.moveTo(ex + 2, ey - 2); c.lineTo(ex - 2, ey + 2); c.stroke(); }
      else { c.fillStyle = eyeCol; circ(c, ex + 1, ey, 2.4); c.fill(); c.fillStyle = '#111'; c.fillRect(ex + 0.5, ey - 1.5, 1.2, 3); }
    }
    // cracks
    if (b.crack > 0) {
      c.strokeStyle = '#1a0a10'; c.lineWidth = 1;
      for (let i = 0; i < b.crack && i < 4; i++) {
        c.beginPath(); const sx = -18 + i * 12; c.moveTo(sx, -36); c.lineTo(sx + 3, -30); c.lineTo(sx - 2, -25); c.lineTo(sx + 2, -19); c.stroke();
      }
    }
    c.restore();
    if (dazed) A.stars(c, b.x + b.w / 2, b.y - 4, t);
  };

  // ---------------------------------------------------------- pickups / hazards
  const GEMCOL = { shield: '#6fc3ff', swift: '#e8f0ff', mega: '#c77dff', quake: '#ffb347' };
  A.gemColor = GEMCOL;
  A.pickup = function (c, k, t) {
    if (k.life < 2 && Math.floor(t * 12) % 2 === 0) return;
    const x = k.x + 4, y = k.y + 4;
    if (k.kind === 'coin') {
      const sx = Math.abs(Math.cos(k.t * 4));
      c.fillStyle = '#b8801a'; ell(c, x, y, 4 * sx + 0.5, 4.5); c.fill();
      c.fillStyle = '#ffd34a'; ell(c, x, y, 3 * sx + 0.3, 3.5); c.fill();
      c.fillStyle = '#fff6c0'; c.fillRect(x - sx, y - 2, 1, 2);
      return;
    }
    const col = GEMCOL[k.kind];
    c.save(); c.globalAlpha = 0.35; c.fillStyle = col; circ(c, x, y, 7 + Math.sin(t * 6)); c.fill(); c.restore();
    c.fillStyle = col; c.beginPath(); c.moveTo(x, y - 5); c.lineTo(x + 4.5, y); c.lineTo(x, y + 5); c.lineTo(x - 4.5, y); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.75)'; c.beginPath(); c.moveTo(x, y - 5); c.lineTo(x - 2, y - 1); c.lineTo(x, y); c.fill();
  };

  A.wisp = function (c, w, t) {
    const x = w.x + 5, y = w.y + 5;
    const r = 5 + Math.sin(t * 20) * 0.8;
    c.save(); c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(x, y, 0, x, y, r * 2.4);
    g.addColorStop(0, 'rgba(255,220,120,0.9)'); g.addColorStop(0.4, 'rgba(255,120,40,0.6)'); g.addColorStop(1, 'rgba(255,60,20,0)');
    c.fillStyle = g; c.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
    c.restore();
    c.fillStyle = '#ffec9a'; circ(c, x, y, r * 0.6); c.fill();
    c.fillStyle = '#3a1a0a'; c.fillRect(x - 2, y - 1, 1, 2); c.fillRect(x + 1, y - 1, 1, 2);
  };
})();
