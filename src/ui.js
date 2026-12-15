// Crisp UI layer (drawn after the world, without camera shake, logical 480x270 coords):
// HUD, banners, toasts, floating score text, threat cards, shop, pause, title, help, end screens.
// Menu/shop *logic* lives in game.js; this file only reads game state and draws it.
//
// Art direction follows the painted logo: chunky Lilita One headings with a dark plum outline and
// an orange-gold gradient, Nunito for small text, and one procedural "carved stone" panel style
// (stone rim, slate face, mossy top edge, teal/purple crystal corners) used by every frame.
// Panels, text labels and icons are rendered once at display resolution and cached, so a frame of
// UI is mostly drawImage calls.
(function () {
  const G = window.G;
  const W = G.W, H = G.H;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const scl = () => (G.Main && G.Main.scale) || 1;
  const mk = (w, h) => { const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.ceil(w)); cv.height = Math.max(1, Math.ceil(h)); return cv; };
  const outBack = (k, o = 1.70158) => { k = clamp(k, 0, 1) - 1; return 1 + (o + 1) * k * k * k + o * k * k; };
  const outCubic = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
  const inCubic = (k) => Math.pow(clamp(k, 0, 1), 3);
  // the UI never touches Math.random: it is seeded in QA and shared with the simulation
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h);
  }
  function mix(hex, to, k) {
    const a = parseInt(hex.slice(1), 16), b = parseInt(to.slice(1), 16);
    const ch = (v, s) => (v >> s) & 255;
    const m = (s) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * k);
    return '#' + ((1 << 24) | (m(16) << 16) | (m(8) << 8) | m(0)).toString(16).slice(1);
  }
  const hex6 = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : /^#[0-9a-f]{3}$/i.test(c) ? '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3] : '#ffffff');

  // ------------------------------------------------------------------ fonts
  // Bundled OFL fonts (assets/fonts). From file:// or offline the canvas falls back to system fonts.
  const HEAD = '"Lilita One", "Trebuchet MS", "Arial Black", sans-serif';
  const BODY = '"Nunito", "Trebuchet MS", "Segoe UI", sans-serif';
  const fontOK = { h: false, b: false };
  const fontOf = (f, size, w) => (f === 'h' ? `${fontOK.h ? 400 : 900} ${size}px ${HEAD}` : `${w || 800} ${size}px ${BODY}`);
  (function loadFonts() {
    if (typeof FontFace === 'undefined' || !document.fonts) return;
    const defs = [['Lilita One', 'lilita-one.woff2', '400', 'h'], ['Nunito', 'nunito-800.woff2', '800', 'b'], ['Nunito', 'nunito-900.woff2', '900', 'b']];
    for (const [fam, file, weight, k] of defs) {
      try {
        const f = new FontFace(fam, `url("assets/fonts/${file}") format("woff2")`, { weight, style: 'normal' });
        document.fonts.add(f);
        f.load().then(() => { fontOK[k] = true; flushText(); }, () => {});
      } catch (e) { /* FontFace unavailable: system fallback */ }
    }
  })();

  // ------------------------------------------------------------------ cached text labels
  const mctx = mk(1, 1).getContext('2d');
  const capK = {};
  function capH(f, size, w) {
    const k = f + (w || '');
    if (capK[k] == null) {
      mctx.font = fontOf(f, 100, w);
      const m = mctx.measureText('H');
      capK[k] = clamp((m.actualBoundingBoxAscent || 70) / 100, 0.6, 0.8);
    }
    return capK[k] * size;
  }
  const tcache = new Map();
  function flushText() {
    tcache.clear(); wrapCache.clear();
    for (const k in capK) delete capK[k];
    // composites with baked-in text
    for (const k of [...scache.keys()]) if (k.startsWith('kosplash')) scache.delete(k);
  }
  const styleKey = (st) => st.k || (st.k = [st.f, st.w, st.fill, st.ol, st.olw, st.sh, st.shc, st.shine, st.glow].join('/'));
  // A text label rendered once (glow, extruded shadow, outline, gradient fill, glossy top) at display scale.
  function label(str, size, st) {
    const s = scl();
    const key = str + '\u0001' + size + '\u0001' + styleKey(st) + '\u0001' + s;
    let e = tcache.get(key);
    if (e) { tcache.delete(key); tcache.set(key, e); return e; }
    const font = fontOf(st.f, size, st.w);
    mctx.font = font;
    const tw = mctx.measureText(str).width;
    const olw = st.olw != null ? st.olw : st.f === 'h' ? 0.55 + size * 0.085 : 0.55 + size * 0.06;
    const sh = st.sh != null ? st.sh : st.f === 'h' ? 0.35 + size * 0.06 : 0.6;
    const glow = st.glow ? 2 + size * 0.35 : 0;
    const pad = Math.ceil(olw + glow + 1);
    const ch = capH(st.f, size, st.w);
    const asc = size * 1.02, desc = size * 0.3;
    const w = tw + pad * 2, h = asc + desc + sh + pad * 2;
    const cv = mk(w * s, h * s), g = cv.getContext('2d');
    g.scale(s, s);
    g.font = font; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.lineJoin = 'round'; g.miterLimit = 2;
    const x = pad, y = pad + asc;
    const ol = st.ol || '#1b0b24';
    if (glow) {
      g.save(); g.shadowColor = st.glow; g.shadowBlur = glow * s; g.fillStyle = st.glow;
      g.globalAlpha = 0.9; g.fillText(str, x, y); g.fillText(str, x, y); g.restore();
    }
    if (sh > 0) { g.fillStyle = g.strokeStyle = st.shc || ol; g.lineWidth = olw * 2; g.strokeText(str, x, y + sh); g.fillText(str, x, y + sh); }
    if (olw > 0) { g.strokeStyle = ol; g.lineWidth = olw * 2; g.strokeText(str, x, y); }
    let fill = st.fill || '#fff';
    if (Array.isArray(fill)) {
      const gr = g.createLinearGradient(0, y - ch, 0, y);
      fill.forEach((col, i) => gr.addColorStop(i / (fill.length - 1), col));
      fill = gr;
    }
    g.fillStyle = fill; g.fillText(str, x, y);
    if (st.shine) {
      g.save(); g.beginPath(); g.rect(0, 0, w, y - ch * 0.6); g.clip();
      g.globalAlpha = 0.38; g.fillStyle = '#fff'; g.fillText(str, x, y); g.restore();
    }
    e = { cv, w: cv.width / s, h: cv.height / s, ax: pad, cy: y - ch / 2, tw };
    tcache.set(key, e);
    if (tcache.size > 700) tcache.delete(tcache.keys().next().value);
    return e;
  }
  const tw = (str, size, st) => label(String(str), size, st).tw;
  // Draw a label. y is the vertical centre of the capitals; k scales about the anchor.
  function T(c, str, x, y, size, st, align, alpha, k) {
    const e = label(String(str), size, st);
    k = k || 1;
    if (alpha != null) { if (alpha <= 0.004) return e.tw * k; }
    const lx = align === 'left' ? x : align === 'right' ? x - e.tw * k : x - (e.tw * k) / 2;
    const s = scl();
    const dx = Math.round((lx - e.ax * k) * s) / s, dy = Math.round((y - e.cy * k) * s) / s;
    const a0 = c.globalAlpha;
    if (alpha != null) c.globalAlpha = a0 * clamp(alpha, 0, 1);
    if (k !== 1) { c.imageSmoothingQuality = 'low'; c.drawImage(e.cv, dx, dy, e.w * k, e.h * k); c.imageSmoothingQuality = 'high'; }
    else c.drawImage(e.cv, dx, dy, e.w, e.h);
    c.globalAlpha = a0;
    return e.tw * k;
  }
  const wrapCache = new Map();
  function wrap(str, size, st, maxW) {
    const key = str + '|' + size + '|' + maxW + '|' + styleKey(st);
    let out = wrapCache.get(key);
    if (out) return out;
    out = [];
    let cur = '';
    for (const word of str.split(' ')) {
      const t = cur ? cur + ' ' + word : word;
      if (cur && tw(t, size, st) > maxW) { out.push(cur); cur = word; } else cur = t;
    }
    if (cur) out.push(cur);
    wrapCache.set(key, out);
    if (wrapCache.size > 60) wrapCache.delete(wrapCache.keys().next().value);
    return out;
  }

  // Text styles (heading = Lilita One "h", body = Nunito "b")
  const INK = '#1b0b24';
  const ST = {
    logo: { f: 'h', fill: ['#fff1b0', '#ffc24a', '#f0801e'], ol: '#2c0f30', shine: true },
    gold: { f: 'h', fill: ['#fff7cc', '#ffd34a', '#f2a42a'], ol: '#2c0f30', shine: true },
    white: { f: 'h', fill: ['#ffffff', '#ece6ff'], ol: INK },
    lilac: { f: 'h', fill: ['#f6f0ff', '#cbbcf0'], ol: INK },
    dimH: { f: 'h', fill: '#8f82ad', ol: INK, sh: 0.4 },
    green: { f: 'h', fill: ['#f0ffd8', '#8dffb8', '#2fcf84'], ol: '#0d2a20', shine: true },
    red: { f: 'h', fill: ['#ffe0c0', '#ff7a4a', '#d42a3c'], ol: '#2b0a16', shine: true },
    pink: { f: 'h', fill: ['#ffe6f0', '#ff8fb0'], ol: '#2b0a1e' },
    teal: { f: 'h', fill: ['#e6fffa', '#7ff0dc', '#2ab9a8'], ol: '#08262a', shine: true },
    ribbon: { f: 'h', fill: ['#ffffff', '#ffeac0'], ol: '#3a0a1c', sh: 0.6 },
    body: { f: 'b', w: 800, fill: '#efe7ff', ol: '#120818' },
    bodyB: { f: 'b', w: 900, fill: '#f6f0ff', ol: '#120818' },
    bodyDim: { f: 'b', w: 800, fill: '#b9abd8', ol: '#120818' },
    bodyGold: { f: 'b', w: 900, fill: '#ffd98a', ol: '#1e0c12' },
    bodyPink: { f: 'b', w: 900, fill: '#ff9fbe', ol: '#1e0812' },
    bodyGreen: { f: 'b', w: 900, fill: '#8dffb8', ol: '#0b1e16' },
    key: { f: 'b', w: 900, fill: '#2a1838', olw: 0, sh: 0 },
    digitsDim: { f: 'h', fill: '#6f6290', ol: INK, sh: 0.5 },
    combo: [
      null,
      { f: 'h', fill: ['#fff7cc', '#ffd34a'], ol: '#2c0f30', shine: true },
      { f: 'h', fill: ['#fff0b0', '#ffa62a', '#ff6a1a'], ol: '#2b0a12', shine: true },
      { f: 'h', fill: ['#ffffff', '#ffb02a', '#ff2a4a'], ol: '#2b0610', shine: true, glow: 'rgba(255,90,40,0.85)' },
    ],
    ko: { f: 'h', fill: ['#fffbe6', '#ffd84a', '#ff7a1a'], ol: '#2a0812', shine: true, olw: 3.4, sh: 3.2, glow: 'rgba(255,150,40,0.7)' },
    koS: { f: 'h', fill: ['#fffbe6', '#ffd84a', '#ff7a1a'], ol: '#2a0812', shine: true, olw: 2.9, sh: 2.6, glow: 'rgba(255,150,40,0.55)' },
    phase: { f: 'h', fill: ['#fff2e0', '#ff7a4a', '#d0182e'], ol: '#2a0610', shine: true, olw: 2.6, sh: 2.4, glow: 'rgba(255,40,40,0.7)' },
  };
  const P_TAG = [
    { f: 'h', fill: ['#ffe8b0', '#ffb347'], ol: INK },
    { f: 'h', fill: ['#d8fff6', '#5fe3cf'], ol: INK },
  ];
  const P_DIG = [
    { f: 'h', fill: ['#fffbe8', '#ffd27a'], ol: INK },
    { f: 'h', fill: ['#f0fffb', '#9af0e0'], ol: INK },
  ];

  // ------------------------------------------------------------------ cached sprites
  const scache = new Map();
  function cached(key, w, h, draw) {
    const s = scl(), k = key + '@' + s;
    let e = scache.get(k);
    if (e) { scache.delete(k); scache.set(k, e); } else {
      const cv = mk(w * s, h * s), g = cv.getContext('2d');
      g.scale(s, s); g.imageSmoothingQuality = 'high'; g.lineJoin = 'round';
      draw(g, w, h, s);
      e = { cv, w: cv.width / s, h: cv.height / s };
      scache.set(k, e);
      if (scache.size > 520) scache.delete(scache.keys().next().value);
    }
    return e;
  }
  function blit(c, e, x, y, k = 1) {
    const s = scl();
    c.drawImage(e.cv, Math.round(x * s) / s, Math.round(y * s) / s, e.w * k, e.h * k);
  }

  // ------------------------------------------------------------------ the stone panel
  const PAL = {
    line: '#170a20',
    rim: ['#a397b8', '#73678f', '#4a3f63'],
    face: ['#33284a', '#1c1529'],
    moss: ['#2f5e22', '#4f8a30', '#7cbc44', '#bfe878'],
    teal: ['#d6fff8', '#62e6d4', '#21a89c', '#0f5d5a'],
    purple: ['#f4dcff', '#c88cf2', '#8a4bc8', '#4a2275'],
    red: ['#ffe0d6', '#ff7a62', '#cc2a3c', '#5c0e1e'],
    gold: ['#fff4c0', '#ffd34a', '#d8901e'],
  };
  function shard(g, x, y, ang, len, wid, P) {
    g.save(); g.translate(x, y); g.rotate(ang);
    const hw = wid / 2, sh = len * 0.74;
    g.beginPath(); g.moveTo(-hw, 0.6); g.lineTo(-hw, -sh); g.lineTo(0, -len); g.lineTo(hw, -sh); g.lineTo(hw, 0.6); g.closePath();
    g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke();
    g.fillStyle = P[2]; g.fill();
    g.beginPath(); g.moveTo(-hw, 0.6); g.lineTo(-hw, -sh); g.lineTo(0, -len); g.lineTo(0, 0.6); g.closePath();
    g.fillStyle = P[1]; g.fill();
    g.beginPath(); g.moveTo(-hw * 0.62, -len * 0.12); g.lineTo(-hw * 0.62, -sh * 0.95); g.lineTo(-hw * 0.12, -len * 0.9); g.lineTo(-hw * 0.18, -len * 0.2); g.closePath();
    g.globalAlpha = 0.75; g.fillStyle = P[0]; g.fill(); g.globalAlpha = 1;
    g.fillStyle = P[3]; g.globalAlpha = 0.5; g.fillRect(hw * 0.25, -sh * 0.8, hw * 0.45, sh * 0.75); g.globalAlpha = 1;
    g.restore();
  }
  // a crystal cluster for the top-left corner; mirrored with the transform for the others
  function cluster(g, x, y, mx, my, k, P) {
    g.save(); g.translate(x, y); g.scale(mx * k, my * k);
    shard(g, 3.2, 6, -0.85, 13, 4.6, P);
    shard(g, 7.4, 4, -0.28, 9.5, 3.9, P);
    shard(g, 2.2, 10.5, -1.42, 7.5, 3.3, P);
    shard(g, 11, 3.4, 0.18, 5.4, 2.8, P);
    g.restore();
  }
  // a fan of crystals growing from a base point (title flourishes); dir -1 leans left, +1 right
  function sprig(g, x, y, dir, P) {
    shard(g, x + dir * 1, y, dir * 1.05, 9, 3.4, P);
    shard(g, x - dir * 2.5, y, dir * 0.05, 11, 3.8, P);
    shard(g, x, y + 0.5, dir * 0.5, 17, 5.2, P);
    shard(g, x + dir * 3.5, y, dir * 1.45, 6.5, 2.8, P);
  }
  function crystals(g, x, y, w, h, spec, k) {
    if (spec.includes('tl')) cluster(g, x, y, 1, 1, k, PAL.teal);
    if (spec.includes('tr')) cluster(g, x + w, y, -1, 1, k, PAL.purple);
    if (spec.includes('bl')) cluster(g, x, y + h, 1, -1, k * 0.7, PAL.purple);
    if (spec.includes('br')) cluster(g, x + w, y + h, -1, -1, k * 0.7, PAL.teal);
  }
  function moss(g, x, y, w, R, k, P = PAL.moss) {
    const x0 = x + 4 * k, x1 = x + w - 4 * k;
    // hanging drips first (behind the clumps)
    for (let px = x0 + R() * 8; px < x1; px += 7 + R() * 20) {
      const len = (2 + R() * 4.5) * k;
      g.fillStyle = P[R() < 0.5 ? 1 : 0];
      g.beginPath(); g.ellipse(px, y + 1 + len / 2, 0.55 * k + 0.25, len / 2 + 0.4, 0, 0, TAU); g.fill();
      g.beginPath(); g.arc(px, y + 1.2 + len, 0.75 * k + 0.2, 0, TAU); g.fill();
    }
    // contact shadow on the stone under the moss
    g.fillStyle = 'rgba(8,14,4,0.35)';
    for (let px = x0; px < x1; px += 3 * k) { g.beginPath(); g.ellipse(px, y + 1.6 * k, 2.2 * k, 1.1 * k, 0, 0, TAU); g.fill(); }
    // a dark rim of moss, then lit clumps and bright specks
    for (let pass = 0; pass < 3; pass++) {
      g.fillStyle = P[pass];
      const lift = pass * 0.55 * k;
      for (let px = x0; px < x1; px += (1.7 + R() * 2.4) * k) {
        if (pass === 2 && R() < 0.35) continue;
        const rx = (1.5 + R() * 1.8) * k * (1 - pass * 0.22), ry = (1.0 + R() * 0.9) * k * (1 - pass * 0.18);
        g.beginPath(); g.ellipse(px, y + 0.5 * k - lift + (R() - 0.5) * 0.5, rx, ry, 0, 0, TAU); g.fill();
      }
    }
    // grass blades poking up
    for (let px = x0 + R() * 4; px < x1; px += (2.5 + R() * 5) * k) {
      const bh = (1.2 + R() * 2.2) * k, lean = (R() - 0.5) * 1.6 * k;
      g.fillStyle = R() < 0.5 ? P[2] : P[1];
      g.beginPath(); g.moveTo(px - 0.55 * k, y - 0.2 * k); g.lineTo(px + lean, y - 0.6 * k - bh); g.lineTo(px + 0.55 * k, y - 0.2 * k); g.closePath(); g.fill();
    }
    g.fillStyle = P[3];
    for (let px = x0 + R() * 5; px < x1; px += 3 + R() * 8) g.fillRect(px, y - 1.1 * k + R() * 0.8, 0.8, 0.6);
  }
  function drawPanel(g, x, y, w, h, o, s) {
    const R = rng(w * 7919 + h * 104729 + (o.seed || 0));
    const r = o.r != null ? o.r : Math.min(7, h / 3.5);
    const b = o.rim != null ? o.rim : h < 30 ? 2.4 : 5.2;
    // soft drop shadow
    g.save();
    g.shadowColor = 'rgba(4,1,10,0.78)'; g.shadowBlur = (h < 30 ? 3 : 7) * s; g.shadowOffsetY = (h < 30 ? 1.2 : 3) * s;
    g.fillStyle = PAL.line; rr(g, x, y, w, h, r); g.fill();
    g.restore();
    // carved stone rim
    let gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, PAL.rim[0]); gr.addColorStop(Math.min(0.45, 9 / h), PAL.rim[1]); gr.addColorStop(1, PAL.rim[2]);
    g.fillStyle = gr; rr(g, x + 0.5, y + 0.5, w - 1, h - 1, r); g.fill();
    g.save(); rr(g, x + 0.5, y + 0.5, w - 1, h - 1, r); g.clip();
    if (b >= 4) {
      // big frames: a ring of carved stone blocks, each with its own tone and bevel
      const blk = (bx, by, bw, bh) => {
        const k = R();
        g.fillStyle = k < 0.33 ? 'rgba(255,240,255,0.10)' : k < 0.66 ? 'rgba(20,8,30,0.12)' : 'rgba(120,100,150,0.10)';
        g.fillRect(bx, by, bw, bh);
        g.fillStyle = 'rgba(255,255,255,0.26)'; g.fillRect(bx + 0.4, by + 0.3, bw - 0.8, 0.6); g.fillRect(bx + 0.3, by + 0.4, 0.5, bh - 0.8);
        g.fillStyle = 'rgba(16,6,26,0.45)'; g.fillRect(bx + 0.4, by + bh - 0.8, bw - 0.8, 0.8); g.fillRect(bx + bw - 0.7, by + 0.4, 0.7, bh - 0.8);
        if (R() < 0.35) { g.strokeStyle = 'rgba(20,8,30,0.5)'; g.lineWidth = 0.4; g.beginPath(); const cx = bx + bw * (0.3 + R() * 0.4); g.moveTo(cx, by + 0.6); g.lineTo(cx + (R() - 0.5) * 2, by + bh * 0.5); g.lineTo(cx + (R() - 0.5) * 2.5, by + bh - 0.6); g.stroke(); }
      };
      for (let bx = x; bx < x + w; ) { const bw = Math.min(x + w - bx, 11 + R() * 13); blk(bx, y, bw, b); bx += bw; }
      for (let bx = x - R() * 8; bx < x + w; ) { const bw = 11 + R() * 13; blk(bx, y + h - b, bw, b); bx += bw; }
      for (let by = y + b; by < y + h - b; ) { const bh = Math.min(y + h - b - by, 9 + R() * 9); blk(x, by, b, bh); by += bh; }
      for (let by = y + b + R() * 6; by < y + h - b; ) { const bh = 9 + R() * 9; blk(x + w - b, by, b, bh); by += bh; }
    } else {
      g.strokeStyle = 'rgba(28,12,38,0.6)'; g.lineWidth = 0.55;
      for (let sx = x + 8 + R() * 10; sx < x + w - 6; sx += 13 + R() * 16) {
        g.beginPath(); g.moveTo(sx, y); g.lineTo(sx + (R() - 0.5) * 0.8, y + b); g.stroke();
        const bx = sx + 4 + R() * 7;
        g.beginPath(); g.moveTo(bx, y + h - b); g.lineTo(bx, y + h); g.stroke();
      }
    }
    for (let i = 0, n = (w + h) * 0.9; i < n; i++) {
      g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(24,10,34,0.2)';
      g.fillRect(x + R() * w, y + R() * h, 0.4 + R() * 1.1, 0.3 + R() * 0.6);
    }
    g.restore();
    g.lineWidth = 1.1; g.strokeStyle = PAL.line; rr(g, x + 0.55, y + 0.55, w - 1.1, h - 1.1, r); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.32)'; g.lineWidth = 0.55;
    g.beginPath(); g.moveTo(x + r, y + 1.6); g.lineTo(x + w - r, y + 1.6); g.stroke();
    // recessed slate face
    const ix = x + b, iy = y + b, iw = w - 2 * b, ih = h - 2 * b, ir = Math.max(1, r - b * 0.6);
    gr = g.createLinearGradient(0, iy, 0, iy + ih);
    gr.addColorStop(0, o.face ? o.face[0] : PAL.face[0]); gr.addColorStop(1, o.face ? o.face[1] : PAL.face[1]);
    g.fillStyle = gr; rr(g, ix, iy, iw, ih, ir); g.fill();
    g.save(); rr(g, ix, iy, iw, ih, ir); g.clip();
    for (let i = 0, n = (iw * ih) / 70; i < n; i++) {
      g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.09)';
      g.fillRect(ix + R() * iw, iy + R() * ih, 1 + R() * 3.5, 0.4 + R() * 0.7);
    }
    const sh = Math.min(7, ih * 0.3);
    gr = g.createLinearGradient(0, iy, 0, iy + sh); gr.addColorStop(0, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(ix, iy, iw, sh);
    gr = g.createLinearGradient(ix, 0, ix + 4, 0); gr.addColorStop(0, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(ix, iy, 4, ih);
    if (ih > 30) {
      gr = g.createRadialGradient(ix + iw / 2, iy, 0, ix + iw / 2, iy, Math.max(iw, ih) * 0.7);
      gr.addColorStop(0, 'rgba(255,214,150,0.07)'); gr.addColorStop(1, 'rgba(255,214,150,0)');
      g.fillStyle = gr; g.fillRect(ix, iy, iw, ih);
    }
    g.restore();
    g.lineWidth = 0.8; g.strokeStyle = 'rgba(8,3,14,0.95)'; rr(g, ix, iy, iw, ih, ir); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(ix + ir, iy + ih + 0.7); g.lineTo(ix + iw - ir, iy + ih + 0.7); g.stroke();
    if (o.moss !== false) moss(g, x, y, w, R, o.mossK || (h < 30 ? 0.62 : 1.25));
    const spec = o.crystals != null ? o.crystals : h >= 50 ? 'tl tr bl br' : 'tl tr';
    if (spec) crystals(g, x, y, w, h, spec, o.ck || (h < 30 ? 0.5 : 1.05));
  }
  const PM = 12;
  const shadeE = () => cached('shade', W, H, (g2) => {
    const gr = g2.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, W * 0.62);
    gr.addColorStop(0, 'rgba(8,4,16,0.58)'); gr.addColorStop(1, 'rgba(4,1,10,0.93)');
    g2.fillStyle = gr; g2.fillRect(0, 0, W, H);
  });
  function panelE(w, h, o = {}) {
    const key = `pnl:${w}x${h}:${o.rim}:${o.r}:${o.moss}:${o.mossK}:${o.crystals}:${o.ck}:${o.face}:${o.seed}`;
    return cached(key, w + PM * 2, h + PM * 2, (g, cw, ch, s) => drawPanel(g, PM, PM, w, h, o, s));
  }
  function panel(c, x, y, w, h, o = {}) {
    blit(c, panelE(Math.round(w), Math.round(h), o), x - PM, y - PM);
  }
  const P_HUD = { rim: 2, r: 4, mossK: 0.55, crystals: '' };
  // ------------------------------------------------------------------ bespoke tablets
  // Same stone / moss / crystal language as the panels, but the big moments get their own
  // silhouettes: 'arch' (victory: arched top under a crown), 'slab' (threat card: a chamfered
  // wanted-poster slab hung on chains), 'cracked' (game over: split tablet, chipped corner, rubble).
  const ARCH = 24, TM = 18;
  function tabletPath(g, x, y, w, h, shape, i) {
    g.beginPath();
    if (shape === 'arch') {
      const sy = y + ARCH, r = Math.max(1.5, 8 - i * 0.6), X0 = x + i, X1 = x + w - i, Y1 = y + h - i;
      g.moveTo(X0, sy);
      g.ellipse(x + w / 2, sy, w / 2 - i, ARCH - i, 0, Math.PI, Math.PI * 2);
      g.lineTo(X1, Y1 - r); g.arcTo(X1, Y1, X1 - r, Y1, r); g.lineTo(X0 + r, Y1); g.arcTo(X0, Y1, X0, Y1 - r, r);
      g.closePath();
    } else if (shape === 'slab') {
      const ch = Math.max(2.5, 12 - i * 0.45), X0 = x + i, X1 = x + w - i, Y0 = y + i, Y1 = y + h - i;
      g.moveTo(X0 + ch, Y0); g.lineTo(X1 - ch, Y0); g.lineTo(X1, Y0 + ch); g.lineTo(X1, Y1 - ch);
      g.lineTo(X1 - ch, Y1); g.lineTo(X0 + ch, Y1); g.lineTo(X0, Y1 - ch); g.lineTo(X0, Y0 + ch); g.closePath();
    } else if (shape === 'cracked') {
      // a bite out of the top-right corner (the jag shifts inward with the inset)
      const r = Math.max(1.5, 7 - i * 0.6), X0 = x + i, X1 = x + w - i, Y0 = y + i, Y1 = y + h - i, d = i * 0.75;
      g.moveTo(X0 + r, Y0);
      for (const [jx, jy] of CHIP) g.lineTo(x + w - jx - d, y + jy + d);
      g.lineTo(X1, Y1 - r); g.arcTo(X1, Y1, X1 - r, Y1, r); g.lineTo(X0 + r, Y1); g.arcTo(X0, Y1, X0, Y1 - r, r);
      g.lineTo(X0, Y0 + r); g.arcTo(X0, Y0, X0 + r, Y0, r); g.closePath();
    } else if (g.roundRect) g.roundRect(x + i, y + i, w - 2 * i, h - 2 * i, Math.max(1.5, 7 - i * 0.6));
    else g.rect(x + i, y + i, w - 2 * i, h - 2 * i);
  }
  const CHIP = [[48, 0], [41, 5], [33, 3], [26, 11.5], [17, 9.5], [9, 17.5], [0, 21]];
  // the crack-meter gem (same diamond as the pips over Gorgemaw): top, right, bottom, left
  const crystalPts = (w, h) => { const x = w / 2, hw = w * 0.33; return [[x, 1.1], [x + hw, h / 2], [x, h - 1.1], [x - hw, h / 2]]; };
  const polyPath = (g, pts) => { g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); };
  function crackLine(g, R, x0, y0, x1, y1, n, jit, wd = 1.5) {
    const pts = [[x0, y0]];
    for (let i = 1; i < n; i++) { const t = i / n; pts.push([x0 + (x1 - x0) * t + (R() - 0.5) * jit, y0 + (y1 - y0) * t + (R() - 0.5) * jit]); }
    pts.push([x1, y1]);
    g.save(); g.lineJoin = 'miter'; g.lineCap = 'round';
    polyPath(g, pts); g.lineWidth = wd; g.strokeStyle = 'rgba(6,2,10,0.95)'; g.stroke();
    g.translate(0.55, 0.65); polyPath(g, pts); g.lineWidth = 0.45; g.strokeStyle = 'rgba(255,255,255,0.2)'; g.stroke();
    g.restore();
    return pts;
  }
  const DULL = ['#bcb4cc', '#827896', '#544a6a', '#2c263c'];
  const WILT = ['#3a3a1e', '#5a5a2a', '#7c7a3a', '#a8a060'];
  function mossArch(g, x, y, w, R) {
    const cx = x + w / 2, sy = y + ARCH, k = 1.2, pts = [];
    for (let i = 12; i <= 128; i++) { const a = Math.PI + (i / 140) * Math.PI; pts.push([cx + Math.cos(a) * (w / 2), sy + Math.sin(a) * ARCH]); }
    for (let i = 2; i < pts.length - 2; i += 3 + ((R() * 6) | 0)) {
      const [px, py] = pts[i], len = (2 + R() * 4.5) * k;
      g.fillStyle = PAL.moss[R() < 0.5 ? 1 : 0];
      g.beginPath(); g.ellipse(px, py + 1 + len / 2, 0.55 * k + 0.25, len / 2 + 0.4, 0, 0, TAU); g.fill();
      g.beginPath(); g.arc(px, py + 1.2 + len, 0.75 * k + 0.2, 0, TAU); g.fill();
    }
    g.fillStyle = 'rgba(8,14,4,0.35)';
    for (const [px, py] of pts) { g.beginPath(); g.ellipse(px, py + 1.6 * k, 2.2 * k, 1.1 * k, 0, 0, TAU); g.fill(); }
    for (let pass = 0; pass < 3; pass++) {
      g.fillStyle = PAL.moss[pass];
      for (let i = 0; i < pts.length; i += 1 + (R() < 0.45 ? 1 : 0)) {
        if (pass === 2 && R() < 0.35) continue;
        const [px, py] = pts[i];
        const rx = (1.5 + R() * 1.8) * k * (1 - pass * 0.22), ry = (1.0 + R() * 0.9) * k * (1 - pass * 0.18);
        g.beginPath(); g.ellipse(px + (R() - 0.5), py + 0.5 * k - pass * 0.55 * k, rx, ry, 0, 0, TAU); g.fill();
      }
    }
    for (let i = 0; i < pts.length; i += 2 + ((R() * 3) | 0)) {
      const [px, py] = pts[i], bh = (1.2 + R() * 2.2) * k, lean = (R() - 0.5) * 1.6 * k;
      g.fillStyle = R() < 0.5 ? PAL.moss[2] : PAL.moss[1];
      g.beginPath(); g.moveTo(px - 0.55 * k, py - 0.2 * k); g.lineTo(px + lean, py - 0.6 * k - bh); g.lineTo(px + 0.55 * k, py - 0.2 * k); g.closePath(); g.fill();
    }
  }
  function drawTablet(g, x, y, w, h, shape, s) {
    const R = rng(w * 131 + h * 977 + shape.length * 31);
    const b = 6.2, cracked = shape === 'cracked';
    const rim = cracked ? ['#968ca8', '#665c7e', '#3e3554'] : PAL.rim;
    g.save(); g.shadowColor = 'rgba(4,1,10,0.82)'; g.shadowBlur = 10 * s; g.shadowOffsetY = 4 * s;
    tabletPath(g, x, y, w, h, shape, 0); g.fillStyle = PAL.line; g.fill(); g.restore();
    let gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, rim[0]); gr.addColorStop(Math.min(0.3, 16 / h), rim[1]); gr.addColorStop(1, rim[2]);
    tabletPath(g, x, y, w, h, shape, 0.5); g.fillStyle = gr; g.fill();
    // masonry: staggered courses of bevelled blocks (the face covers all but the rim ring)
    g.save(); tabletPath(g, x, y, w, h, shape, 0.5); g.clip();
    for (let by = y, row = 0; by < y + h; by += 6.4, row++) {
      for (let bx = x - (row % 2 ? 8 : 0) - R() * 5; bx < x + w;) {
        const bw = 11 + R() * 14, bh = 6.4, k = R();
        g.fillStyle = k < 0.33 ? 'rgba(255,240,255,0.10)' : k < 0.66 ? 'rgba(20,8,30,0.14)' : 'rgba(120,100,150,0.10)';
        g.fillRect(bx, by, bw, bh);
        g.fillStyle = 'rgba(255,255,255,0.24)'; g.fillRect(bx + 0.4, by + 0.3, bw - 0.8, 0.55); g.fillRect(bx + 0.3, by + 0.4, 0.5, bh - 0.8);
        g.fillStyle = 'rgba(16,6,26,0.45)'; g.fillRect(bx + 0.4, by + bh - 0.75, bw - 0.8, 0.75); g.fillRect(bx + bw - 0.7, by + 0.4, 0.7, bh - 0.8);
        bx += bw;
      }
    }
    for (let i = 0, n = (w + h) * 1.3; i < n; i++) {
      g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(24,10,34,0.2)';
      g.fillRect(x + R() * w, y + R() * h, 0.4 + R() * 1.1, 0.3 + R() * 0.6);
    }
    g.restore();
    tabletPath(g, x, y, w, h, shape, 0.55); g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke();
    // recessed slate face
    const face = cracked ? ['#2e2538', '#16111e'] : PAL.face;
    gr = g.createLinearGradient(0, y + b, 0, y + h - b);
    gr.addColorStop(0, face[0]); gr.addColorStop(1, face[1]);
    tabletPath(g, x, y, w, h, shape, b); g.fillStyle = gr; g.fill();
    g.save(); tabletPath(g, x, y, w, h, shape, b); g.clip();
    for (let i = 0, n = (w * h) / 70; i < n; i++) {
      g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.09)';
      g.fillRect(x + R() * w, y + R() * h, 1 + R() * 3.5, 0.4 + R() * 0.7);
    }
    gr = g.createRadialGradient(x + w / 2, y + b, 0, x + w / 2, y + b, Math.max(w, h) * 0.7);
    gr.addColorStop(0, cracked ? 'rgba(255,120,120,0.05)' : 'rgba(255,214,150,0.08)'); gr.addColorStop(1, 'rgba(255,214,150,0)');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    tabletPath(g, x, y, w, h, shape, b); g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,0.33)'; g.stroke();
    tabletPath(g, x, y, w, h, shape, b); g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.3)'; g.stroke();
    g.restore();
    tabletPath(g, x, y, w, h, shape, b); g.lineWidth = 0.85; g.strokeStyle = 'rgba(8,3,14,0.95)'; g.stroke();
    if (shape === 'arch') {
      mossArch(g, x, y, w, R);
      cluster(g, x, y + ARCH - 1, 1, 1, 1.05, PAL.teal); cluster(g, x + w, y + ARCH - 1, -1, 1, 1.05, PAL.purple);
      cluster(g, x, y + h, 1, -1, 0.8, PAL.purple); cluster(g, x + w, y + h, -1, -1, 0.8, PAL.teal);
    } else if (shape === 'slab') {
      moss(g, x + 9, y, w - 18, R, 1.2);
      crystals(g, x + 2, y + 2, w - 4, h - 4, 'tl tr bl br', 0.95);
      // iron rivets in the chamfers
      for (const [rx, ry] of [[x + 5.5, y + h - 5.5], [x + w - 5.5, y + h - 5.5]]) {
        g.beginPath(); g.arc(rx, ry, 1.9, 0, TAU); g.fillStyle = '#4a4660'; g.fill(); g.lineWidth = 0.8; g.strokeStyle = PAL.line; g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(rx - 0.9, ry - 1.1, 0.8, 0.6);
      }
    } else {
      moss(g, x + 4, y, w - 62, R, 1.05, WILT);
      // cracks running out of the broken corner and up from the bottom-left (clipped to the stone)
      g.save(); tabletPath(g, x, y, w, h, shape, 0.6); g.clip();
      crackLine(g, R, x + w - 26, y + 10, x + w - 13, y + 46, 6, 5);
      crackLine(g, R, x + w - 13, y + 46, x + w - 19, y + 86, 6, 5, 1.2);
      crackLine(g, R, x + w - 13, y + 46, x + w + 1, y + 60, 3, 3, 1);
      crackLine(g, R, x + 9, y + h + 1, x + 24, y + h - 30, 5, 4, 1.3);
      crackLine(g, R, x - 1, y + h - 22, x + 15, y + h - 15, 3, 3, 1);
      g.restore();
      // the freshly broken edge catches the light
      g.save(); g.translate(-0.9, 0.9);
      polyPath(g, CHIP.map(([jx, jy]) => [x + w - jx, y + jy])); g.lineWidth = 0.7; g.strokeStyle = 'rgba(255,255,255,0.35)'; g.stroke();
      g.restore();
      crystals(g, x, y, w, h, 'tl bl', 0.95);
      cluster(g, x + w, y + h, -1, -1, 0.6, DULL);
      // rubble that fell off
      const rub = [[x + w - 30, y + h + 3, 3.6], [x + w - 22, y + h + 4, 2.4], [x + w - 37, y + h + 4.6, 1.8]];
      for (const [rx, ry, rs] of rub) {
        polyPath(g, [[rx - rs, ry + rs * 0.55], [rx - rs * 0.85, ry - rs * 0.2], [rx - rs * 0.3, ry - rs * 0.7], [rx + rs * 0.55, ry - rs * 0.5], [rx + rs, ry + rs * 0.1], [rx + rs * 0.8, ry + rs * 0.55]]);
        g.closePath(); g.fillStyle = '#51486a'; g.fill(); g.lineWidth = 0.8; g.strokeStyle = PAL.line; g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(rx - rs * 0.5, ry - rs * 0.45, rs * 0.7, 0.5);
      }
    }
  }
  const tabletE = (w, h, shape) => cached(`tab:${shape}:${w}x${h}`, w + TM * 2, h + TM * 2, (g, cw, ch, s) => drawTablet(g, TM, TM, w, h, shape, s));
  function tablet(c, x, y, w, h, shape) { blit(c, tabletE(Math.round(w), Math.round(h), shape), x - TM, y - TM); }
  // a trophy cup in a gilded roundel flanked by crystal sprigs, set into the victory arch
  const crownEmblemE = () => cached('crownEm', 60, 46, (g, cw, ch, s) => {
    const cx = 30, cy = 25;
    sprig(g, cx - 13, cy + 9, -1, PAL.teal); sprig(g, cx + 13, cy + 9, 1, PAL.purple);
    g.save(); g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 3 * s; g.shadowOffsetY = 1.2 * s;
    g.beginPath(); g.arc(cx, cy, 14, 0, TAU); g.fillStyle = PAL.line; g.fill(); g.restore();
    let gr = g.createLinearGradient(0, cy - 13, 0, cy + 13);
    gr.addColorStop(0, '#fff4c0'); gr.addColorStop(0.45, '#ffc83a'); gr.addColorStop(1, '#a8601a');
    g.beginPath(); g.arc(cx, cy, 13.2, 0, TAU); g.fillStyle = gr; g.fill();
    gr = g.createRadialGradient(cx, cy - 3, 0, cx, cy, 10.5);
    gr.addColorStop(0, '#5a2a6a'); gr.addColorStop(1, '#22102c');
    g.beginPath(); g.arc(cx, cy, 10.4, 0, TAU); g.fillStyle = gr; g.fill(); g.lineWidth = 0.9; g.strokeStyle = PAL.line; g.stroke();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.fillStyle = '#7a4a10'; g.beginPath(); g.arc(cx + Math.cos(a) * 11.8, cy + Math.sin(a) * 11.8, 0.55, 0, TAU); g.fill(); }
    g.save(); g.translate(cx - 8, cy - 8.6); PROC.trophy(g, 16, 17); g.restore();
    g.beginPath(); g.arc(cx, cy, 14, 0, TAU); g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke();
  });
  // ---- victory art: Gorgemaw's crystal crown, outlined hero poses, crisp glints, little gems
  // the Hollow King's crown: a gold band set with gems, its points are the crystals of his crest
  const GCW = 40, GCH = 30;
  const kingCrownE = () => cached('kingcrown', GCW, GCH, (g) => {
    const cx = GCW / 2, by = GCH - 4;
    const P = [[-15, -0.42, 10, 4.2, PAL.teal], [15, 0.42, 10, 4.2, PAL.purple], [-8, -0.2, 15, 5, PAL.purple], [8, 0.2, 15, 5, PAL.teal], [0, 0, 21, 6.2, PAL.teal]];
    for (const [dx, a, len, wd, pal] of P) shard(g, cx + dx, by - 5.5, a, len, wd, pal);
    // the band
    const band = () => { g.beginPath(); g.moveTo(cx - 18, by - 8); g.quadraticCurveTo(cx, by - 11, cx + 18, by - 8); g.lineTo(cx + 16, by + 1.5); g.quadraticCurveTo(cx, by - 0.5, cx - 16, by + 1.5); g.closePath(); };
    band(); g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = PAL.line; g.stroke();
    const gr = g.createLinearGradient(0, by - 11, 0, by + 2);
    gr.addColorStop(0, '#fff4c0'); gr.addColorStop(0.4, '#ffc83a'); gr.addColorStop(1, '#b8661a');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(255,250,220,0.8)'; g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(cx - 15.5, by - 7.6); g.quadraticCurveTo(cx, by - 10.2, cx + 15.5, by - 7.6); g.stroke();
    for (const [dx, col] of [[-10, '#ff5a7a'], [0, '#62e6d4'], [10, '#c88cf2']]) {
      const yy = by - 4.2 - (dx ? 0 : 0.8);
      g.beginPath(); g.moveTo(cx + dx, yy - 2.6); g.lineTo(cx + dx + 2.2, yy); g.lineTo(cx + dx, yy + 2.6); g.lineTo(cx + dx - 2.2, yy); g.closePath();
      g.fillStyle = col; g.fill(); g.lineWidth = 0.8; g.strokeStyle = PAL.line; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(cx + dx - 0.9, yy - 1.4, 0.8, 0.8);
    }
  });
  const trophyE = (w) => { w = Math.round(w); const h = Math.round(w * 1.07); return cached(`trophyBig:${w}`, w, h, (g) => PROC.trophy(g, w, h)); };
  // a painted hero frame as a sticker: warm rim light, dark outline, soft golden halo
  function heroE(key, dh) {
    const im = G.IMG && G.IMG[key];
    if (!im || !im.width) return null;
    dh = Math.round(dh * 4) / 4;
    const dw = Math.round((dh * im.width / im.height) * 4) / 4, P = 5;
    return cached(`hero:${key}:${dh}`, dw + P * 2, dh + P * 2, (g, cw, ch, s) => {
      const bw = Math.max(1, Math.round(dw * s)), bh = Math.max(1, Math.round(dh * s));
      const body = mk(bw, bh), bg = body.getContext('2d');
      bg.imageSmoothingQuality = 'high'; bg.drawImage(im, 0, 0, bw, bh);
      const tint = (col) => { const cv = mk(bw, bh), tg = cv.getContext('2d'); tg.drawImage(body, 0, 0); tg.globalCompositeOperation = 'source-in'; tg.fillStyle = col; tg.fillRect(0, 0, bw, bh); return cv; };
      const sil = tint('#1b0b24'), halo = tint('#ffe6a0');
      const lit = mk(bw, bh), lg = lit.getContext('2d');
      lg.drawImage(body, 0, 0); lg.globalCompositeOperation = 'source-in';
      const gr = lg.createLinearGradient(0, 0, 0, bh);
      gr.addColorStop(0, 'rgba(255,240,200,0.45)'); gr.addColorStop(0.3, 'rgba(255,220,160,0)');
      lg.fillStyle = gr; lg.fillRect(0, 0, bw, bh);
      g.setTransform(1, 0, 0, 1, 0, 0);
      const ox = Math.round(P * s), oy = Math.round(P * s), o = Math.max(1, 1.25 * s);
      g.save(); g.shadowColor = 'rgba(255,214,120,0.95)'; g.shadowBlur = 3.5 * s; g.globalAlpha = 0.8;
      g.drawImage(halo, ox, oy); g.restore();
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; g.drawImage(sil, ox + Math.cos(a) * o, oy + Math.sin(a) * o); }
      g.drawImage(body, ox, oy); g.drawImage(lit, ox, oy);
    });
  }
  // a crisp four-point glint (star shape, not a blob) with a soft halo
  const glintE = (col) => cached(`glint:${col}`, 24, 24, (g) => {
    const c0 = 12;
    let gr = g.createRadialGradient(c0, c0, 0, c0, c0, 9);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 24, 24);
    const star = (R, r) => { g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU - Math.PI / 2, rad = i % 2 ? r : R * (i % 4 === 0 ? 1 : 0.72); g.lineTo(c0 + Math.cos(a) * rad, c0 + Math.sin(a) * rad); } g.closePath(); };
    star(11.5, 2.3); g.fillStyle = col; g.fill();
    star(7, 1.4); g.fillStyle = '#ffffff'; g.fill();
    gr = g.createRadialGradient(c0, c0, 0, c0, c0, 2.6); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(c0 - 3, c0 - 3, 6, 6);
  });
  function glint(c, x, y, r, a, col = '#ffe08a') {
    if (a <= 0.02 || r <= 0.2) return;
    const e = glintE(col), a0 = c.globalAlpha;
    c.globalAlpha = a0 * clamp(a, 0, 1);
    c.drawImage(e.cv, x - r, y - r, r * 2, r * 2);
    c.globalAlpha = a0;
  }
  // a faceted gem (table + crown facets) for the bursts
  const GEMS = [PAL.teal, PAL.purple, PAL.gold, PAL.red];
  const gemE = (i) => cached(`gem:${i}`, 9, 9, (g) => {
    const P = GEMS[i % GEMS.length];
    const pts = [[4.5, 0.8], [8.2, 3.4], [4.5, 8.4], [0.8, 3.4]];
    polyPath(g, pts); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 1.3; g.strokeStyle = PAL.line; g.stroke();
    g.fillStyle = P[2] || P[1]; g.fill();
    polyPath(g, [[4.5, 0.8], [8.2, 3.4], [0.8, 3.4]]); g.closePath(); g.fillStyle = P[1]; g.fill();
    polyPath(g, [[4.5, 0.8], [6, 3.4], [3, 3.4]]); g.closePath(); g.fillStyle = P[0]; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(3.3, 1.9, 1, 0.8);
  });
  // a looping fountain of gems from (x, y): each gem is born, arcs out and fades (pure function of t)
  function gemBurst(c, x, y, t, n, sp, up = 1) {
    const a0 = c.globalAlpha;
    for (let i = 0; i < n; i++) {
      const u = (t * 0.62 + i / n + (i % 3) * 0.13) % 1;
      const ang = -Math.PI / 2 + (((i * 2.399) % TAU) - Math.PI) * 0.62 * up;
      const v = sp * (0.75 + ((i * 37) % 10) / 20);
      const px = x + Math.cos(ang) * v * u, py = y + Math.sin(ang) * v * u + 46 * u * u;
      const a = u < 0.22 ? Math.max(0, (u - 0.08) / 0.14) : 1 - (u - 0.22) / 0.78;
      const e = gemE(i), k = 0.8 + 0.2 * ((i * 7) % 3);
      c.globalAlpha = a0 * a;
      c.save(); c.translate(px, py); c.rotate((u * 5 + i) * (i % 2 ? 1 : -1));
      c.drawImage(e.cv, -4.5 * k, -4.5 * k, 9 * k, 9 * k);
      c.restore();
    }
    c.globalAlpha = a0;
  }
  let vicRay = null;
  const vicRayGrad = (c) => vicRay || (vicRay = (() => {
    const gr = c.createRadialGradient(0, 0, 8, 0, 0, 104);
    gr.addColorStop(0, 'rgba(255,226,140,0.55)'); gr.addColorStop(0.55, 'rgba(255,190,90,0.2)'); gr.addColorStop(1, 'rgba(255,160,60,0)');
    return gr;
  })());

  // hanging chain (links alternate face-on / edge-on) and the iron bracket it hooks into
  const chainE = () => cached('chain', 8, 140, (g) => {
    for (let i = 0, y = 2; y < 142; i++, y += 4.6) {
      if (i % 2 === 0) {
        g.beginPath(); g.ellipse(4, y, 2.3, 3.4, 0, 0, TAU); g.lineWidth = 2.3; g.strokeStyle = PAL.line; g.stroke();
        g.lineWidth = 1.1; g.strokeStyle = '#8c8aa6'; g.stroke();
        g.beginPath(); g.ellipse(4, y, 2.3, 3.4, 0, Math.PI * 1.05, Math.PI * 1.55); g.lineWidth = 0.6; g.strokeStyle = '#e8e6f4'; g.stroke();
      } else {
        rr(g, 3.1, y - 3.7, 1.8, 7.4, 0.9); g.fillStyle = '#6c6a86'; g.fill(); g.lineWidth = 0.8; g.strokeStyle = PAL.line; g.stroke();
        g.fillStyle = '#d0cee2'; g.fillRect(3.4, y - 2.6, 0.5, 4);
      }
    }
  });
  // a chain from an anchor (x0, y0) down to the point it holds (x1, y1)
  function chain(c, x0, y0, x1, y1) {
    const e = chainE(), s = scl(), dx = x1 - x0, dy = y1 - y0, len = Math.min(140, Math.hypot(dx, dy));
    if (len <= 1 || dy <= 0) return;
    c.save(); c.translate(x1, y1); c.rotate(Math.atan2(-dx, dy));
    c.drawImage(e.cv, 0, (140 - len) * s, e.cv.width, len * s, -4, -len, 8, len);
    c.restore();
  }
  const bracketE = () => cached('bracket', 12, 10, (g) => {
    rr(g, 1, 3, 10, 6, 1.6); g.fillStyle = '#4c4864'; g.fill(); g.lineWidth = 0.9; g.strokeStyle = PAL.line; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(2.2, 3.8, 7.6, 0.6);
    g.beginPath(); g.arc(6, 3.4, 2.6, Math.PI, 0); g.lineWidth = 2.2; g.strokeStyle = PAL.line; g.stroke(); g.lineWidth = 1.1; g.strokeStyle = '#9a98b2'; g.stroke();
    for (const bx of [3, 9]) { g.beginPath(); g.arc(bx, 6.4, 0.9, 0, TAU); g.fillStyle = '#b8b6cc'; g.fill(); }
  });
  // threat-card spotlight window: backdrop (beam, glow, mossy stage), slow rays, stone frame
  const spotBgE = (w, h, boss) => cached(`spotbg:${w}x${h}:${boss ? 1 : 0}`, w, h, (g) => {
    const R = rng(w * 17 + h);
    rr(g, 0.5, 0.5, w - 1, h - 1, 5); g.save(); g.clip();
    let gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, boss ? '#2c0a16' : '#1e1430'); gr.addColorStop(1, boss ? '#0e0408' : '#0a0612');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const warm = boss ? '255,90,70' : '255,214,140';
    gr = g.createRadialGradient(w / 2, h * 0.6, 0, w / 2, h * 0.6, w * 0.6);
    gr.addColorStop(0, `rgba(${warm},0.42)`); gr.addColorStop(0.5, `rgba(${warm},0.12)`); gr.addColorStop(1, `rgba(${warm},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // the spotlight cone from above
    gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, `rgba(${warm},0.34)`); gr.addColorStop(1, `rgba(${warm},0.04)`);
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(w / 2 - 14, 0); g.lineTo(w / 2 + 14, 0); g.lineTo(w / 2 + w * 0.36, h); g.lineTo(w / 2 - w * 0.36, h); g.closePath(); g.fill();
    // a mossy stone stage
    const sy = h - 14;
    gr = g.createLinearGradient(0, sy, 0, h);
    gr.addColorStop(0, '#5c5076'); gr.addColorStop(1, '#2a2238');
    g.fillStyle = gr; g.fillRect(0, sy, w, h - sy);
    g.strokeStyle = 'rgba(16,6,26,0.6)'; g.lineWidth = 0.6;
    for (let x = R() * 10; x < w; x += 12 + R() * 10) { g.beginPath(); g.moveTo(x, sy + 1); g.lineTo(x, sy + 7); g.moveTo(x + 6, sy + 7); g.lineTo(x + 6, h); g.stroke(); }
    g.beginPath(); g.moveTo(0, sy + 7); g.lineTo(w, sy + 7); g.stroke();
    gr = g.createRadialGradient(w / 2, sy, 0, w / 2, sy, w * 0.45);
    gr.addColorStop(0, `rgba(${warm},0.35)`); gr.addColorStop(1, `rgba(${warm},0)`);
    g.fillStyle = gr; g.fillRect(0, sy, w, h - sy);
    moss(g, -4, sy, w + 8, R, 0.85);
    // vignette
    gr = g.createRadialGradient(w / 2, h * 0.55, h * 0.4, w / 2, h * 0.55, w * 0.62);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.6)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.restore();
  });
  const rayG = {};
  function rayGrad(c, boss) {
    const k = boss ? 1 : 0;
    if (!rayG[k]) {
      const col = boss ? '255,110,80' : '255,224,150';
      const gr = c.createRadialGradient(0, 0, 6, 0, 0, 100);
      gr.addColorStop(0, `rgba(${col},0.46)`); gr.addColorStop(0.5, `rgba(${col},0.17)`); gr.addColorStop(1, `rgba(${col},0)`);
      rayG[k] = gr;
    }
    return rayG[k];
  }
  const spotFrameE = (w, h) => cached(`spotfr:${w}x${h}`, w + 12, h + 12, (g) => {
    const R = rng(w * 3 + h * 7), M = 6;
    rr(g, 1, 1, w + 10, h + 10, 8);
    const gr = g.createLinearGradient(0, 1, 0, h + 11);
    gr.addColorStop(0, PAL.rim[0]); gr.addColorStop(0.2, PAL.rim[1]); gr.addColorStop(1, PAL.rim[2]);
    g.fillStyle = gr; g.fill();
    g.save(); rr(g, 1, 1, w + 10, h + 10, 8); g.clip();
    for (let by = 1, row = 0; by < h + 11; by += 5, row++) {
      for (let bx = 1 - (row % 2 ? 6 : 0) - R() * 4; bx < w + 11;) {
        const bw = 8 + R() * 10;
        g.fillStyle = R() < 0.5 ? 'rgba(255,240,255,0.10)' : 'rgba(20,8,30,0.14)'; g.fillRect(bx, by, bw, 5);
        g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(bx + 0.4, by + 0.3, bw - 0.8, 0.5);
        g.fillStyle = 'rgba(16,6,26,0.45)'; g.fillRect(bx + bw - 0.6, by + 0.3, 0.6, 4.4);
        bx += bw;
      }
    }
    g.restore();
    g.save(); g.globalCompositeOperation = 'destination-out'; rr(g, M, M, w, h, 5); g.fill(); g.restore();
    rr(g, 1.5, 1.5, w + 9, h + 9, 7.5); g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke();
    rr(g, M, M, w, h, 5); g.lineWidth = 1.2; g.strokeStyle = '#08040e'; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 0.5;
    g.beginPath(); g.moveTo(9, 2.3); g.lineTo(w + 3, 2.3); g.moveTo(M + 5, h + M + 0.9); g.lineTo(w + M - 5, h + M + 0.9); g.stroke();
    moss(g, 4, 1.5, w + 4, R, 0.8);
    crystals(g, 1, 1, w + 10, h + 10, 'tl tr bl br', 0.62);
  });
  // Crisp card portraits straight from the painted frames (the in-game variants are built for
  // ~12 px tall actors and go soft at 4x): dark outline plus a warm spotlight rim on top.
  function portraitE(key, dh) {
    const im = G.IMG && G.IMG[key];
    if (!im || !im.width) return null;
    dh = Math.round(dh * 4) / 4;
    const dw = Math.round((dh * im.width / im.height) * 4) / 4, P = 2;
    return cached(`por:${key}:${dh}`, dw + P * 2, dh + P * 2, (g, cw, ch, s) => {
      const bw = Math.max(1, Math.round(dw * s)), bh = Math.max(1, Math.round(dh * s));
      const body = mk(bw, bh), bg = body.getContext('2d');
      bg.imageSmoothingQuality = 'high'; bg.drawImage(im, 0, 0, bw, bh);
      const sil = mk(bw, bh), sg = sil.getContext('2d');
      sg.drawImage(body, 0, 0); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#1b0b24'; sg.fillRect(0, 0, bw, bh);
      const lit = mk(bw, bh), lg = lit.getContext('2d');
      lg.drawImage(body, 0, 0); lg.globalCompositeOperation = 'source-in';
      const gr = lg.createLinearGradient(0, 0, 0, bh);
      gr.addColorStop(0, 'rgba(255,240,200,0.5)'); gr.addColorStop(0.35, 'rgba(255,220,160,0)');
      lg.fillStyle = gr; lg.fillRect(0, 0, bw, bh);
      g.setTransform(1, 0, 0, 1, 0, 0);
      const o = Math.max(1, 0.75 * s), ox = Math.round(P * s), oy = Math.round(P * s);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.drawImage(sil, ox + Math.cos(a) * o, oy + Math.sin(a) * o); }
      g.drawImage(body, ox, oy); g.drawImage(lit, ox, oy);
    });
  }
  function portrait(type, t) {
    const I = G.IMG || {}, base = type === 'mini' ? 'blob' : type;
    if (!I[base]) return null;
    const fly = base === 'sting' || base === 'bat', set = fly ? 'fly' : 'walk';
    const ref = I[`${base}_${base === 'blob' ? 'walk2' : set + '1'}`];
    let key = base, im = I[base];
    if (ref && I[`${base}_${set}4`]) { key = `${base}_${set}${(Math.floor(t * (fly ? 12 : 7)) % 4) + 1}`; im = I[key]; }
    const rh = ref && key !== base ? ref.height : im.height;
    const H0 = clamp(rh * 0.42, 30, 52);
    const e = portraitE(key, (H0 * im.height) / rh);
    return e && { e };
  }
  // danger rating (skulls) and how-to-beat chips per creature
  const THREAT = {
    grub: { d: 1, chips: [['arrow', 'CRAWLS DOWN'], ['bonk', 'BONK, THEN KICK']] },
    quill: { d: 2, chips: [['spike', 'SPIKY'], ['bonk', 'BONK IT TWICE']] },
    sting: { d: 2, chips: [['wing', 'FLIES'], ['bonk', 'BONK ON LANDING']] },
    mole: { d: 2, chips: [['dig', 'BURROWS'], ['eye', 'HIT IT SURFACED']] },
    rime: { d: 2, chips: [['flake', 'ICES LEDGES'], ['bonk', 'ONE BONK']] },
    bat: { d: 3, chips: [['dive', 'DIVE-BOMBS'], ['bonk', 'BONK ITS PERCH']] },
    blob: { d: 3, chips: [['split', 'SPLITS IN TWO'], ['hourglass', 'KICK IT FAST']] },
    boss: { d: 3, chips: [['crackOn', 'CRACK ITS SHELL'], ['star', 'KICK THE BELLY']] },
  };


  // The KNOCKOUT lives in the top band (under the HUD, above y 63) so the boss stays in view.
  const KO_Y = 38, KO_FLOOR = 63, KW = 330, KH = 64;
  const koE = () => cached('kosplash', KW, KH, (g2) => {
    ribbon(g2, KW / 2, KH / 2, 236, 24, 'red', 1);
    g2.save(); g2.translate(KW / 2, KH / 2 - 0.5); g2.rotate(-0.035);
    T(g2, 'KNOCKOUT!', 0, 0, 34, ST.koS, 'center');
    g2.restore();
  });
  // a flat sunburst fanned out sideways behind the ribbon, softly masked to the band; two frames
  // half a ray apart cross-fade so it shimmers without any per-frame gradient work
  const RW = 440, RH = 52, ROX = 220, ROY = 26;
  const koRaysE = (ph) => cached(`korays:${ph}`, RW, RH, (g2) => {
    g2.save(); g2.translate(ROX, ROY);
    const gr = g2.createRadialGradient(0, 0, 4, 0, 0, 225);
    gr.addColorStop(0, 'rgba(255,236,150,1)'); gr.addColorStop(0.45, 'rgba(255,190,70,0.8)'); gr.addColorStop(1, 'rgba(255,120,40,0)');
    g2.fillStyle = gr;
    const n = 22;
    for (let i = 0; i < n; i++) { const a0 = ((i + ph * 0.5) / n) * TAU; g2.beginPath(); g2.moveTo(0, 0); g2.arc(0, 0, 230, a0, a0 + TAU / (n * 2.2)); g2.closePath(); g2.fill(); }
    g2.restore();
    g2.globalCompositeOperation = 'destination-in';
    g2.save(); g2.translate(ROX, ROY); g2.scale(1, 0.12);
    const m = g2.createRadialGradient(0, 0, 0, 0, 0, ROX);
    m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.7, 'rgba(0,0,0,0.85)'); m.addColorStop(1, 'rgba(0,0,0,0)');
    g2.fillStyle = m; g2.fillRect(-ROX, -ROY / 0.12, RW, RH / 0.12);
    g2.restore();
  });
  const koStampE = () => cached('kosplashStamp', 22, 13, (g2) => {
    g2.translate(11, 6.5); g2.rotate(-0.14);
    rr(g2, -9.5, -5, 19, 10, 2.5); g2.fillStyle = '#c8203c'; g2.fill();
    g2.lineWidth = 1; g2.strokeStyle = PAL.line; g2.stroke();
    rr(g2, -8.3, -3.8, 16.6, 7.6, 1.6); g2.lineWidth = 0.55; g2.strokeStyle = '#ffd0c0'; g2.stroke();
    T(g2, 'K.O.', 0, 0.1, 6.5, ST.ribbon, 'center');
  });
  // PHASE banner: a torn crimson strip across the screen behind the title
  const phaseBandE = () => cached('phaseband', W, 56, (g2) => {
    const R = rng(4242), top = [], bot = [];
    for (let x = -3; x <= W + 6; x += 5) { top.push([x, 7 + R() * 3.5]); bot.push([x, 49 - R() * 3.5]); }
    const edge = (pts) => pts.forEach(([x, y], i) => (i ? g2.lineTo(x, y) : g2.moveTo(x, y)));
    g2.beginPath(); edge(top); for (let i = bot.length - 1; i >= 0; i--) g2.lineTo(bot[i][0], bot[i][1]); g2.closePath();
    const gr = g2.createLinearGradient(0, 7, 0, 49);
    gr.addColorStop(0, 'rgba(46,4,14,0.93)'); gr.addColorStop(0.5, 'rgba(84,10,24,0.94)'); gr.addColorStop(1, 'rgba(34,2,10,0.93)');
    g2.fillStyle = gr; g2.fill();
    g2.save(); g2.clip();
    for (let i = 0; i < 70; i++) { g2.fillStyle = R() < 0.5 ? 'rgba(255,90,60,0.10)' : 'rgba(0,0,0,0.25)'; g2.fillRect(R() * W, 8 + R() * 40, 2 + R() * 10, 0.5 + R() * 0.8); }
    g2.restore();
    g2.lineJoin = 'round';
    for (const pts of [top, bot]) {
      g2.beginPath(); edge(pts); g2.lineWidth = 2.2; g2.strokeStyle = PAL.line; g2.stroke();
      g2.beginPath(); edge(pts); g2.lineWidth = 0.9; g2.strokeStyle = '#ff4a3a'; g2.stroke();
    }
    for (let i = 0; i < 26; i++) { g2.fillStyle = R() < 0.5 ? '#ffb45a' : '#ff5a3a'; g2.globalAlpha = 0.5 + R() * 0.5; g2.fillRect(R() * W, 9 + R() * 38, 0.9, 0.9); }
    g2.globalAlpha = 1;
  });
  const P_BOSS = { rim: 2.2, r: 5, mossK: 0.55, crystals: 'tl tr', ck: 0.5, face: ['#3a2040', '#1e1024'] };
  const bossGlowE = (w, h) => cached(`bglow:${w}x${h}`, w + 32, h + 32, (g, cw, ch, s) => {
    g.save(); g.shadowColor = 'rgba(255,60,30,1)'; g.shadowBlur = 9 * s;
    g.fillStyle = 'rgba(255,80,40,0.85)'; rr(g, 16, 16, w, h, 6); g.fill(); g.fill(); g.restore();
  });
  const P_HUD_L = { rim: 2, r: 4, mossK: 0.55, crystals: 'tl', ck: 0.45 };
  const P_HUD_R = { rim: 2, r: 4, mossK: 0.55, crystals: 'tr', ck: 0.45 };

  // an inset well (dark recess) for previews, bars and slots
  function well(c, x, y, w, h, r = 3, glow) {
    w = Math.round(w); h = Math.round(h);
    blit(c, cached(`well:${w}x${h}:${r}:${glow || ''}`, w + 2, h + 2, (g) => {
      const X = 1, Y = 1;
      g.fillStyle = '#0d0815'; rr(g, X, Y, w, h, r); g.fill();
      if (glow) {
        const gr = g.createRadialGradient(X + w / 2, Y + h * 0.62, 0, X + w / 2, Y + h * 0.62, Math.max(w, h) * 0.62);
        gr.addColorStop(0, glow); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; rr(g, X, Y, w, h, r); g.fill();
      }
      g.save(); rr(g, X, Y, w, h, r); g.clip();
      const gr = g.createLinearGradient(0, Y, 0, Y + 5); gr.addColorStop(0, 'rgba(0,0,0,0.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(X, Y, w, 5);
      g.restore();
      g.lineWidth = 0.9; g.strokeStyle = '#06030a'; rr(g, X, Y, w, h, r); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 0.6;
      g.beginPath(); g.moveTo(X + r, Y + h + 0.5); g.lineTo(X + w - r, Y + h + 0.5); g.stroke();
    }), x - 1, y - 1);
  }
  // shop item card: a raised slate tile (0 normal, 1 selected/warm, 2 maxed/greyed)
  const shopTileE = (w, h, st) => cached(`stile:${w}x${h}:${st}`, w + 8, h + 8, (g, cw, ch, s) => {
    const X = 4, Y = 4, r = 5;
    g.save(); g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 3 * s; g.shadowOffsetY = 1.4 * s;
    rr(g, X, Y, w, h, r); g.fillStyle = PAL.line; g.fill(); g.restore();
    const F = [['#4a3c6a', '#2c2244', '#1c1530'], ['#6a4a3a', '#3e2a30', '#22161e'], ['#34303e', '#24212c', '#17151c']][st];
    let gr = g.createLinearGradient(0, Y, 0, Y + h);
    gr.addColorStop(0, F[0]); gr.addColorStop(0.45, F[1]); gr.addColorStop(1, F[2]);
    rr(g, X + 0.6, Y + 0.6, w - 1.2, h - 1.2, r - 0.6); g.fillStyle = gr; g.fill();
    g.save(); rr(g, X + 0.6, Y + 0.6, w - 1.2, h - 1.2, r - 0.6); g.clip();
    // a spotlight pool where the icon sits, and a darker footer band behind the name and price
    gr = g.createRadialGradient(X + w / 2, Y + 19, 0, X + w / 2, Y + 19, w * 0.42);
    const pool = ['255,214,150,0.2', '255,200,110,0.36', '200,200,220,0.06'][st];
    gr.addColorStop(0, `rgba(${pool})`); gr.addColorStop(1, 'rgba(255,214,150,0)');
    g.fillStyle = gr; g.fillRect(X, Y, w, h);
    gr = g.createLinearGradient(0, Y + h - 24, 0, Y + h);
    gr.addColorStop(0, 'rgba(8,3,14,0)'); gr.addColorStop(0.3, 'rgba(8,3,14,0.38)'); gr.addColorStop(1, 'rgba(8,3,14,0.5)');
    g.fillStyle = gr; g.fillRect(X, Y + h - 24, w, 24);
    const R = rng(w * 31 + h * 7 + st);
    for (let i = 0; i < (w * h) / 60; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.1)'; g.fillRect(X + R() * w, Y + R() * h, 1 + R() * 3, 0.4 + R() * 0.6); }
    g.restore();
    rr(g, X + 0.6, Y + 0.6, w - 1.2, h - 1.2, r - 0.6); g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke();
    g.strokeStyle = st === 1 ? 'rgba(255,228,170,0.5)' : 'rgba(255,255,255,0.22)'; g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(X + r, Y + 1.7); g.lineTo(X + w - r, Y + 1.7); g.stroke();
    // small corner crystals keep the cards in the panel family
    if (st !== 2) { shard(g, X + 3.2, Y + h - 2, -0.7, 6, 2.4, PAL.teal); shard(g, X + w - 3.2, Y + h - 2, 0.7, 6, 2.4, PAL.purple); }
  });
  // glowing selection frame
  function selFrame(c, x, y, w, h, a = 1) {
    w = Math.round(w); h = Math.round(h);
    const M = 5;
    const e = cached(`sel:${w}x${h}`, w + M * 2, h + M * 2, (g, cw, ch, s) => {
      g.save(); g.shadowColor = 'rgba(255,200,80,0.95)'; g.shadowBlur = 4 * s;
      g.strokeStyle = '#ffd34a'; g.lineWidth = 1.2; rr(g, M, M, w, h, 3.5); g.stroke(); g.restore();
      const gr = g.createLinearGradient(0, M, 0, M + h);
      gr.addColorStop(0, 'rgba(255,214,110,0.24)'); gr.addColorStop(1, 'rgba(255,170,60,0.08)');
      g.fillStyle = gr; rr(g, M, M, w, h, 3.5); g.fill();
      g.strokeStyle = '#fff3c4'; g.lineWidth = 0.5; rr(g, M + 0.9, M + 0.9, w - 1.8, h - 1.8, 2.8); g.stroke();
    });
    const a0 = c.globalAlpha; c.globalAlpha = a0 * a;
    blit(c, e, x - M, y - M);
    c.globalAlpha = a0;
  }
  // ribbon banner with folded tails; k = horizontal unfurl (0..1)
  const RIB = {
    red: ['#ff8a72', '#d8384a', '#951a36', '#5c0c24'],
    plum: ['#c48ae8', '#7c3aa6', '#52206e', '#2e0f42'],
    teal: ['#7ff0dc', '#1fa69a', '#127068', '#083e3a'],
    gold: ['#ffe9a0', '#f0aa2a', '#b86a14', '#6e3a08'],
    green: ['#9cf2a8', '#2fa860', '#1c7040', '#0b3a20'],
  };
  function ribbon(c, cx, cy, w, h, col, k = 1, a = 1) {
    if (k <= 0.01 || a <= 0) return;
    w = Math.round(w); h = Math.round(h);
    const tail = Math.round(h * 0.95), drop = Math.round(h * 0.32), M = 3;
    const CW = w + tail * 2 + M * 2, CH = h + drop + M * 2;
    const C = RIB[col] || RIB.red;
    const e = cached(`rib:${w}x${h}:${col}`, CW, CH, (g) => {
      const x = M + tail, y = M;
      for (const side of [-1, 1]) {
        const ex = side < 0 ? x : x + w, fold = Math.min(7, h * 0.45), ox = ex + side * tail;
        g.beginPath();
        g.moveTo(ex - side * fold, y + drop); g.lineTo(ox, y + drop); g.lineTo(ox - side * h * 0.38, y + drop + h / 2);
        g.lineTo(ox, y + drop + h); g.lineTo(ex - side * fold, y + drop + h); g.closePath();
        g.fillStyle = C[2]; g.fill(); g.lineWidth = 1; g.strokeStyle = PAL.line; g.stroke();
        g.strokeStyle = 'rgba(255,220,150,0.35)'; g.lineWidth = 0.5;
        g.beginPath(); g.moveTo(ex, y + drop + 1.6); g.lineTo(ox - 1, y + drop + 1.6); g.stroke();
        g.beginPath(); g.moveTo(ex, y + h); g.lineTo(ex, y + h + drop); g.lineTo(ex - side * fold, y + h); g.closePath();
        g.fillStyle = C[3]; g.fill(); g.lineWidth = 0.8; g.strokeStyle = PAL.line; g.stroke();
      }
      const gr = g.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, C[0]); gr.addColorStop(0.35, C[1]); gr.addColorStop(1, C[2]);
      g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x, y + 1, w, h * 0.18);
      g.strokeStyle = '#ffd36a'; g.lineWidth = 0.7;
      g.beginPath(); g.moveTo(x, y + 1.6); g.lineTo(x + w, y + 1.6); g.moveTo(x, y + h - 1.6); g.lineTo(x + w, y + h - 1.6); g.stroke();
      g.setLineDash([1.6, 1.4]); g.strokeStyle = 'rgba(255,240,200,0.45)'; g.lineWidth = 0.45;
      g.beginPath(); g.moveTo(x + 2, y + 3.1); g.lineTo(x + w - 2, y + 3.1); g.moveTo(x + 2, y + h - 3.1); g.lineTo(x + w - 2, y + h - 3.1); g.stroke();
      g.setLineDash([]);
      g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.strokeRect(x, y, w, h);
    });
    const a0 = c.globalAlpha; c.globalAlpha = a0 * a;
    c.drawImage(e.cv, cx - (CW / 2) * k, cy - h / 2 - M, CW * k, CH);
    c.globalAlpha = a0;
  }

  const menuHaloE = (w, h) => cached(`mhalo:${w}x${h}`, w + 88, h + 72, (g) => {
    const cw = w + 88, cy = 36 + h / 2 + 4;
    g.save(); g.translate(cw / 2, cy); g.scale(1, (h + 44) / (w + 70));
    let gr = g.createRadialGradient(0, 0, 0, 0, 0, (w + 70) / 2);
    gr.addColorStop(0, 'rgba(6,2,12,0.8)'); gr.addColorStop(0.62, 'rgba(6,2,12,0.55)'); gr.addColorStop(1, 'rgba(6,2,12,0)');
    g.fillStyle = gr; g.fillRect(-cw, -cw, cw * 2, cw * 2); g.restore();
    for (const [x, col] of [[44, '98,230,212'], [w + 44, '200,140,242']]) {
      gr = g.createRadialGradient(x, 38, 0, x, 38, 30);
      gr.addColorStop(0, `rgba(${col},0.32)`); gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr; g.fillRect(x - 30, 8, 60, 60);
    }
  });

  // ------------------------------------------------------------------ combo readout parts
  const COMBO_SZ = [0, 17, 20, 23];
  const COMBO_ST = [
    null,
    { f: 'h', fill: ['#fffbe0', '#ffd34a', '#ff9a1a'], ol: '#2c0f12', shine: true, olw: 1.9, sh: 1.5 },
    { f: 'h', fill: ['#fff4c0', '#ff9a2a', '#ff4a1a'], ol: '#2b0610', shine: true, olw: 2, sh: 1.6, glow: 'rgba(255,110,30,0.8)' },
    { f: 'h', fill: ['#ffffff', '#ffc040', '#ff1a46'], ol: '#2b0610', shine: true, olw: 2.1, sh: 1.7, glow: 'rgba(255,40,60,0.95)' },
  ];
  const COMBO_HOT = [null, '#ffd34a', '#ff8a2a', '#ff3a4a'];
  ST.comboLab = { f: 'h', fill: ['#fff3c4', '#ffcf5a'], ol: INK, sh: 0.8 };
  const comboGlowE = (tier) => cached(`cglow:${tier}`, 48, 48, (g) => {
    const col = ['', '255,200,70', '255,130,40', '255,60,70'][tier];
    const gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
    gr.addColorStop(0, `rgba(${col},0.95)`); gr.addColorStop(0.45, `rgba(${col},0.35)`); gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 48, 48);
  });
  // a pennant-shaped plaque: rounded at the screen edge, pointing into the arena
  const comboPlaqueE = (w, h, tier, flip) => cached(`cplq:${w}x${h}:${tier}:${flip ? 1 : 0}`, w + 8, h + 8, (g, cw, ch, s) => {
    const M = 4, r = 5, tip = h * 0.42;
    if (flip) { g.translate(cw, 0); g.scale(-1, 1); }
    const path = (i) => {
      const x = M + i, y = M + i, ww = w - i * 2, hh = h - i * 2, rr2 = Math.max(1, r - i);
      g.beginPath(); g.moveTo(x + rr2, y); g.lineTo(x + ww - tip, y); g.lineTo(x + ww, y + hh / 2); g.lineTo(x + ww - tip, y + hh);
      g.lineTo(x + rr2, y + hh); g.arcTo(x, y + hh, x, y + hh - rr2, rr2); g.lineTo(x, y + rr2); g.arcTo(x, y, x + rr2, y, rr2); g.closePath();
    };
    g.save(); g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 3 * s; g.shadowOffsetY = 1.2 * s;
    path(0); g.fillStyle = PAL.line; g.fill(); g.restore();
    const hot = COMBO_HOT[tier];
    path(0.5); g.fillStyle = mix(hot, '#000000', 0.25); g.fill();
    const face = [null, ['#3c2448', '#170b20'], ['#4a1c2c', '#1a0a14'], ['#5c1222', '#1e060c']][tier];
    const gr = g.createLinearGradient(0, M, 0, M + h);
    gr.addColorStop(0, face[0]); gr.addColorStop(1, face[1]);
    path(1.8); g.fillStyle = gr; g.fill();
    g.save(); path(1.8); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(M, M + 1.8, w, h * 0.3);
    g.restore();
    path(0.5); g.lineWidth = 1; g.strokeStyle = PAL.line; g.stroke();
    path(1.8); g.lineWidth = 0.6; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.stroke();
    g.strokeStyle = mix(hot, '#ffffff', 0.45); g.lineWidth = 0.5;
    g.beginPath(); g.moveTo(M + r, M + 0.9); g.lineTo(M + w - tip - 0.5, M + 0.9); g.stroke();
    // a crystal stud on the rounded end
    shard(g, M + 1.5, M + h * 0.62, -0.5, 7.5, 3, tier >= 3 ? PAL.purple : PAL.teal);
  });

  // ------------------------------------------------------------------ icons
  function imgIcon(name, h) {
    const im = G.IMG && G.IMG[name];
    if (!im || !im.width) return null;
    const w = Math.round((h * im.width / im.height) * 4) / 4;
    return cached(`img:${name}:${h}`, w, h, (g) => g.drawImage(im, 0, 0, w, h));
  }
  function heartPath(g) {
    g.beginPath(); g.moveTo(0, 9.3);
    g.bezierCurveTo(-5.6, 5.8, -5.6, 0.2, -2.7, 0.5); g.bezierCurveTo(-1.3, 0.7, -0.35, 1.7, 0, 2.6);
    g.bezierCurveTo(0.35, 1.7, 1.3, 0.7, 2.7, 0.5); g.bezierCurveTo(5.6, 0.2, 5.6, 5.8, 0, 9.3); g.closePath();
  }
  function stoneCap(g, x, y, w, h) {
    g.save(); g.translate(x, y); g.scale(w / 12, h / 7);
    g.beginPath(); g.moveTo(-6, 2.2); g.bezierCurveTo(-6.4, -2.4, -3, -4.6, 0.5, -4.4); g.bezierCurveTo(4.5, -4.2, 6.6, -1.6, 6, 2.2);
    g.bezierCurveTo(2.5, 3.1, -2.5, 3.1, -6, 2.2); g.closePath();
    const gr = g.createLinearGradient(0, -4.5, 0, 3); gr.addColorStop(0, '#b4b4bf'); gr.addColorStop(0.6, '#7c7c8a'); gr.addColorStop(1, '#55556a');
    g.fillStyle = gr; g.fill(); g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke();
    g.strokeStyle = 'rgba(40,30,50,0.7)'; g.lineWidth = 0.5;
    g.beginPath(); g.moveTo(-2, -3.2); g.lineTo(-1, -1.2); g.lineTo(-2.2, 0.6); g.moveTo(2.6, -2.8); g.lineTo(3.4, -0.8); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.ellipse(-2.4, -2.6, 2, 0.8, -0.3, 0, TAU); g.fill();
    g.restore();
  }
  function skullIcon(g, w, h, bone, eyes) {
    const cx = w / 2;
    g.beginPath(); g.arc(cx, h * 0.42, w * 0.42, Math.PI * 0.82, Math.PI * 2.18);
    g.lineTo(cx + w * 0.25, h * 0.95); g.lineTo(cx - w * 0.25, h * 0.95); g.closePath();
    g.lineWidth = 1; g.strokeStyle = PAL.line; g.stroke(); g.fillStyle = bone; g.fill();
    g.fillStyle = eyes;
    for (const dx of [-0.17, 0.17]) { g.beginPath(); g.ellipse(cx + w * dx, h * 0.46, w * 0.12, h * 0.13, 0, 0, TAU); g.fill(); }
    g.strokeStyle = PAL.line; g.lineWidth = 0.5;
    g.beginPath(); for (const dx of [-0.1, 0, 0.1]) { g.moveTo(cx + w * dx, h * 0.78); g.lineTo(cx + w * dx, h * 0.95); } g.stroke();
  }
  const PROC = {
    heart(g, w, h) {
      g.save(); g.translate(w / 2, 0.4); g.scale(h / 10.6, h / 10.6);
      heartPath(g); g.lineWidth = 1.9; g.strokeStyle = '#2a0818'; g.stroke();
      const gr = g.createLinearGradient(0, 0.5, 0, 9.3); gr.addColorStop(0, '#ffa0b6'); gr.addColorStop(0.45, '#ff4a70'); gr.addColorStop(1, '#c41e4c');
      heartPath(g); g.fillStyle = gr; g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.ellipse(-2.5, 2.5, 1.2, 0.8, -0.6, 0, TAU); g.fill();
      g.restore();
    },
    heartOff(g, w, h) {
      g.save(); g.translate(w / 2, 0.4); g.scale(h / 10.6, h / 10.6);
      heartPath(g); g.lineWidth = 1.9; g.strokeStyle = '#120818'; g.stroke(); g.fillStyle = '#3c2c4e'; g.fill();
      g.restore();
    },
    coin(g, w, h) {
      g.beginPath(); g.arc(w / 2, h / 2, h / 2 - 0.6, 0, TAU); g.fillStyle = '#f2b52a'; g.fill(); g.lineWidth = 1; g.strokeStyle = PAL.line; g.stroke();
      g.beginPath(); g.arc(w / 2, h / 2, h / 2 - 2, 0, TAU); g.strokeStyle = '#fff0a0'; g.lineWidth = 0.6; g.stroke();
    },
    quake(g, w, h) {
      g.fillStyle = '#6a6288'; rr(g, 0.6, 0.6, w - 1.2, h - 1.2, 1.5); g.fill(); g.lineWidth = 1; g.strokeStyle = PAL.line; g.stroke();
      g.strokeStyle = '#ffb347'; g.lineWidth = 1; g.beginPath(); g.arc(w / 2, h / 2, h * 0.22, 0, 5); g.stroke();
    },
    spring(g, w, h) {
      // a coil (stacked rings) under a stone cap, with lift lines
      const cx = w / 2;
      for (let i = 3; i >= 0; i--) {
        const y = h * (0.9 - i * 0.13);
        g.lineWidth = 2.2; g.strokeStyle = PAL.line; g.beginPath(); g.ellipse(cx, y, w * 0.26, h * 0.07, 0, 0, TAU); g.stroke();
        g.lineWidth = 1; g.strokeStyle = i % 2 ? '#ffe27a' : '#f0a02a'; g.beginPath(); g.ellipse(cx, y, w * 0.26, h * 0.07, 0, 0, TAU); g.stroke();
      }
      stoneCap(g, cx, h * 0.3, w * 0.95, h * 0.48);
      g.strokeStyle = '#fff3c4'; g.lineWidth = 0.8; g.lineCap = 'round';
      g.beginPath(); g.moveTo(w * 0.1, h * 0.12); g.lineTo(w * 0.1, h * 0.3); g.moveTo(w * 0.9, h * 0.12); g.lineTo(w * 0.9, h * 0.3); g.stroke();
    },
    // SWIFT FEET: a winged boot (side view, toe right) with speed streaks
    boot(g, w, h) {
      g.lineJoin = 'round'; g.lineCap = 'round';
      // speed streaks behind the heel
      for (const [y, x0, x1] of [[0.6, 0.02, 0.2], [0.71, 0.07, 0.24], [0.82, 0.0, 0.22]]) {
        g.beginPath(); g.moveTo(w * x0, h * y); g.lineTo(w * x1, h * y);
        g.lineWidth = 1.9; g.strokeStyle = PAL.line; g.stroke(); g.lineWidth = 0.8; g.strokeStyle = '#bff4ff'; g.stroke();
      }
      const body = () => {
        g.beginPath();
        g.moveTo(w * 0.33, h * 0.1); g.lineTo(w * 0.63, h * 0.1); g.lineTo(w * 0.63, h * 0.48);
        g.quadraticCurveTo(w * 0.69, h * 0.55, w * 0.83, h * 0.58);
        g.quadraticCurveTo(w * 0.98, h * 0.62, w * 0.97, h * 0.8);
        g.lineTo(w * 0.29, h * 0.8); g.lineTo(w * 0.29, h * 0.6);
        g.quadraticCurveTo(w * 0.3, h * 0.36, w * 0.33, h * 0.1); g.closePath();
      };
      body(); g.lineWidth = 1.7; g.strokeStyle = PAL.line; g.stroke();
      let gr = g.createLinearGradient(0, h * 0.1, 0, h * 0.8);
      gr.addColorStop(0, '#ffb070'); gr.addColorStop(0.5, '#e8582c'); gr.addColorStop(1, '#a8301e');
      g.fillStyle = gr; g.fill();
      g.save(); body(); g.clip();
      g.fillStyle = 'rgba(255,255,255,0.32)'; g.fillRect(w * 0.33, h * 0.14, w * 0.05, h * 0.5);
      g.fillStyle = 'rgba(60,10,0,0.3)'; g.fillRect(w * 0.29, h * 0.68, w * 0.7, h * 0.12);
      g.restore();
      // sole and heel
      rr(g, w * 0.27, h * 0.78, w * 0.72, h * 0.12, h * 0.05); g.fillStyle = '#4a2a28'; g.fill(); g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(w * 0.31, h * 0.795, w * 0.62, h * 0.025);
      // gold cuff and laces
      rr(g, w * 0.3, h * 0.05, w * 0.36, h * 0.13, h * 0.04); g.fillStyle = '#ffc83a'; g.fill(); g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke();
      g.fillStyle = '#fff3c0'; g.fillRect(w * 0.33, h * 0.075, w * 0.3, h * 0.025);
      g.strokeStyle = '#fff3c4'; g.lineWidth = 0.7;
      g.beginPath();
      for (const y of [0.3, 0.42]) { g.moveTo(w * 0.55, h * y); g.lineTo(w * 0.64, h * (y + 0.07)); g.moveTo(w * 0.64, h * y); g.lineTo(w * 0.55, h * (y + 0.07)); }
      g.stroke();
      // the wing: three feathers sweeping back and up from the ankle
      const F = [[0.36, 0.42, 0.0, 0.16, 0.13], [0.36, 0.34, 0.03, 0.0, 0.12], [0.38, 0.27, 0.15, -0.04, 0.1]];
      for (let pass = 0; pass < 2; pass++) {
        for (const [bx, by, tx, ty, wd] of F) {
          const mx = (bx + tx) / 2, my = (by + ty) / 2, nx = -(ty - by), ny = tx - bx, nl = Math.hypot(nx, ny) || 1;
          const ox = (nx / nl) * wd, oy = (ny / nl) * wd;
          g.beginPath(); g.moveTo(w * bx, h * by);
          g.quadraticCurveTo(w * (mx + ox), h * (my + oy), w * tx, h * ty);
          g.quadraticCurveTo(w * (mx - ox * 0.35), h * (my - oy * 0.35), w * bx, h * by); g.closePath();
          if (pass === 0) { g.lineWidth = 1.9; g.strokeStyle = PAL.line; g.stroke(); } else {
            gr = g.createLinearGradient(w * bx, h * by, w * tx, h * ty);
            gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#bfe4ff');
            g.fillStyle = gr; g.fill();
            g.beginPath(); g.moveTo(w * bx, h * by); g.lineTo(w * (mx + ox * 0.3), h * (my + oy * 0.3));
            g.lineWidth = 0.5; g.strokeStyle = '#7aa8d8'; g.stroke();
          }
        }
      }
      g.beginPath(); g.arc(w * 0.37, h * 0.36, h * 0.06, 0, TAU); g.fillStyle = '#ffd34a'; g.fill(); g.lineWidth = 0.8; g.strokeStyle = PAL.line; g.stroke();
    },
    lock(g, w, h) {
      g.beginPath(); g.arc(w / 2, h * 0.42, w * 0.26, Math.PI, 0); g.lineWidth = 2.6; g.strokeStyle = PAL.line; g.stroke();
      g.lineWidth = 1.2; g.strokeStyle = '#c8c4dc'; g.stroke();
      rr(g, w * 0.12, h * 0.42, w * 0.76, h * 0.52, 1.2); g.fillStyle = '#ffb347'; g.fill(); g.lineWidth = 1; g.strokeStyle = PAL.line; g.stroke();
      g.fillStyle = PAL.line; g.fillRect(w / 2 - 0.5, h * 0.58, 1, h * 0.2);
    },
    heavy(g, w, h) {
      stoneCap(g, w / 2, h * 0.5, w * 1.02, h * 0.62);
      g.fillStyle = '#ffb347'; g.strokeStyle = PAL.line; g.lineWidth = 0.8;
      for (const dx of [-0.32, 0.32]) {
        g.beginPath(); g.moveTo(w * (0.5 + dx) - 1.6, h * 0.8); g.lineTo(w * (0.5 + dx) + 1.6, h * 0.8); g.lineTo(w * (0.5 + dx), h * 0.99); g.closePath(); g.fill(); g.stroke();
      }
    },
    arrow(g, w, h) {
      g.beginPath(); g.moveTo(w * 0.08, h * 0.36); g.lineTo(w * 0.5, h * 0.36); g.lineTo(w * 0.5, h * 0.12); g.lineTo(w * 0.94, h * 0.5);
      g.lineTo(w * 0.5, h * 0.88); g.lineTo(w * 0.5, h * 0.64); g.lineTo(w * 0.08, h * 0.64); g.closePath();
      g.lineWidth = 1.6; g.strokeStyle = PAL.line; g.stroke();
      const gr = g.createLinearGradient(0, h * 0.12, 0, h * 0.88); gr.addColorStop(0, '#c6ffb0'); gr.addColorStop(0.5, '#56d46a'); gr.addColorStop(1, '#1f9a4a');
      g.fillStyle = gr; g.fill();
    },
    crown(g, w, h) {
      g.beginPath(); g.moveTo(w * 0.1, h * 0.85); g.lineTo(w * 0.04, h * 0.25); g.lineTo(w * 0.3, h * 0.5); g.lineTo(w * 0.5, h * 0.1);
      g.lineTo(w * 0.7, h * 0.5); g.lineTo(w * 0.96, h * 0.25); g.lineTo(w * 0.9, h * 0.85); g.closePath();
      g.lineWidth = 1.3; g.strokeStyle = PAL.line; g.stroke();
      const gr = g.createLinearGradient(0, h * 0.1, 0, h * 0.85); gr.addColorStop(0, '#fff3b0'); gr.addColorStop(0.6, '#ffc83a'); gr.addColorStop(1, '#d08a1a');
      g.fillStyle = gr; g.fill();
      g.fillStyle = '#62e6d4'; g.beginPath(); g.arc(w * 0.5, h * 0.62, h * 0.11, 0, TAU); g.fill();
    },
    trophy(g, w, h) {
      g.lineJoin = 'round';
      const cx = w / 2;
      // plinth and stem
      rr(g, cx - w * 0.3, h * 0.84, w * 0.6, h * 0.15, 1); g.fillStyle = '#5a3a2a'; g.fill(); g.lineWidth = 1; g.strokeStyle = PAL.line; g.stroke();
      g.beginPath(); g.moveTo(cx - w * 0.08, h * 0.58); g.lineTo(cx + w * 0.08, h * 0.58); g.lineTo(cx + w * 0.17, h * 0.85); g.lineTo(cx - w * 0.17, h * 0.85); g.closePath();
      g.fillStyle = '#d8901e'; g.fill(); g.stroke();
      // handles
      for (const sd of [-1, 1]) {
        g.beginPath(); g.ellipse(cx + sd * w * 0.36, h * 0.3, w * 0.14, h * 0.13, 0, 0, TAU);
        g.lineWidth = 2.6; g.strokeStyle = PAL.line; g.stroke(); g.lineWidth = 1.2; g.strokeStyle = '#ffc83a'; g.stroke();
      }
      // the bowl
      g.beginPath(); g.moveTo(cx - w * 0.34, h * 0.06); g.lineTo(cx + w * 0.34, h * 0.06);
      g.quadraticCurveTo(cx + w * 0.33, h * 0.58, cx, h * 0.62); g.quadraticCurveTo(cx - w * 0.33, h * 0.58, cx - w * 0.34, h * 0.06); g.closePath();
      const gr = g.createLinearGradient(cx - w * 0.34, 0, cx + w * 0.34, 0);
      gr.addColorStop(0, '#fff4c0'); gr.addColorStop(0.35, '#ffd34a'); gr.addColorStop(1, '#c8761a');
      g.fillStyle = gr; g.fill(); g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke();
      g.fillStyle = '#7a4a10'; rr(g, cx - w * 0.3, h * 0.05, w * 0.6, h * 0.06, 0.5); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(cx - w * 0.22, h * 0.14, w * 0.06, h * 0.3);
      // a crystal star on the bowl
      g.save(); g.translate(cx, h * 0.31);
      g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU - Math.PI / 2, r = i % 2 ? w * 0.06 : w * 0.15; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath();
      g.fillStyle = '#62e6d4'; g.fill(); g.lineWidth = 0.7; g.strokeStyle = PAL.line; g.stroke();
      g.restore();
    },
    hourglass(g, w, h) {
      g.beginPath(); g.moveTo(w * 0.15, h * 0.08); g.lineTo(w * 0.85, h * 0.08); g.lineTo(w * 0.55, h * 0.5); g.lineTo(w * 0.85, h * 0.92);
      g.lineTo(w * 0.15, h * 0.92); g.lineTo(w * 0.45, h * 0.5); g.closePath();
      g.fillStyle = 'rgba(200,230,255,0.35)'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = PAL.line; g.stroke();
      g.fillStyle = '#ffd34a';
      g.beginPath(); g.moveTo(w * 0.3, h * 0.25); g.lineTo(w * 0.7, h * 0.25); g.lineTo(w * 0.5, h * 0.48); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(w * 0.22, h * 0.88); g.lineTo(w * 0.78, h * 0.88); g.lineTo(w * 0.5, h * 0.66); g.closePath(); g.fill();
      g.fillStyle = '#8a5a2a'; g.fillRect(w * 0.08, 0, w * 0.84, h * 0.1); g.fillRect(w * 0.08, h * 0.9, w * 0.84, h * 0.1);
    },
    star(g, w, h) {
      const cx = w / 2, cy = h / 2, R = h / 2, r = h * 0.17;
      g.beginPath();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU - Math.PI / 2, rad = i % 2 ? r : R; g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); }
      g.closePath(); g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke();
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#ffd34a'); gr.addColorStop(1, '#ff7a1a');
      g.fillStyle = gr; g.fill();
    },
    flag(g, w, h) {
      g.fillStyle = '#5a3a24'; g.fillRect(w * 0.16, h * 0.05, w * 0.12, h * 0.92);
      g.strokeStyle = PAL.line; g.lineWidth = 0.7; g.strokeRect(w * 0.16, h * 0.05, w * 0.12, h * 0.92);
      g.beginPath(); g.moveTo(w * 0.28, h * 0.08); g.lineTo(w * 0.95, h * 0.28); g.lineTo(w * 0.28, h * 0.5); g.closePath();
      g.fillStyle = '#62e6d4'; g.fill(); g.lineWidth = 1; g.stroke();
    },
    pipOn(g, w, h) {
      g.beginPath(); g.moveTo(w / 2, 0.5); g.lineTo(w - 0.5, h / 2); g.lineTo(w / 2, h - 0.5); g.lineTo(0.5, h / 2); g.closePath();
      g.lineWidth = 1; g.strokeStyle = PAL.line; g.stroke();
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fff3c0'); gr.addColorStop(0.5, '#ffb347'); gr.addColorStop(1, '#e06a1a');
      g.fillStyle = gr; g.fill();
    },
    pipOff(g, w, h) {
      g.beginPath(); g.moveTo(w / 2, 0.5); g.lineTo(w - 0.5, h / 2); g.lineTo(w / 2, h - 0.5); g.lineTo(0.5, h / 2); g.closePath();
      g.lineWidth = 1; g.strokeStyle = PAL.line; g.stroke(); g.fillStyle = '#3a2d4c'; g.fill();
    },
    pipHollow(g, w, h) {
      g.beginPath(); g.moveTo(w / 2, 0.7); g.lineTo(w - 0.7, h / 2); g.lineTo(w / 2, h - 0.7); g.lineTo(0.7, h / 2); g.closePath();
      g.lineWidth = 1.5; g.strokeStyle = PAL.line; g.stroke(); g.fillStyle = 'rgba(16,6,26,0.85)'; g.fill();
      g.lineWidth = 0.6; g.strokeStyle = '#ffd98a'; g.stroke();
    },
    // crack pips: an elongated hexagonal crystal, filled gold (cracked) or hollow with a bright
    // gold outline (still to crack) so an empty meter reads on any background
    crackOn(g, w, h) {
      const P = crystalPts(w, h);
      polyPath(g, P); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 2.4; g.strokeStyle = PAL.line; g.stroke();
      const gr = g.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, '#fffbe0'); gr.addColorStop(0.45, '#ffd34a'); gr.addColorStop(1, '#d8801a');
      g.fillStyle = gr; g.fill();
      // facets: a lit upper-left plane and a bright glint
      polyPath(g, [P[0], [w / 2, h / 2], P[3]]); g.closePath(); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fill();
      g.fillStyle = '#ffffff'; g.fillRect(w / 2 - w * 0.12, h * 0.3, w * 0.08, h * 0.2);
    },
    crackOff(g, w, h) {
      const P = crystalPts(w, h);
      g.lineJoin = 'round';
      polyPath(g, P); g.closePath(); g.lineWidth = 2.6; g.strokeStyle = PAL.line; g.stroke();
      g.fillStyle = 'rgba(16,6,26,0.82)'; g.fill();
      polyPath(g, P); g.closePath(); g.lineWidth = 1.05; g.strokeStyle = '#ffe2a0'; g.stroke();
      g.fillStyle = 'rgba(255,226,160,0.55)'; g.fillRect(w / 2 - 0.45, h * 0.38, 0.9, h * 0.24);
    },
    flame(g, w, h) {
      g.beginPath(); g.moveTo(w / 2, 0.4);
      g.bezierCurveTo(w * 0.95, h * 0.35, w * 0.98, h * 0.75, w / 2, h - 0.5);
      g.bezierCurveTo(w * 0.02, h * 0.75, w * 0.05, h * 0.45, w * 0.3, h * 0.28);
      g.bezierCurveTo(w * 0.32, h * 0.45, w * 0.4, h * 0.5, w * 0.45, h * 0.42);
      g.bezierCurveTo(w * 0.42, h * 0.25, w * 0.45, h * 0.12, w / 2, 0.4); g.closePath();
      g.lineWidth = 1; g.strokeStyle = PAL.line; g.stroke();
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ffe27a'); gr.addColorStop(0.5, '#ff7a2a'); gr.addColorStop(1, '#d42a2a');
      g.fillStyle = gr; g.fill();
      g.beginPath(); g.ellipse(w / 2, h * 0.72, w * 0.16, h * 0.18, 0, 0, TAU); g.fillStyle = '#fff3c4'; g.fill();
    },
    // threat-card chips
    skull(g, w, h) { skullIcon(g, w, h, '#f4ead8', '#d8203c'); },
    skullOff(g, w, h) { skullIcon(g, w, h, '#4a3e5c', '#241a30'); },
    bonk(g, w, h) {
      g.fillStyle = '#8f84a8'; rr(g, w * 0.08, 0.6, w * 0.84, h * 0.2, 1); g.fill(); g.lineWidth = 0.9; g.strokeStyle = PAL.line; g.stroke();
      g.strokeStyle = '#fff3c4'; g.lineWidth = 0.7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(w * 0.2, h * 0.36); g.lineTo(w * 0.08, h * 0.46); g.moveTo(w * 0.8, h * 0.36); g.lineTo(w * 0.92, h * 0.46); g.stroke();
      g.beginPath(); g.moveTo(w / 2, h * 0.27); g.lineTo(w * 0.84, h * 0.62); g.lineTo(w * 0.62, h * 0.62); g.lineTo(w * 0.62, h * 0.97);
      g.lineTo(w * 0.38, h * 0.97); g.lineTo(w * 0.38, h * 0.62); g.lineTo(w * 0.16, h * 0.62); g.closePath();
      g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke();
      const gr = g.createLinearGradient(0, h * 0.27, 0, h); gr.addColorStop(0, '#fff3b0'); gr.addColorStop(1, '#f09a1a');
      g.fillStyle = gr; g.fill();
    },
    dive(g, w, h) {
      g.setLineDash([1.2, 1]); g.strokeStyle = '#ff9a8a'; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(w / 2, 0.5); g.lineTo(w / 2, h * 0.3); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.moveTo(w / 2, h * 0.97); g.lineTo(w * 0.86, h * 0.58); g.lineTo(w * 0.63, h * 0.58); g.lineTo(w * 0.63, h * 0.3);
      g.lineTo(w * 0.37, h * 0.3); g.lineTo(w * 0.37, h * 0.58); g.lineTo(w * 0.14, h * 0.58); g.closePath();
      g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke(); g.fillStyle = '#ff5a4a'; g.fill();
    },
    wing(g, w, h) {
      g.beginPath(); g.moveTo(w * 0.1, h * 0.85);
      g.bezierCurveTo(w * 0.05, h * 0.3, w * 0.5, h * 0.05, w * 0.95, h * 0.1);
      g.bezierCurveTo(w * 0.85, h * 0.32, w * 0.8, h * 0.38, w * 0.68, h * 0.42);
      g.bezierCurveTo(w * 0.72, h * 0.55, w * 0.62, h * 0.62, w * 0.5, h * 0.64);
      g.bezierCurveTo(w * 0.5, h * 0.78, w * 0.36, h * 0.86, w * 0.1, h * 0.85); g.closePath();
      g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke(); g.fillStyle = '#eef4ff'; g.fill();
      g.strokeStyle = '#9ab0d8'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(w * 0.2, h * 0.74); g.lineTo(w * 0.62, h * 0.3); g.stroke();
    },
    spike(g, w, h) {
      g.beginPath(); g.moveTo(w * 0.04, h * 0.95);
      for (let i = 0; i < 3; i++) { g.lineTo(w * (0.18 + i * 0.32), h * 0.08); g.lineTo(w * (0.34 + i * 0.32), h * 0.95); }
      g.closePath(); g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke();
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f4dcff'); gr.addColorStop(1, '#8a4bc8'); g.fillStyle = gr; g.fill();
    },
    flake(g, w, h) {
      g.save(); g.translate(w / 2, h / 2); g.lineCap = 'round';
      for (const [lw, col] of [[2.4, PAL.line], [1.1, '#bff4ff']]) {
        g.lineWidth = lw; g.strokeStyle = col; g.beginPath();
        for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI + Math.PI / 2; g.moveTo(Math.cos(a) * h * 0.44, Math.sin(a) * h * 0.44); g.lineTo(-Math.cos(a) * h * 0.44, -Math.sin(a) * h * 0.44); }
        g.stroke();
      }
      g.restore();
    },
    split(g, w, h) {
      for (const [bx, r] of [[w * 0.3, h * 0.3], [w * 0.74, h * 0.22]]) {
        g.beginPath(); g.arc(bx, h * 0.92 - r, r, Math.PI, 0); g.lineTo(bx + r, h * 0.92); g.lineTo(bx - r, h * 0.92); g.closePath();
        g.lineWidth = 1; g.strokeStyle = PAL.line; g.stroke(); g.fillStyle = '#7de0b8'; g.fill();
        g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(bx - r * 0.5, h * 0.92 - r * 1.4, r * 0.4, r * 0.3);
      }
      g.strokeStyle = '#fff3c4'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(w * 0.52, h * 0.1); g.lineTo(w * 0.48, h * 0.35); g.lineTo(w * 0.55, h * 0.45); g.stroke();
    },
    dig(g, w, h) {
      g.beginPath(); g.ellipse(w / 2, h * 0.92, w * 0.46, h * 0.5, 0, Math.PI, 0); g.closePath();
      g.lineWidth = 1; g.strokeStyle = PAL.line; g.stroke(); g.fillStyle = '#9a6a3a'; g.fill();
      g.beginPath(); g.ellipse(w / 2, h * 0.86, w * 0.2, h * 0.14, 0, 0, TAU); g.fillStyle = '#1a0c08'; g.fill();
      g.fillStyle = '#c89a5a'; g.fillRect(w * 0.2, h * 0.6, 1.2, 0.9); g.fillRect(w * 0.7, h * 0.55, 1, 0.8);
    },
    eye(g, w, h) {
      g.beginPath(); g.moveTo(w * 0.04, h / 2); g.quadraticCurveTo(w / 2, -h * 0.05, w * 0.96, h / 2); g.quadraticCurveTo(w / 2, h * 1.05, w * 0.04, h / 2); g.closePath();
      g.lineWidth = 1.1; g.strokeStyle = PAL.line; g.stroke(); g.fillStyle = '#fff6e8'; g.fill();
      g.beginPath(); g.arc(w / 2, h / 2, h * 0.24, 0, TAU); g.fillStyle = '#2a1838'; g.fill();
      g.fillStyle = '#fff'; g.fillRect(w / 2 - h * 0.12, h / 2 - h * 0.14, h * 0.1, h * 0.1);
    },
  };
  const picon = (name, h, w = h) => cached(`pi:${name}:${w}x${h}`, w, h, (g, cw, ch) => PROC[name](g, cw, ch));
  const ICON_W = { boot: 1.25, lock: 0.8, flame: 0.78, spring: 1.15, heavy: 1.15, arrow: 1.15, crown: 1.15, hourglass: 0.8, flag: 0.8, wing: 1.25, dig: 1.25, eye: 1.35, split: 1.3, skull: 0.9, skullOff: 0.9, spike: 1.2 };
  // draw an icon with its vertical centre at y; returns its width
  function icon(c, name, x, y, h, align, alpha) {
    let e;
    if (name === 'coin') e = imgIcon('coin', h) || picon('coin', h);
    else if (name === 'quake') e = imgIcon('quake', h) || picon('quake', h, h * 0.9);
    else if (name === 'bubble' || name === 'gem_swift' || name === 'gem_mega' || name === 'gem_quake' || name === 'grub') e = imgIcon(name, h) || picon('star', h);
    else e = picon(name, h, h * (ICON_W[name] || 1));
    const lx = align === 'center' ? x - e.w / 2 : align === 'right' ? x - e.w : x;
    const a0 = c.globalAlpha;
    if (alpha != null) c.globalAlpha = a0 * alpha;
    blit(c, e, lx, y - e.h / 2);
    c.globalAlpha = a0;
    return e.w;
  }
  // hero portrait medallion (also the menu/shop cursor)
  function medallion(c, idx, cx, cy, r, grey) {
    const key = `p${idx + 1}_idle1`;
    const im = G.IMG && (G.IMG[key] || G.IMG[`p${idx + 1}_idle`]);
    const pal = (G.Art.playerPalette || [])[idx] || { body: '#e8a33d', dark: '#a8621c', light: '#ffd27a' };
    const D = r * 2 + 2;
    const e = cached(`med:${idx}:${r}:${grey ? 1 : 0}:${im ? 1 : 0}`, D, D, (g) => {
      const x = D / 2, y = D / 2;
      const gr = g.createRadialGradient(x, y - r * 0.3, 0, x, y, r);
      gr.addColorStop(0, mix(pal.light, '#ffffff', 0.2)); gr.addColorStop(1, pal.dark);
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = gr; g.fill();
      g.save(); g.beginPath(); g.arc(x, y, r - 0.8, 0, TAU); g.clip();
      if (im) {
        const sw = im.width, shh = im.height * 0.53, dw = r * 2.15, dh = dw * shh / sw;
        g.drawImage(im, 0, 0, sw, shh, x - dw / 2, y - r * 1.02, dw, dh);
      } else {
        g.fillStyle = pal.body; g.beginPath(); g.arc(x, y + r * 0.2, r * 0.7, 0, TAU); g.fill();
        g.fillStyle = '#9aa0b8'; g.beginPath(); g.ellipse(x, y - r * 0.35, r * 0.8, r * 0.38, 0, 0, TAU); g.fill();
      }
      if (grey) { g.globalCompositeOperation = 'saturation'; g.fillStyle = '#808080'; g.fillRect(0, 0, D, D); g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(10,5,20,0.35)'; g.fillRect(0, 0, D, D); }
      g.restore();
      g.lineWidth = Math.max(1, r * 0.2); g.strokeStyle = PAL.line; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
      g.lineWidth = Math.max(0.5, r * 0.09); g.strokeStyle = grey ? '#6a6080' : '#ffd36a'; g.beginPath(); g.arc(x, y, r - Math.max(0.6, r * 0.14), 0, TAU); g.stroke();
    });
    blit(c, e, cx - D / 2, cy - D / 2);
  }
  function keycap(c, k, x, y, align) {
    const w = Math.max(8, Math.round(tw(k, 6, ST.key) + 5)), h = 9;
    const e = cached(`key:${k}:${w}`, w, h + 1, (g) => {
      g.fillStyle = '#2a1c3a'; rr(g, 0.5, 1.5, w - 1, h - 1, 2); g.fill();
      const gr = g.createLinearGradient(0, 0.5, 0, h - 1); gr.addColorStop(0, '#fbf6ff'); gr.addColorStop(1, '#cbbfe0');
      g.fillStyle = gr; rr(g, 0.5, 0.5, w - 1, h - 1.6, 2); g.fill();
      g.lineWidth = 0.7; g.strokeStyle = '#120818'; rr(g, 0.5, 0.5, w - 1, h, 2); g.stroke();
    });
    const lx = align === 'right' ? x - w : x;
    blit(c, e, lx, y - h / 2);
    T(c, k, lx + w / 2, y - 0.4, 6, ST.key, 'center');
    return w;
  }
  function sparkle(c, x, y, r, a, col = '#fff6d0') {
    if (a <= 0.02 || r <= 0.1) return;
    const e = cached(`spk:${col}`, 12, 12, (g) => {
      const gr = g.createRadialGradient(6, 6, 0, 6, 6, 6); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.3, col); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath();
      for (let i = 0; i < 8; i++) { const an = (i / 8) * TAU, rad = i % 2 ? 1 : 6; g.lineTo(6 + Math.cos(an) * rad, 6 + Math.sin(an) * rad); }
      g.closePath(); g.fill();
    });
    const a0 = c.globalAlpha; c.globalAlpha = a0 * clamp(a, 0, 1);
    c.drawImage(e.cv, x - r, y - r, r * 2, r * 2);
    c.globalAlpha = a0;
  }
  function divider(c, cx, y, w) {
    c.fillStyle = 'rgba(6,2,12,0.75)'; c.fillRect(cx - w / 2, y, w, 0.75);
    c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(cx - w / 2, y + 0.75, w, 0.5);
    icon(c, 'pipOn', cx, y + 0.5, 4);
  }
  // pulsing alpha for prompts (never fully off, so a still frame always shows it)
  const pulse = (t, lo = 0.55) => lo + (1 - lo) * (0.5 + 0.5 * Math.sin(t * 5));

  // ------------------------------------------------------------------ run tracking (fallbacks)
  // Builder-side data (game.stats etc.) wins when present; these keep the end screens honest otherwise.
  const trk = { runHi: 0, kicks: 0, best: 1, glim: 0, waves: 0, t0: 0, tEnd: null, slain: false, flawless: false, koAt: null, phaseAt: null, phaseN: 2, combo: [{ n: 0, t: -9 }, { n: 0, t: -9 }] };
  const resetRun = () => Object.assign(trk, { runHi: G.Game ? G.Game.hiscore : 0, kicks: 0, best: 1, glim: 0, waves: 0, t0: G.Game ? G.Game.t : 0, tEnd: null, slain: false, koAt: null, phaseAt: null });
  G.on('waveStart', (d) => {
    if (!d.wave && !d.loop) resetRun();
    trk.slain = false; trk.koAt = null; trk.flawless = false; trk.phaseAt = null;
  });
  G.on('qaReset', resetRun);
  G.on('kick', (d) => {
    trk.kicks++;
    trk.best = Math.max(trk.best, d.mult || 1);
    const i = d.player && d.player.idx ? 1 : 0;
    trk.combo[i] = { n: d.combo || 1, t: G.Game.t };
  });
  G.on('collect', (d) => { if (d.pickup && d.pickup.kind === 'coin') trk.glim++; });
  G.on('waveClear', (d) => { trk.waves++; trk.flawless = !!d.flawless; });
  const ko = () => { trk.slain = true; if (trk.koAt == null) trk.koAt = G.Game.t; };
  G.on('knockout', ko);
  G.on('bossDie', ko);
  G.on('bossDead', () => { trk.slain = true; });
  G.on('bossPhase', (d) => { trk.phaseAt = G.Game.t; trk.phaseN = d.phase || (d.boss && d.boss.phase) || 2; });
  G.on('victory', () => { trk.tEnd = G.Game.t; });
  G.on('gameOver', () => { trk.tEnd = G.Game.t; });

  function runInfo() {
    const g = G.Game, s = g.stats || {};
    const prev = g.prevHi != null ? g.prevHi : trk.runHi;
    const newBest = g.newBest != null ? !!g.newBest : g.teamScore > prev && g.teamScore > 0;
    const time = s.time != null ? s.time : (trk.tEnd != null ? trk.tEnd : g.t) - trk.t0;
    return {
      newBest,
      best: Math.max(g.hiscore || 0, g.teamScore),
      kicks: s.kills != null ? s.kills : s.kicks != null ? s.kicks : trk.kicks,
      bestMult: Math.max(trk.best, s.bestCombo || 0),
      glim: s.glimmers != null ? s.glimmers : trk.glim,
      waves: Math.max(s.wavesCleared || 0, trk.waves),
      time: Math.max(0, time),
    };
  }
  const fmtTime = (sec) => { sec = Math.floor(sec); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

  // floater styles keyed by colour
  const fstyle = {};
  const floatStyle = (col, big) => {
    const k = col + (big ? '!' : '');
    return fstyle[k] || (fstyle[k] = { f: 'h', fill: [mix(col, '#ffffff', 0.55), col, mix(col, '#000000', 0.18)], ol: '#1f0a1c', shine: true, glow: big ? 'rgba(255,190,80,0.6)' : null });
  };
  const MULT = { 1: 0, 2: 1, 4: 2, 8: 3 };
  // chain links escalate: each tier is >= 1.25x the size of the one before and hotter in hue
  const SCORE_ST = [
    { f: 'h', fill: ['#ffffff', '#fff6e4', '#e9dcc6'], ol: '#1f0a1c' },
    { f: 'h', fill: ['#fff7c8', '#ffc83a', '#ff8a1a'], ol: '#2b0a12', shine: true, glow: 'rgba(255,170,40,0.55)' },
    { f: 'h', fill: ['#fff2b8', '#ff8f2a', '#ff3a22'], ol: '#2b0610', shine: true, glow: 'rgba(255,100,30,0.8)' },
    { f: 'h', fill: ['#ffffff', '#ffb52a', '#ff1a46'], ol: '#2b0610', shine: true, glow: 'rgba(255,50,70,0.95)' },
  ];
  const TAG_ST = [
    SCORE_ST[0],
    { f: 'h', fill: ['#ffe9b0', '#ff9a2a', '#ff5a1a'], ol: '#2b0610', shine: true },
    { f: 'h', fill: ['#ffd6b0', '#ff5a3a', '#e01a3a'], ol: '#2b0610', shine: true },
    { f: 'h', fill: ['#ffffff', '#ff6a6a', '#e0103a'], ol: '#2b0610', shine: true, glow: 'rgba(255,40,80,0.8)' },
  ];
  const SCORE_SZ = [8.5, 11, 14, 17.5];
  const WORD_SZ = 9, WORD_BIG = 10.5;
  // a dark rounded tag behind word floaters so they read over bricks, moss and critters
  function pillE(w, h, col) {
    w = Math.round(w); h = Math.round(h);
    const M = 3;
    return cached(`pill:${w}x${h}:${col}`, w + M * 2, h + M * 2, (g, cw, ch, s) => {
      const r = h / 2;
      g.save(); g.shadowColor = 'rgba(0,0,0,0.65)'; g.shadowBlur = 2.2 * s; g.shadowOffsetY = 0.9 * s;
      g.fillStyle = 'rgba(20,8,28,0.9)'; rr(g, M, M, w, h, r); g.fill(); g.restore();
      g.lineWidth = 1; g.strokeStyle = '#0a0410'; rr(g, M + 0.5, M + 0.5, w - 1, h - 1, r - 0.5); g.stroke();
      g.lineWidth = 0.75; g.strokeStyle = col; g.globalAlpha = 0.85; rr(g, M + 1.4, M + 1.4, w - 2.8, h - 2.8, r - 1.4); g.stroke();
      g.globalAlpha = 1; g.fillStyle = 'rgba(255,255,255,0.09)'; rr(g, M + 2.5, M + 1.8, w - 5, h * 0.34, r * 0.5); g.fill();
      // little crystal studs at the ends
      for (const sx of [M + 2.6, M + w - 2.6]) {
        g.beginPath(); g.moveTo(sx, M + h / 2 - 2); g.lineTo(sx + 1.4, M + h / 2); g.lineTo(sx, M + h / 2 + 2); g.lineTo(sx - 1.4, M + h / 2); g.closePath();
        g.fillStyle = col; g.fill();
      }
    });
  }

  // settled size of a floater (pk = 1), relative to its anchor (x = centre, y = capital centre)
  function fMeasure(f) {
    if (f.kind === 'score') {
      const tier = f.tier;
      f.size = SCORE_SZ[tier] + (f.big ? 3 : 0);
      f.st = f.big ? SCORE_ST[2] : tier === 0 && f.col !== '#ffffff' ? floatStyle(f.col) : SCORE_ST[tier];
      f.tagStr = f.tag ? (f.big ? f.tag : `x${f.mult}`) : null;
      f.tsz = f.big ? 8 : f.size * 0.82;
      f.tst = f.big ? ST.gold : TAG_ST[Math.max(1, tier)];
      f.nw = tw(f.num, f.size, f.st);
      f.tgw = f.tagStr && !f.big ? tw(f.tagStr, f.tsz, f.tst) + 1.5 : 0;
      f.w = f.big && f.tagStr ? Math.max(f.nw, tw(f.tagStr, f.tsz, f.tst)) : f.nw + f.tgw;
      f.hTop = f.size * 0.47 + (f.big && f.tagStr ? f.size * 0.95 : 0);
      f.hBot = f.size * 0.52;
    } else {
      f.size = f.big ? WORD_BIG : WORD_SZ;
      f.st = floatStyle(f.col, false);
      f.pw = Math.ceil(tw(f.str, f.size, f.st) + 12);
      f.ph = Math.round(capH('h', f.size) + 7.5);
      f.w = f.pw; f.hTop = f.hBot = f.ph / 2;
    }
  }
  // where a floater ends up once it has risen (k scales it about its anchor)
  function fBox(f, k, gap) {
    const cx = f.x + (f.tox != null ? f.tox : f.ox), cy = f.y + (f.toy != null ? f.toy : f.oy) - f.rise, hw = (f.w * k) / 2 + gap;
    return { x0: cx - hw, x1: cx + hw, y0: cy - f.hTop * k - gap, y1: cy + f.hBot * k + gap };
  }
  const hits = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  // kick-chain ladders, one per player; chain links hold their rung for f.hold seconds
  const chains = [null, null];
  const riseOf = (f) => f.rise * outCubic(Math.min(1, Math.max(0, f.t - (f.hold || 0)) / 0.9)) + (f.kind === 'word' ? (f.t / f.life) * 2 : 0);
  // where a floater is drawn right now (settled scale)
  function liveBox(f, pad = 0) {
    const hw = f.w / 2, cx = clamp(f.x + (f.tox != null ? f.tox : f.ox), hw + 3, W - hw - 3);
    const cy = f.y + (f.toy != null ? f.toy : f.oy) - riseOf(f);
    return { x0: cx - hw - pad, x1: cx + hw + pad, y0: cy - f.hTop - pad, y1: cy + f.hBot + pad };
  }
  // The kick's impact star: read back from the flash fx.js has just spawned for this kick (its
  // 'kick' listener runs before ours), else estimated the way fx.js places it.
  const NOT_STAR = /^(rays|glow|crescent|halo|ring|smoke|dust|beam)/;
  function impactOf(d, e, n) {
    const ecx = e.x + e.w / 2, ecy = e.y + e.h / 2;
    const fl = G.FX && G.FX.flashes;
    let best = null;
    if (Array.isArray(fl)) {
      for (let i = fl.length - 1, m = 0; i >= 0 && m < 40; i--, m++) {
        const q = fl[i];
        if (!q || !(q.t <= 0.0001) || typeof q.r !== 'number' || NOT_STAR.test(q.kind || '')) continue;
        if (Math.abs(q.x - ecx) > 48 || Math.abs(q.y - ecy) > 36) continue;
        if (!best || q.r > best.r) best = q;
      }
    }
    if (best) return { x: best.x, y: best.y, r: clamp(best.r * 1.05, 7, 34) };
    let x = ecx - (d.dir || 0) * e.w * 0.5, y = e.y + e.h * 0.55;
    const g = G.Game;
    if (d.chained && g && g.enemies) {
      let o2 = null, bd = 40;
      for (const o of g.enemies) {
        if (o === e || o.state !== 'kicked' || o.dead || (d.player && o.kicker !== d.player)) continue;
        const dd = Math.hypot(o.x + o.w / 2 - ecx, o.y + o.h / 2 - ecy);
        if (dd < bd) { bd = dd; o2 = o; }
      }
      if (o2) { x = (o2.x + o2.w / 2 + ecx) / 2; y = Math.min(o2.y, e.y) + 2; }
    }
    return { x, y, r: Math.min(30, 12 * Math.pow(1.3, clamp(n, 1, 6) - 1)) };
  }
  // Word floaters never rest on a ledge band (y 96/146/196 + 8 px stone + moss): pick the nearest
  // anchor whose whole rise stays in open air, preferring to go up.
  function clearLedges(f) {
    const L = G.level;
    if (!L || !L.plats) return f.y;
    const x0 = f.x - f.w / 2 - 1, x1 = f.x + f.w / 2 + 1;
    const bands = [];
    for (const p of L.plats) {
      if (p.isFloor || p.hidden || p.x + p.w < x0 || p.x > x1) continue;
      bands.push([p.y - 4, p.y + p.h + 4]);
    }
    const hh = f.ph / 2 + 0.5, R = f.rise + 2.5;
    const ok = (y) => y + hh <= G.FLOOR_Y - 3 && y - R - hh >= 24 && bands.every(([a, b]) => y + hh <= a || y - R - hh >= b);
    if (ok(f.y)) return f.y;
    let best = null, cost = 1e9;
    for (const [a, b] of bands) {
      for (const cy of [a - hh, b + R + hh]) {
        if (!ok(cy)) continue;
        const k = cy < f.y ? f.y - cy : (cy - f.y) * 2 + 6;
        if (k < cost) { cost = k; best = cy; }
      }
    }
    return best != null ? best : f.y;
  }

  // Best free spot for floater f near the anchor centre (ax, ay): scans a grid going up (dy up
  // to `up`, or down to `down` when negative) and sideways; hard: on screen, below the HUD band,
  // clear of `obs` boxes and `hard` star circles; soft: ledges, older stars, the slam headroom,
  // and (ladder) stepping up past the previous link and out along the chain.
  function bestSpot(f, ax, ay, down, up, obs, soft, hard, older, ladder, keep) {
    const hw = f.w / 2, hT = f.hTop, hB = f.hBot;
    let best = null, bestCost = 1e9;
    for (let dy = down; dy <= up; dy += 2) {
      if (dy >= 0 && dy * 1.1 >= bestCost) break; // every later row costs more
      for (let k = -16; k <= 16; k++) {
        const cx = clamp(ax + k * 3, hw + 3, W - hw - 3), cy = ay - dy;
        if (Math.abs(dy) * 1.1 + Math.abs(cx - ax) * 0.55 >= bestCost) continue;
        if (cy - hT * 1.3 < 23 || cy + hB > G.FLOOR_Y) continue;
        const b = { x0: cx - hw - 1, x1: cx + hw + 1, y0: cy - hT - 1, y1: cy + hB + 1 };
        if (obs.some((o) => hits(b, o))) continue;
        let blocked = false;
        for (const s of hard) {
          const qx = clamp(s.x, b.x0, b.x1), qy = clamp(s.y, b.y0, b.y1);
          if (Math.hypot(qx - s.x, qy - s.y) < s.r + 1) { blocked = true; break; }
        }
        if (blocked) continue;
        let cost = Math.abs(dy) * 1.1 + Math.abs(cx - ax) * 0.55;
        // the slam-in overshoot grows upward: keep that headroom clear of other floaters too
        const bt = { x0: b.x0 - hw * 0.25, x1: b.x1 + hw * 0.25, y0: cy - hT * 1.4, y1: b.y0 };
        if (obs.some((o) => hits(bt, o))) cost += 12;
        for (const o of soft) if (hits(b, o)) cost += 8;
        for (const s of older) {
          const qx = clamp(s.x, b.x0, b.x1), qy = clamp(s.y, b.y0, b.y1);
          if (Math.hypot(qx - s.x, qy - s.y) < s.r + 1) cost += 14;
        }
        if (ladder && Math.abs(ax - ladder.x) < (ladder.w + f.w) / 2 + 26) {
          if (cy > ladder.y - 6) cost += 30 + (cy - ladder.y) * 2;
          if (Math.sign(cx - ladder.x) !== ladder.dir) cost += 10;
        }
        // a re-seated link stays behind the link that followed it
        if (keep && ((cx - keep.x) * keep.dir > -4 || Math.abs(cx - ax) > 16)) cost += 40;
        if (cost < bestCost) { bestCost = cost; best = [cx, cy]; }
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ public API
  // legacy helper kept for any external caller: top-anchored text
  function text(c, str, x, y, o = {}) {
    const size = o.size || 8;
    T(c, str, x, y + size * 0.45, size, { f: 'b', w: 900, fill: o.color || '#fff', ol: o.stroke || '#120818', sh: 0 }, o.align || 'left');
  }

  G.UI = {
    text, T, panel, ribbon, icon,
    floaters: [],
    bossHpShown: null,

    // floating score / status text in world coords
    pop(x, y, str, col) {
      const f = { x, y, str: String(str), col: hex6(col || '#ffffff'), t: 0, ox: 0, oy: 0 };
      const m = /^([+-]?\d+)(?:\s+(.+))?$/.exec(f.str);
      if (m) {
        f.kind = 'score'; f.num = m[1]; f.tag = m[2] || null;
        const mm = f.tag && /^x(\d+)$/i.exec(f.tag);
        f.mult = mm ? +mm[1] : 1;
        f.big = !!f.tag && !mm;
        f.tier = MULT[f.mult] != null ? MULT[f.mult] : f.mult > 8 ? 3 : 0;
        if (f.mult > 1) f.y -= 7; // chain-link scores clear the impact star they sit on
        f.life = f.big ? 1.7 : f.tier ? 1.35 : 1.15;
        f.rise = 16;
      } else {
        f.kind = 'word'; f.life = 1.3; f.big = /1UP|KING|PERFECT|FLAWLESS/.test(f.str);
        f.rise = 9;
      }
      fMeasure(f);
      f.x = clamp(f.x, f.w / 2 + 3, W - f.w / 2 - 3);
      if (f.kind === 'word') f.y = clearLedges(f);
      // a kick's score is laid out by the 'kick' event that follows in the same call (chain
      // ladder); anything else makes room right away
      if (f.kind === 'score') { f.roomDue = true; this._lastPop = f; } else this.makeRoom(f);
      this.floaters.push(f);
      if (this.floaters.length > 40) this.floaters.shift();
    },
    // Chain ladder: a kick's score never sits on its impact star. It goes above the star (its
    // bottom >= 15 px over the contact point, clear of the star's spikes) and every further link
    // of the same chain steps up and out along the chain, so 500 / 1600 x2 / 3200 x4 read as a
    // climbing staircase. Player heads and co-op markers, the combo plaques, the HUD band and
    // the other floaters are all kept clear; links hold still while the chain is live.
    placeKick(f, d) {
      const e = d.enemy, p = d.player, n = Math.max(1, d.combo || 1), idx = p && p.idx ? 1 : 0;
      let ch = chains[idx];
      if (n <= 1 || !ch) ch = chains[idx] = { dir: d.dir || (p && p.facing) || 1, list: [], stars: [] };
      ch.list = ch.list.filter((o) => o.t < o.life - 0.1 && this.floaters.includes(o));
      const now = G.Game.t;
      ch.stars = ch.stars.filter((s) => now - s.t < 0.45);
      const im = impactOf(d, e, n);
      f.hold = 0.42; f.rise = 10; f.anchorB = true; f.chainLink = n;
      const prev = ch.list[ch.list.length - 1];
      let ladder = null;
      if (prev) {
        const pb = liveBox(prev), pcx = (pb.x0 + pb.x1) / 2;
        ladder = { x: pcx, y: (pb.y0 + pb.y1) / 2, w: pb.x1 - pb.x0, dir: Math.abs(im.x - pcx) > 4 ? Math.sign(im.x - pcx) : ch.dir };
      }
      // fixed obstacles: player heads and co-op markers, the combo plaques, the Quake Stone
      const fixed = [];
      for (const q of G.Game.players) {
        if (!q.alive && !q.dead) continue;
        fixed.push({ x0: q.x - 4, x1: q.x + q.w + 4, y0: q.y - 17, y1: q.y + q.h });
      }
      fixed.push({ x0: 0, x1: 86, y0: 0, y1: 45 }, { x0: W - 86, x1: W, y0: 0, y1: 45 });
      const L = G.level, soft = [];
      if (L && L.quake && !L.quake.hidden) fixed.push({ x0: L.quake.x - 2, x1: L.quake.x + L.quake.w + 2, y0: L.quake.y - 7, y1: L.quake.y + L.quake.h + 2 });
      if (L && L.plats) for (const q of L.plats) if (!q.isFloor && !q.isQuake && !q.hidden) soft.push({ x0: q.x, x1: q.x + q.w, y0: q.y - 2, y1: q.y + q.h + 2 });
      const others = (skip) => {
        const o2 = fixed.slice();
        for (const o of this.floaters) if (o !== skip && o.t < o.life - 0.12 && !o.roomDue) o2.push(liveBox(o, 2.5));
        return o2;
      };
      const older = ch.stars.map((s) => ({ x: s.x, y: s.y, r: s.r * 0.8 }));
      // the new link: above its star (bottom >= 15 px over the contact point), climbing the ladder
      const yBase = Math.min(im.y - 15, im.y - im.r - 2.5) - f.hBot;
      const spot = bestSpot(f, im.x, yBase, 0, 60, others(f), soft, [im], older, ladder);
      const [cx, cy] = spot || [clamp(im.x, f.w / 2 + 3, W - f.w / 2 - 3), Math.max(23 + f.hTop * 1.3, yBase)];
      f.ox = f.tox = cx - f.x; f.oy = f.toy = cy - f.y;
      f.roomDue = false;
      // older links that the new star or the new number would cover step aside (eased)
      // (only upward, and never past the link after it, so the staircase keeps its order)
      const nb = liveBox(f, 1.5);
      let succ = f;
      for (let i = ch.list.length - 1; i >= 0; i--) {
        const o = ch.list[i], ob = liveBox(o);
        const qx = clamp(im.x, ob.x0, ob.x1), qy = clamp(im.y, ob.y0, ob.y1);
        if (hits(ob, nb) || Math.hypot(qx - im.x, qy - im.y) < im.r + 1) {
          const ocx = (ob.x0 + ob.x1) / 2, ocy = (ob.y0 + ob.y1) / 2 + o.hTop / 2 - o.hBot / 2;
          const sb = liveBox(succ), keep = { x: (sb.x0 + sb.x1) / 2, dir: ladder ? ladder.dir : ch.dir };
          const s2 = bestSpot(o, ocx, ocy, 0, 40, others(o), soft, [im], older, null, keep);
          if (s2) { o.tox = s2[0] - o.x; o.toy = s2[1] - o.y + riseOf(o); }
        }
        succ = o;
      }
      ch.list.push(f);
      ch.stars.push({ x: im.x, y: im.y, r: im.r, t: now });
      if (ch.list.length > 10) ch.list.shift();
    },
    // A new score pops right where the last one did during a chain: shove every young floater it
    // would cover sideways by its full width (away from the newcomer) and a step up, cascading,
    // so a chain reads as a staircase of numbers instead of a pile.
    makeRoom(nf) {
      const hot = nf.kind === 'score' && (nf.tier > 0 || nf.big);
      const placed = [fBox(nf, hot ? 1.22 : 1.06, 1.5)];
      for (let i = this.floaters.length - 1; i >= 0; i--) {
        const o = this.floaters[i];
        if (o.t > o.life - 0.12) continue;
        const b = fBox(o, 1, 1);
        const first = placed.find((p) => hits(b, p));
        if (!first) { placed.push(b); continue; }
        let side = Math.sign((b.x0 + b.x1) - (first.x0 + first.x1)) || (o.x > W / 2 ? -1 : 1);
        // a step up too: its centre ends at least 9 px above the newcomer's
        let dx = 0, dy = Math.min(-5, (first.y0 + first.y1) / 2 - 9 - (b.y0 + b.y1) / 2), flips = 0;
        for (let it = 0; it < 8; it++) {
          const bb = { x0: b.x0 + dx, x1: b.x1 + dx, y0: b.y0 + dy, y1: b.y1 + dy };
          const p = placed.find((q) => hits(bb, q));
          if (!p) break;
          if (flips < 2) {
            dx += side > 0 ? p.x1 + 1.5 - bb.x0 : p.x0 - 1.5 - bb.x1;
            if (b.x0 + dx < 3 || b.x1 + dx > W - 3) { flips++; side = -side; dx = 0; }
          } else dy += p.y0 - 1.5 - bb.y1; // no room either side: straight up
        }
        o.ox += dx; o.oy += dy;
        if (o.tox != null) { o.tox += dx; o.toy += dy; }
        placed.push({ x0: b.x0 + dx, x1: b.x1 + dx, y0: b.y0 + dy, y1: b.y1 + dy });
      }
    },
    update(dt) {
      this.settleRoom();
      const ek = 1 - Math.exp(-dt * 22);
      for (const f of this.floaters) {
        f.t += dt;
        if (f.tox != null) { f.ox += (f.tox - f.ox) * ek; f.oy += (f.toy - f.oy) * ek; }
      }
      this.floaters = this.floaters.filter((f) => f.t < f.life);
      const b = G.Game.boss;
      if (b && b.maxHp) {
        if (this.bossHpShown == null || this.bossHpShown < b.hp) this.bossHpShown = b.hp;
        this.bossHpShown += (Math.max(0, b.hp) - this.bossHpShown) * Math.min(1, dt * 3);
      } else this.bossHpShown = null;
    },
    // scores that turned out not to be kicks (bonus coins, shatters, wisps, boss hits)
    settleRoom() {
      this._lastPop = null;
      for (const f of this.floaters) if (f.roomDue) { f.roomDue = false; this.makeRoom(f); }
    },
    clear() { this.floaters = []; this.bossHpShown = null; chains[0] = chains[1] = null; this._lastPop = null; },

    prewarm() {
      if (this._warm) return;
      this._warm = true;
      const jobs = [
        shadeE, () => koRaysE(0), () => koRaysE(1), koE, koStampE, phaseBandE,
        () => panelE(286, 228), () => panelE(172, 104),
        () => panelE(424, 226), () => panelE(262, 18, P_BOSS), () => tabletE(240, 134, 'cracked'), () => tabletE(252, 212, 'arch'),
        () => tabletE(250, 176, 'slab'), () => tabletE(250, 186, 'slab'), crownEmblemE, chainE, () => menuHaloE(164, 106),
        kingCrownE, () => trophyE(46), () => trophyE(30), () => shopTileE(94, 55, 0), () => shopTileE(94, 55, 1),
        () => heroE('p1_jump', 56), () => heroE('p2_jump', 56),
      ];
      const next = () => {
        const job = jobs.shift();
        if (!job) return;
        try { job(); } catch (e) { /* warm-up is best effort */ }
        setTimeout(next, 30);
      };
      const go = () => setTimeout(next, 30);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(go, go); else go();
    },
    draw(c) {
      const g = G.Game;
      if (!this._warm) this.prewarm();
      c.imageSmoothingEnabled = true;
      if (g.state === 'title') return this.drawTitle(c);
      if (g.state === 'help') return this.drawHelp(c);
      const b = g.boss;
      const ko = !!(b && b.state === 'dying');
      const phaseEl = trk.phaseAt != null && b && !ko ? g.t - trk.phaseAt : 9;
      const PHASE_T = 2.2;
      const intro = g.state === 'play' && g.bannerT > 0 && !!g.def;
      // the KNOCKOUT owns the screen: score pops from the killing blow stay hidden under it
      if (!ko) this.drawFloaters(c);
      // full-screen overlays dim the arena first, so the HUD stays crisp on top
      if (g.state === 'card') this.shade(c, 1);
      if (g.state === 'shop') this.shade(c, 1, 0.12);
      if (g.paused && g.state === 'play') this.shade(c, 1);
      if (g.state === 'gameover') this.shade(c, 0.15 + 0.85 * clamp((g.goT || 0) / 0.4, 0, 1));
      if (g.state === 'victory') {
        this.shade(c, 0.1 + 0.9 * clamp((g.victoryT || 0) / 0.4, 0, 1));
        // confetti falls behind the HUD and the results tablet, never across their text
        if (G.FX.drawCelebration) G.FX.drawCelebration(c);
      }
      if (g.state === 'card') this.drawCard(c); // its chains hang from behind the HUD
      this.drawHUD(c);
      if (intro) this.drawWaveIntro(c);
      if (g.state === 'clear' && g.def) this.drawClear(c);
      if (ko) this.drawKnockout(c, b);
      else if (phaseEl < PHASE_T && g.state === 'play') this.drawPhase(c, phaseEl, PHASE_T - phaseEl);
      if (g.toastT > 0 && g.toast) this.drawToast(c);
      if (g.state === 'shop') this.drawShop(c);
      if (g.paused) this.drawPause(c);
      if (g.state === 'gameover') this.drawGameOver(c);
      if (g.state === 'victory') this.drawVictory(c);
    },
    dim(c, a) { if (a <= 0) return; c.fillStyle = `rgba(8,4,16,${a})`; c.fillRect(0, 0, W, H); },
    // dim + vignette in one cached full-resolution layer, blitted 1:1 (a live radial gradient
    // over the whole screen costs ~3 ms in software raster; this is ~0.7 ms)
    shade(c, a, extra) {
      const s = scl();
      const e = shadeE();
      const a0 = c.globalAlpha;
      c.globalAlpha = a0 * clamp(a, 0, 1);
      c.drawImage(e.cv, 0, 0, e.cv.width / s, e.cv.height / s);
      c.globalAlpha = a0;
      if (extra) this.dim(c, extra * a);
    },

    // ---------------------------------------------------------------- floaters
    drawFloaters(c) {
      this.settleRoom();
      const fl = this.floaters;
      if (!fl.length) return;
      const L = this._fl || (this._fl = []);
      L.length = 0;
      // Lay out this frame newest-first: an older floater still touching a newer one (slam-in
      // overshoot, uneven rise) yields upward, so two numbers never overprint.
      for (let i = fl.length - 1; i >= 0; i--) {
        const f = fl[i];
        const a = clamp((f.life - f.t) / 0.32, 0, 1);
        if (a <= 0.01) continue;
        const rise = riseOf(f);
        let pk;
        if (f.kind === 'score') pk = f.tier > 0 || f.big ? 1 + (0.2 + 0.08 * f.tier) * (1 - outCubic(f.t / 0.22)) : 0.6 + 0.4 * outBack(f.t / 0.16, 2);
        else pk = 0.45 + 0.55 * outBack(f.t / 0.16, 3.6);
        const kk = Math.max(1, pk), hw = (f.w * kk) / 2;
        const x = clamp(f.x + f.ox, hw + 3, W - hw - 3);
        // chain links slam in growing upward from their rung, never down over the impact
        let y = f.y + f.oy - rise - (f.anchorB ? f.hBot * (kk - 1) : 0);
        // scores never sit on a hero's head or co-op marker: they yield upward
        if (f.kind === 'score') {
          for (const q of G.Game.players) {
            if (!q.alive || x + hw < q.x - 3 || x - hw > q.x + q.w + 3) continue;
            const top = q.y - 16;
            if (y + f.hBot * kk > top && y - f.hTop * kk < q.y + q.h) y = top - f.hBot * kk - 0.5;
          }
        }
        y = Math.max(23 + f.hTop * kk, y);
        const r = { x0: x - hw - 1, x1: x + hw + 1, y0: y - f.hTop * kk - 1, y1: y + f.hBot * kk + 1 };
        for (let it = 0; it < 6; it++) {
          let p = null;
          for (const q of L) if (hits(r, q.r)) { p = q; break; }
          if (!p) break;
          const d = r.y1 - p.r.y0 + 0.5;
          y -= d; r.y0 -= d; r.y1 -= d;
        }
        L.push({ f, x, y, a, pk, r });
      }
      // oldest first, so the newest link lands on top
      for (let i = L.length - 1; i >= 0; i--) {
        const e = L[i], f = e.f;
        if (f.kind === 'score') {
          const pk = e.pk, nw = f.nw * pk, tgw = f.tgw * pk, x = e.x - (nw + tgw) / 2, y = e.y;
          const shake = f.tier >= 3 && f.t < 0.5 ? Math.sin(f.t * 70) * 0.7 : 0;
          T(c, f.num, x + shake, y, f.size, f.st, 'left', e.a, pk);
          if (f.tagStr && !f.big) {
            c.save(); c.translate(x + nw + tgw / 2 + 0.75 * pk, y + f.size * 0.1); c.rotate(-0.14);
            T(c, f.tagStr, 0, 0, f.tsz, f.tst, 'center', e.a, pk); c.restore();
          }
          if (f.tagStr && f.big) T(c, f.tagStr, e.x, y - f.size * 0.95, f.tsz, f.tst, 'center', e.a, pk);
          if (f.tier >= 2 && f.t < 0.35) sparkle(c, x + nw + tgw + 2, y - f.size * 0.4, 3 + f.tier, 1 - f.t / 0.35, '#ffd98a');
        } else {
          const pe = pillE(f.pw, f.ph, f.col);
          c.save(); c.translate(e.x, e.y); c.rotate(-0.08 * (1 - outCubic(f.t / 0.3))); c.scale(e.pk, e.pk);
          const a0 = c.globalAlpha; c.globalAlpha = a0 * e.a;
          c.drawImage(pe.cv, -pe.w / 2, -pe.h / 2, pe.w, pe.h);
          c.globalAlpha = a0;
          T(c, f.str, 0, 0.3, f.size, f.st, 'center', e.a);
          c.restore();
        }
      }
    },
    // ---------------------------------------------------------------- HUD
    drawHUD(c) {
      const g = G.Game;
      const two = g.players.length > 1;
      g.players.forEach((p, i) => this.scorePlate(c, p, i));
      if (!two) this.hiPlate(c);
      this.centerPlate(c, two);
      g.players.forEach((p, i) => this.comboBadge(c, p, i));
      this.bossBar(c);
      if (g.state === 'play' && g.def && g.def.bonus) this.bonusPlate(c);
    },
    scorePlate(c, p, i) {
      const g = G.Game, right = i === 1;
      const out = !!p.out;
      const digits = String(Math.max(0, Math.min(9999999, p.score | 0))).padStart(7, '0');
      const lead = digits.match(/^0*/)[0].slice(0, 6), rest = digits.slice(lead.length);
      const SZ = 10, tag = out ? 'OUT' : `P${i + 1}`;
      const dSt = out ? ST.dimH : P_DIG[i], tSt = out ? ST.pink : P_TAG[i];
      const wl = lead ? tw(lead, SZ, ST.digitsDim) : 0, wr = tw(rest, SZ, dSt), wt = tw(tag, 7, tSt);
      const dw = Math.max(tw('8888888', SZ, P_DIG[0]), wl + wr);
      const w = Math.ceil((24 + wt + 3 + dw + 6) / 4) * 4, h = 16, y = 2;
      const x = right ? W - 3 - w : 3;
      panel(c, x, y, w, h, right ? P_HUD_R : P_HUD_L);
      const cy = y + h / 2 + 0.3;
      if (!right) {
        medallion(c, i, x + 10, cy, 7.2, out);
        let tx = x + 20;
        tx += T(c, tag, tx, cy, 7, tSt, 'left') + 3;
        if (lead) tx += T(c, lead, tx, cy, SZ, ST.digitsDim, 'left');
        T(c, rest, tx, cy, SZ, dSt, 'left');
      } else {
        medallion(c, i, x + w - 10, cy, 7.2, out);
        let tx = x + w - 20;
        tx -= T(c, tag, tx, cy, 7, tSt, 'right') + 3;
        tx -= T(c, rest, tx, cy, SZ, dSt, 'right');
        if (lead) T(c, lead, tx, cy, SZ, ST.digitsDim, 'right');
      }
      return g;
    },
    hiPlate(c) {
      const g = G.Game;
      const hi = Math.max(g.hiscore || 0, g.teamScore);
      const beat = g.teamScore > 0 && g.teamScore >= hi && g.teamScore > trk.runHi;
      const vSt = beat ? ST.gold : ST.lilac;
      const wv = Math.max(tw('8888888', 9, ST.gold), tw(String(hi), 9, vSt)), wh = tw('HI', 6.5, ST.bodyGold);
      const w = Math.ceil((8 + 11 + wh + 3 + wv + 6) / 4) * 4, h = 16, y = 2, x = W - 3 - w;
      panel(c, x, y, w, h, P_HUD_R);
      const cy = y + h / 2 + 0.3;
      let tx = x + 6;
      tx += icon(c, 'crown', tx, cy - 0.3, 8) + 2.5;
      tx += T(c, 'HI', tx, cy, 6.5, ST.bodyGold, 'left') + 3;
      T(c, String(hi), tx, cy, 9, vSt, 'left');
    },
    waveLabel() {
      const g = G.Game, d = g.def || {};
      const dying = d.boss && g.boss && g.boss.state === 'dying';
      const slain = d.boss && !dying && (trk.slain || g.bossSlain && !g.boss || g.state === 'victory');
      if (g.state === 'shop') return ['GLIMMER SHOP', ST.gold];
      if (dying) return ['HOLLOW KING', ST.red, true];
      if (d.boss && slain) return ['REALM CLEARED', ST.green];
      if (d.boss) {
        // the title escalates with the boss's phase
        const ph = g.boss && g.boss.maxHp > 1 ? clamp(g.boss.phase || 1, 1, 3) : 1;
        return [['HOLLOW KING', 'KING ENRAGED!', 'KING FURIOUS!'][ph - 1], ST.red];
      }
      if (d.bonus) return ['BONUS ROUND', ST.gold];
      return [`WAVE ${g.wave + 1}/${G.WAVES.length}`, ST.white];
    },
    centerPlate(c, two) {
      const g = G.Game, lives = Math.max(0, g.lives | 0);
      const [wlab, wst, stamp] = this.waveLabel();
      const items = [];
      items.push({
        w: tw(wlab, 8.5, wst) + (stamp ? 23 : 0),
        d: (x, cy) => {
          const w0 = T(c, wlab, x, cy, 8.5, wst, 'left', stamp ? 0.75 : 1);
          if (stamp) {
            const k = 1 + 0.08 * Math.max(0, Math.sin(g.t * 6)), e = koStampE();
            c.drawImage(e.cv, x + w0 + 13 - 11 * k, cy - 6.5 * k, 22 * k, 13 * k);
          }
        },
      });
      if (g.state === 'shop') {
        // the shop panel carries the purse and owned levels: the plate only says where we're headed
        const nd = G.WAVES[g.wave + 1], nl = nd && nd.boss ? 'FINAL WAVE' : `WAVE ${g.wave + 2}`;
        items.push({ w: tw('NEXT', 6.5, ST.bodyDim) + 3 + tw(nl, 8.5, ST.lilac), d: (x, cy) => { const a = T(c, 'NEXT', x, cy, 6.5, ST.bodyDim, 'left'); T(c, nl, x + a + 3, cy, 8.5, ST.lilac, 'left'); } });
        return this.plateRow(c, items);
      }
      const nh = lives === 0 ? 1 : Math.min(lives, 5);
      const extra = lives > 5 ? `x${lives}` : '';
      items.push({
        w: (lives > 5 ? 8 + 1.5 + tw(extra, 7.5, ST.pink) : nh * 8 - 1),
        d: (x, cy) => {
          if (lives > 5) { icon(c, 'heart', x, cy, 8); T(c, extra, x + 9.5, cy, 7.5, ST.pink, 'left'); return; }
          for (let i = 0; i < nh; i++) icon(c, lives ? 'heart' : 'heartOff', x + i * 8, cy, 8);
        },
      });
      const cs = String(g.coins | 0);
      items.push({ w: 8 + 2 + Math.max(tw('88', 8.5, ST.gold), tw(cs, 8.5, ST.gold)), d: (x, cy) => { icon(c, 'coin', x, cy, 8); T(c, cs, x + 10, cy, 8.5, ST.gold, 'left'); } });
      const q = clamp(g.quake | 0, 0, 3);
      items.push({
        w: 8 + 2 + 3 * 5,
        d: (x, cy) => {
          const iw = icon(c, 'quake', x, cy, 9, null, q ? 1 : 0.45);
          for (let i = 0; i < 3; i++) icon(c, i < q ? 'pipOn' : 'pipOff', x + iw + 2 + i * 5, cy, 5);
        },
      });
      if (two) {
        const hi = String(Math.max(g.hiscore || 0, g.teamScore));
        items.push({ w: tw('HI', 6.5, ST.bodyGold) + 2.5 + Math.max(tw('8888888', 8.5, ST.lilac), tw(hi, 8.5, ST.lilac)), d: (x, cy) => { const a = T(c, 'HI', x, cy, 6.5, ST.bodyGold, 'left'); T(c, hi, x + a + 2.5, cy, 8.5, ST.lilac, 'left'); } });
      }
      this.plateRow(c, items);
    },
    plateRow(c, items) {
      const g = G.Game, GAP = 9;
      let total = -GAP;
      for (const it of items) total += it.w + GAP;
      const w = Math.ceil((total + 14) / 8) * 8, h = 16, y = 2, x = Math.round(W / 2 - w / 2);
      panel(c, x, y, w, h, P_HUD);
      const cy = y + h / 2 + 0.3;
      let tx = x + (w - total) / 2;
      items.forEach((it, i) => {
        it.d(tx, cy);
        tx += it.w + GAP;
        if (i < items.length - 1) {
          c.fillStyle = 'rgba(6,2,12,0.7)'; c.fillRect(tx - GAP / 2 - 0.5, y + 4, 0.8, h - 8);
          c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(tx - GAP / 2 + 0.3, y + 4, 0.5, h - 8);
        }
      });
      if (g.loop > 0 && g.state !== 'shop') {
        const lt = `LOOP ${g.loop + 1}`;
        T(c, lt, W / 2, y + h + 5.5, 6, ST.bodyPink, 'center');
      }
    },
    // "COMBO x2" plaque under the player's score plate: the multiplier punches in on every link,
    // breathes while the chain window is open (draining bar) and runs hotter at x4 and x8.
    comboBadge(c, p, i) {
      const g = G.Game;
      if (!(p.combo > 1 && p.comboT > 0) || p.out) return;
      const mult = Math.min(8, Math.pow(2, p.combo - 1));
      const tier = mult >= 8 ? 3 : mult >= 4 ? 2 : 1;
      const since = g.t - trk.combo[i].t;
      const size = COMBO_SZ[tier], st = COMBO_ST[tier];
      const wave = Math.sin(g.t * (9 + tier * 3));
      const beat = 1 + (0.045 + 0.025 * tier) * (0.5 + 0.5 * wave);
      let punch = since >= 0 && since < 0.3 ? 1 + (0.45 + 0.12 * tier) * (1 - outCubic(since / 0.3)) : 1;
      punch = Math.min(punch, 34 / size / beat); // never grows up into the score plate
      const a = clamp(p.comboT / 0.3, 0, 1);
      const right = i === 1;
      const ms = `x${mult}`;
      const lw = tw('COMBO', 7.5, ST.comboLab), mw = tw('x8', size, st);
      const pw = Math.ceil(lw + mw + 19), ph = 21, cy = 32, py = cy - ph / 2;
      const px = right ? W - 4 - pw : 4;
      const lx = right ? px + 12 : px + 7, mx0 = lx + lw + 3, mx = mx0 + mw / 2;
      const a0 = c.globalAlpha;
      // heat halo behind the multiplier
      const ge = comboGlowE(tier), gr = (size * 1.2 + 3 * tier) * beat * (0.85 + 0.15 * punch);
      c.globalAlpha = a0 * a * (0.6 + 0.3 * wave);
      c.drawImage(ge.cv, mx - gr, cy - gr, gr * 2, gr * 2);
      c.globalAlpha = a0 * a;
      blit(c, comboPlaqueE(pw, ph, tier, right), px - 4, py - 4);
      // the chain window draining away
      const fr = clamp(p.comboT / 1.8, 0, 1), bx = px + (right ? 12 : 6), bw = pw - 18;
      c.fillStyle = 'rgba(6,2,10,0.85)'; c.fillRect(bx - 0.5, py + ph - 4.2, bw + 1, 2.4);
      c.fillStyle = COMBO_HOT[tier]; c.fillRect(right ? bx + bw * (1 - fr) : bx, py + ph - 3.7, bw * fr, 1.4);
      c.globalAlpha = a0;
      T(c, 'COMBO', lx, cy + 0.8, 7.5, ST.comboLab, 'left', a);
      const jit = tier >= 3 ? Math.sin(g.t * 47) * 0.6 : 0;
      T(c, ms, mx0 + jit, cy - 0.3, size, st, 'left', a, punch * beat); // grows away from the label
      if (tier >= 2) {
        for (let k = 0; k < tier + 1; k++) {
          const ph2 = g.t * 4 + k * 2.1;
          sparkle(c, mx + Math.cos(ph2 * 0.7 + k) * (mw * 0.7 + 3), cy + Math.sin(ph2) * 9, 2 + tier * 0.6, a * (0.45 + 0.45 * Math.sin(ph2 * 1.3)), k % 2 ? '#ffe9a0' : '#ff9a6a');
        }
      }
      if (since >= 0 && since < 0.3) sparkle(c, mx + mw * 0.6, cy - size * 0.45, 3 + tier, a * (1 - since / 0.3), '#fff3c4');
    },
    bonusPlate(c) {
      const g = G.Game;
      const tl = Math.max(0, g.bonusT || 0);
      const hurry = tl < 5;
      const ts = tl.toFixed(1);
      const got = `${g.bonusGot | 0}/${g.bonusTotal | 0}`;
      const tSt = hurry ? ST.red : ST.white;
      const pk = hurry ? 1 + 0.12 * Math.max(0, Math.sin(g.t * 12)) : 1;
      const tW = Math.max(tw('00.0', 9.5, tSt), tw(ts, 9.5, tSt)), gW = tw(got, 9.5, ST.gold);
      const inner = 8 + 3 + tW + 14 + 8 + 3 + gW;
      const w = Math.ceil((inner + 16) / 4) * 4, h = 16, x = Math.round(W / 2 - w / 2), y = 21;
      panel(c, x, y, w, h, { rim: 2, r: 4, mossK: 0.5, crystals: '' });
      const cy = y + h / 2 + 0.3;
      let tx = W / 2 - inner / 2;
      tx += icon(c, 'hourglass', tx, cy, 9) + 3;
      T(c, ts, tx + tW / 2, cy, 9.5, tSt, 'center', 1, pk);
      tx += tW + 7;
      c.fillStyle = 'rgba(6,2,12,0.7)'; c.fillRect(tx - 0.4, y + 4, 0.8, h - 8);
      tx += 7;
      tx += icon(c, 'coin', tx, cy, 8.5) + 3;
      T(c, got, tx, cy, 9.5, ST.gold, 'left');
    },
    bossBar(c) {
      const g = G.Game, b = g.boss;
      if (!b || b.dead) return;
      const need = Math.max(1, b.crackNeed || (g.diff && g.diff.crack) || 3);
      const maxHp = Math.max(1, b.maxHp || 3), hp = clamp(b.hp, 0, maxHp);
      const crack = clamp(b.crack || 0, 0, need);
      const dying = b.state === 'dying';
      const phase = clamp(b.phase || 1, 1, maxHp);
      const pw = 262, ph = 18, px = Math.round(W / 2 - pw / 2), py = H - ph - 1.5;
      const hot = phase >= 2 && !dying;
      const heat = hot ? 0.7 + 0.3 * Math.sin(g.t * (phase >= 3 ? 9 : 5.5)) : 0;
      if (hot) {
        // enraged: the whole bar smoulders with a pulsing red-hot halo and rim
        const a0 = c.globalAlpha; c.globalAlpha = a0 * heat;
        c.globalCompositeOperation = 'lighter';
        blit(c, bossGlowE(pw, ph), px - 16, py - 16);
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = a0;
      }
      panel(c, px, py, pw, ph, P_BOSS);
      if (hot) { c.strokeStyle = `rgba(255,${phase >= 3 ? 60 : 110},50,${0.45 + 0.5 * heat})`; c.lineWidth = 0.8; rr(c, px + 0.6, py + 0.6, pw - 1.2, ph - 1.2, 5); c.stroke(); }
      const cy = py + ph / 2 + 0.3;
      T(c, 'GORGEMAW', px + 8, cy, 8.5, ST.red, 'left');
      // segmented HP bar
      const bx = px + 58, bw = 112, bh = 8, by = Math.round(cy - bh / 2);
      well(c, bx - 1, by - 1, bw + 2, bh + 2, 2.5);
      const PH = [['#ffe27a', '#f0a02a', '#b8601a'], ['#ffb070', '#f06a2a', '#a8301a'], ['#ff8a8a', '#e8304a', '#8a1030']];
      const col = PH[Math.min(2, phase - 1 + (maxHp < 3 ? 1 : 0))];
      const shown = clamp(this.bossHpShown != null ? this.bossHpShown : hp, 0, maxHp);
      if (shown > hp + 0.01 && !dying) { c.fillStyle = 'rgba(255,236,200,0.7)'; c.fillRect(bx, by, (bw * shown) / maxHp, bh); }
      if (hp > 0) {
        const gr = c.createLinearGradient(0, by, 0, by + bh);
        gr.addColorStop(0, col[0]); gr.addColorStop(0.45, col[1]); gr.addColorStop(1, col[2]);
        c.fillStyle = gr; c.fillRect(bx, by, (bw * hp) / maxHp, bh);
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(bx, by + 0.6, (bw * hp) / maxHp, 1.4);
      }
      for (let i = 1; i < maxHp; i++) {
        const dx = Math.round(bx + (bw * i) / maxHp);
        c.fillStyle = '#0d0815'; c.fillRect(dx - 0.75, by - 0.5, 1.5, bh + 1);
        c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(dx + 0.75, by, 0.5, bh);
      }
      if (dying) T(c, 'K.O.', bx + bw / 2, cy, 8, ST.gold, 'center', pulse(g.t * 1.5, 0.6));
      // crack pips: hollow gold-outlined slots that fill and glow as the shell cracks
      const cx0 = bx + bw + 8.5;
      for (let i = 0; i < need; i++) {
        const on = i < crack, x = cx0 + i * 9.5;
        const bump = on && b.state === 'dazed' ? 1 + 0.15 * Math.sin(g.t * 10 + i) : 1;
        if (on) {
          const a0 = c.globalAlpha, ge = comboGlowE(1), gr = 8.5 * bump;
          c.globalCompositeOperation = 'lighter'; c.globalAlpha = a0 * (0.7 + 0.3 * Math.sin(g.t * 6 + i));
          c.drawImage(ge.cv, x - gr, cy - gr, gr * 2, gr * 2);
          c.globalCompositeOperation = 'source-over'; c.globalAlpha = a0;
        }
        icon(c, on ? 'crackOn' : 'crackOff', x, cy, 11.5 * bump, 'center');
      }
      // phase plaque (a flame joins it once the boss is enraged)
      const lab = `PHASE ${ROMAN[phase - 1] || phase}`;
      const lw = tw(lab, 6, ST.bodyB), fw = hot ? 7 : 0;
      const plx = px + pw - 8 - lw - 6 - fw;
      well(c, plx, cy - 5, lw + 6 + fw, 10, 3, phase >= maxHp ? 'rgba(255,60,60,0.55)' : hot ? 'rgba(255,90,50,0.5)' : 'rgba(255,170,60,0.35)');
      if (hot) icon(c, 'flame', plx + 5.5, cy - 0.3 - Math.abs(Math.sin(g.t * 7)) * 0.4, 8, 'center');
      T(c, lab, plx + 3 + fw, cy, 6, hot ? ST.bodyPink : ST.bodyGold, 'left');
    },

    // ---------------------------------------------------------------- banners
    banner(c, el, rem, big, bigSt, sub, ribCol, opt = {}) {
      const g = G.Game;
      const outP = rem < 0.24 ? clamp(1 - rem / 0.24, 0, 1) : 0;
      const a = 1 - outP * outP;
      if (a <= 0) return;
      const cy = (opt.y || 62) - outP * 12;
      const size = opt.size || 24;
      const bigK = outBack(el / 0.32, 2.4) * (1 - 0.25 * outP);
      const ribK = outBack((el - 0.1) / 0.3, 1.6) * (1 - 0.6 * inCubic(outP));
      const bw = tw(big, size, bigSt);
      // flourish: crystal sprigs flanking the title and a few twinkles
      if (bigK > 0.2) {
        const fx = (bw / 2) * bigK + 4;
        const sk = size / 24;
        const e = cached('sprigL', 24, 22, (g2) => sprig(g2, 17, 20, -1, PAL.teal));
        const e2 = cached('sprigR', 24, 22, (g2) => sprig(g2, 7, 20, 1, PAL.purple));
        const a0 = c.globalAlpha; c.globalAlpha = a0 * a * clamp(bigK, 0, 1);
        c.drawImage(e.cv, W / 2 - fx - 22 * sk, cy - 14 * sk, 24 * sk, 22 * sk);
        c.drawImage(e2.cv, W / 2 + fx - 2 * sk, cy - 14 * sk, 24 * sk, 22 * sk);
        c.globalAlpha = a0;
        for (let i = 0; i < 6; i++) {
          const ph = g.t * 2.2 + i * 1.7;
          const sx = W / 2 + (i % 2 ? 1 : -1) * (bw * 0.18 + ((i * 37) % 50) + 8);
          const sy = cy - 12 + ((i * 23) % 26);
          sparkle(c, sx, sy, 2.4 + 1.3 * Math.sin(ph), a * (0.5 + 0.5 * Math.sin(ph)), i % 2 ? '#d9a8ff' : '#9ff5e8');
        }
      }
      if (sub) {
        const sw = tw(sub, 8, ST.ribbon);
        const ry = cy + size * 0.5 + 9;
        ribbon(c, W / 2, ry, sw + 26, 15, ribCol, ribK, a);
        if (ribK > 0.55) T(c, sub, W / 2, ry, 8, ST.ribbon, 'center', a * clamp((ribK - 0.55) / 0.3, 0, 1));
        if (opt.tag) T(c, opt.tag, W / 2, ry + 15, 6.5, ST.bodyPink, 'center', a);
      }
      T(c, big, W / 2, cy, size, bigSt, 'center', a, bigK);
    },
    drawWaveIntro(c) {
      const g = G.Game, d = g.def;
      const el = 2.6 - g.bannerT;
      if (d.boss) this.banner(c, el, g.bannerT, 'FINAL WAVE', ST.red, 'GORGEMAW, THE HOLLOW KING', 'red');
      else if (d.bonus) this.banner(c, el, g.bannerT, 'BONUS ROUND', ST.gold, String(d.title || '').replace(/^BONUS:\s*/, ''), 'gold');
      else this.banner(c, el, g.bannerT, `WAVE ${g.wave + 1}`, ST.logo, d.title || '', 'plum');
    },
    drawClear(c) {
      const g = G.Game, d = g.def;
      const rem = Math.max(0, g.clearT != null ? g.clearT : 1);
      const el = 2.6 - rem;
      if (d.boss) this.banner(c, el, rem, 'THE HOLLOW KING FALLS!', ST.logo, 'REALM CLEARED', 'teal', { size: 20 });
      else if (d.bonus) this.banner(c, el, rem, 'BONUS OVER', ST.gold, `GLIMMERS ${g.bonusGot | 0} / ${g.bonusTotal | 0}`, 'gold');
      else this.banner(c, el, rem, 'WAVE CLEAR!', ST.green, trk.flawless ? 'FLAWLESS!  +1000' : d.title, trk.flawless ? 'gold' : 'teal');
    },
    // KNOCKOUT: drops in from above and slams into the top band with a squash, a sideways
    // sunburst and a shockwave ring; everything is clipped above KO_FLOOR so the dying boss
    // (floor or centre ledge) stays fully visible below it.
    drawKnockout(c, b) {
      const g = G.Game;
      const kt = trk.koAt != null && g.t >= trk.koAt ? g.t - trk.koAt : b.t || 0;
      const SLAM = 0.16;
      let k = 1, sx = 1, sy = 1, dy = 0;
      if (kt < SLAM) { const u = inCubic(kt / SLAM); k = 1.55 - 0.55 * u; dy = -52 * (1 - u); } else {
        const u = (kt - SLAM) / 0.4;
        if (u < 1) { const d = (1 - u) * Math.cos(u * 10); sx = 1 + 0.13 * d; sy = 1 - 0.2 * d; }
      }
      const a = clamp(kt / 0.06, 0, 1);
      c.save();
      c.beginPath(); c.rect(0, 0, W, KO_FLOOR); c.clip();
      const a0 = c.globalAlpha;
      if (kt > SLAM * 0.7) {
        const rk = clamp((kt - SLAM * 0.7) / 0.25, 0, 1);
        const f = (g.t * 0.9) % 1, wob = 0.8 + 0.2 * Math.sin(g.t * 4);
        const e0 = koRaysE(0), e1 = koRaysE(1);
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = a0 * rk * wob * (1 - f); blit(c, e0, W / 2 - ROX, KO_Y - ROY);
        c.globalAlpha = a0 * rk * wob * f; blit(c, e1, W / 2 - ROX, KO_Y - ROY);
        c.globalAlpha = a0; c.globalCompositeOperation = 'source-over';
      }
      if (kt > SLAM && kt < SLAM + 0.5) {
        const u = (kt - SLAM) / 0.5;
        c.globalAlpha = a0 * (1 - u) * 0.9; c.strokeStyle = '#fff3c0'; c.lineWidth = 3 * (1 - u) + 0.6;
        c.beginPath(); c.ellipse(W / 2, KO_Y + 2, 120 + u * 150, 13 + u * 11, 0, 0, TAU); c.stroke();
        c.globalAlpha = a0;
      }
      const ke = koE();
      c.globalAlpha = a0 * a;
      if (k !== 1 || sx !== 1 || dy !== 0) {
        c.imageSmoothingQuality = 'low';
        const w = KW * k * sx, h = KH * k * sy;
        c.drawImage(ke.cv, W / 2 - w / 2, KO_Y + dy - h / 2 + (1 - sy) * 8, w, h);
        c.imageSmoothingQuality = 'high';
      } else blit(c, ke, W / 2 - KW / 2, KO_Y - KH / 2);
      c.globalAlpha = a0;
      if (kt > SLAM) {
        for (let i = 0; i < 10; i++) {
          const ph = g.t * 3 + i * 0.9, side = i % 2 ? 1 : -1;
          sparkle(c, W / 2 + side * (128 + ((i * 17) % 40)), KO_Y - 14 + ((i * 11) % 30), 3 + 1.5 * Math.sin(ph), 0.6 + 0.4 * Math.sin(ph), i % 3 ? '#ffe9a0' : '#ffffff');
        }
      }
      c.restore();
    },
    // PHASE II / III: a torn crimson strip wipes across, the title slams in and shudders, the
    // "GORGEMAW IS ENRAGED!" ribbon unfurls under it
    drawPhase(c, el, rem) {
      const g = G.Game;
      const cy = 50;
      const outP = rem < 0.3 ? 1 - rem / 0.3 : 0, a = 1 - outP * outP;
      if (a <= 0) return;
      const a0 = c.globalAlpha;
      const bk = outCubic(el / 0.16), byk = 1 - 0.7 * inCubic(outP);
      const be = phaseBandE();
      c.globalAlpha = a0 * a;
      c.drawImage(be.cv, W / 2 - (W / 2) * bk, cy - 28 * byk, W * bk, 56 * byk);
      // hot flash behind the title on the slam
      const ge = comboGlowE(3), fl = clamp(1 - (el - 0.14) / 0.5, 0, 1);
      if (el > 0.1 && fl > 0) { c.globalAlpha = a0 * a * fl; c.drawImage(ge.cv, W / 2 - 110, cy - 34, 220, 64); }
      c.globalAlpha = a0;
      const big = `PHASE ${ROMAN[trk.phaseN - 1] || trk.phaseN}`;
      const SL = 0.16;
      const tk = el < SL ? 2.3 - 1.3 * inCubic(el / SL) : 1 + 0.06 * Math.max(0, 1 - (el - SL) / 0.3) * Math.sin((el - SL) * 40);
      const jit = el > SL && el < SL + 0.6 ? (1 - (el - SL) / 0.6) * 1.6 : 0;
      const jx = Math.sin(el * 83) * jit, jy = Math.cos(el * 71) * jit * 0.6;
      const bw = tw(big, 30, ST.phase);
      if (el > SL * 0.5) {
        const e = cached('sprigRL', 24, 22, (g2) => sprig(g2, 17, 20, -1, PAL.red));
        const e2 = cached('sprigRR', 24, 22, (g2) => sprig(g2, 7, 20, 1, PAL.red));
        const fx = bw / 2 + 4, sk = 1.25;
        c.globalAlpha = a0 * a;
        c.drawImage(e.cv, W / 2 - fx - 22 * sk + jx, cy - 18 * sk, 24 * sk, 22 * sk);
        c.drawImage(e2.cv, W / 2 + fx - 2 * sk + jx, cy - 18 * sk, 24 * sk, 22 * sk);
        c.globalAlpha = a0;
      }
      const ribK = outBack((el - 0.22) / 0.3, 1.6) * (1 - 0.6 * inCubic(outP));
      const sub = 'GORGEMAW IS ENRAGED!', sw = tw(sub, 8.5, ST.ribbon);
      ribbon(c, W / 2, cy + 18, sw + 28, 15, 'red', ribK, a);
      if (ribK > 0.55) T(c, sub, W / 2, cy + 18, 8.5, ST.ribbon, 'center', a * clamp((ribK - 0.55) / 0.3, 0, 1));
      T(c, big, W / 2 + jx, cy - 4 + jy, 30, ST.phase, 'center', a, tk);
      for (let i = 0; i < 8; i++) {
        const ph = g.t * 2.6 + i * 1.7, side = i % 2 ? 1 : -1;
        sparkle(c, W / 2 + side * (bw / 2 + 30 + ((i * 29) % 70)), cy - 14 + ((i * 13) % 26), 2.4 + 1.2 * Math.sin(ph), a * (0.5 + 0.5 * Math.sin(ph)), i % 3 ? '#ff9a6a' : '#ffe0a0');
      }
    },
    drawToast(c) {
      const g = G.Game;
      const a = clamp(g.toastT * 4, 0, 1);
      const k = outBack(clamp((1.2 - g.toastT) / 0.18, 0, 1) || 1, 2);
      const y = g.def && g.def.bonus && g.state === 'play' ? 45 : 30;
      const w = Math.ceil((tw(g.toast, 7.5, ST.pink) + 18) / 4) * 4;
      const a0 = c.globalAlpha; c.globalAlpha = a0 * a;
      panel(c, W / 2 - w / 2, y - 7.5, w, 15, { rim: 2, r: 5, mossK: 0.5, crystals: '' });
      c.globalAlpha = a0;
      T(c, g.toast, W / 2, y + 0.3, 7.5, ST.pink, 'center', a, Math.max(0.6, k));
    },

    // ---------------------------------------------------------------- cards & menus
    // NEW THREAT card: a wanted-poster slab that drops in on two chains and sways to rest, with
    // the creature posed in a crystal-framed spotlight window, a danger rating and role chips.
    drawCard(c) {
      const g = G.Game, A = G.Art;
      const type = g.cards[0];
      if (!type) return;
      const isBoss = type === 'boss';
      const def = isBoss ? G.BOSS : G.ENEMIES[type] || G.WISP || {};
      const info = THREAT[type] || { d: 1, chips: [] };
      const lines = wrap(def.tip || '', 7.5, ST.body, 212);
      const pw = 250, ph = 176 + (lines.length - 1) * 10;
      const px = Math.round(W / 2 - pw / 2), py = Math.round((H - ph) / 2 + 9);
      const ct = g.cardT || 0, sc = scl();
      // drops in, then swings to rest on its chains (a pure translation keeps every blit 1:1)
      const drop = Math.round((1 - outBack(ct / 0.45, 1.3)) * -(py + ph + 12) * sc) / sc;
      const swing = Math.round(7 * Math.sin(ct * 4.4) * Math.exp(-ct * 1.9) * sc) / sc;
      const CX = 98;
      for (const sx of [-CX, CX]) chain(c, W / 2 + sx, -8, W / 2 + sx + swing, py + 6 + drop);
      c.save();
      c.translate(swing, drop);
      tablet(c, px, py, pw, ph, 'slab');
      for (const sx of [-CX, CX]) blit(c, bracketE(), W / 2 + sx - 6, py + 1);
      // spotlight window
      const ww = 172, wh = 88, wx = Math.round(W / 2 - ww / 2), wy = py + 17;
      blit(c, spotBgE(ww, wh, isBoss), wx, wy);
      c.save(); rr(c, wx + 1, wy + 1, ww - 2, wh - 2, 5); c.clip();
      // slow-turning light rays: vector wedges with one shared gradient (no rotated image blits)
      c.save(); c.translate(W / 2, wy + wh * 0.52); c.rotate(g.t * 0.35);
      c.fillStyle = rayGrad(c, isBoss); c.beginPath();
      for (let i = 0; i < 14; i++) { const a0 = (i / 14) * TAU; c.moveTo(0, 0); c.arc(0, 0, 100, a0, a0 + TAU / 34); c.closePath(); }
      c.fill(); c.restore();
      const fy = wy + wh - 14;
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.beginPath(); c.ellipse(W / 2, fy + 0.5, isBoss ? 46 : 27, 4.5, 0, 0, TAU); c.fill();
      c.translate(W / 2, fy);
      if (isBoss) {
        c.scale(1.12, 1.12);
        if (A.bossPreview) A.bossPreview(c, g.t);
      } else {
        // posed: a little hop (or hover) with squash, a slow lean, lit from the spotlight above
        const fly = type === 'sting' || type === 'bat';
        const hop = fly ? -6 - Math.sin(g.t * 3) * 2 : -Math.abs(Math.sin(g.t * 3.2)) * 2.2;
        const sq = fly ? 1 : 1 + 0.05 * Math.sin(g.t * 6.4);
        c.rotate(0.05 * Math.sin(g.t * 2.1));
        const pe = portrait(type, g.t);
        if (pe) {
          c.scale(2 - sq, sq);
          c.drawImage(pe.e.cv, -pe.e.w / 2, hop - pe.e.h + 2, pe.e.w, pe.e.h);
        } else {
          const sc = clamp(48 / (def.h || 12), 3, 4);
          c.scale(sc * (2 - sq), sc * sq);
          A.enemyPreview(c, type, 0, hop / sc, g.t);
        }
      }
      c.restore();
      blit(c, spotFrameE(ww, wh), wx - 6, wy - 6);
      // danger rating, stamped onto the window's corner
      const dl = 'DANGER', dw = tw(dl, 5.5, ST.bodyB), sw = dw + 3 * 8 + 12;
      const dx = wx + ww - sw - 3, dy = wy + wh - 1;
      blit(c, pillE(sw, 11, '#ff5a4a'), dx - 3, dy - 5.5 - 3);
      T(c, dl, dx + 6, dy, 5.5, ST.bodyB, 'left');
      for (let i = 0; i < 3; i++) icon(c, i < info.d ? 'skull' : 'skullOff', dx + 8 + dw + 2 + i * 8, dy, 7, 'center');
      ribbon(c, W / 2, py + 3, 116, 15, 'red', 1);
      T(c, isBoss ? 'THE BOSS!' : 'NEW THREAT!', W / 2, py + 3.3, 9, ST.ribbon, 'center');
      const ny = wy + wh + 15;
      T(c, def.name || type.toUpperCase(), W / 2, ny, 17, isBoss ? ST.red : ST.logo, 'center');
      // role chips
      if (info.chips.length) {
        const cw = info.chips.map(([, lab]) => Math.ceil(tw(lab, 6.5, ST.bodyB) + 24));
        let cx = W / 2 - (cw.reduce((a, b) => a + b, 0) + (cw.length - 1) * 5) / 2;
        const cy = ny + 17;
        info.chips.forEach(([ic, lab], i) => {
          blit(c, pillE(cw[i], 13, i ? '#ffd34a' : '#62e6d4'), cx - 3, cy - 6.5 - 3);
          icon(c, ic, cx + 11, cy, 9, 'center');
          T(c, lab, cx + 18, cy + 0.2, 6.5, ST.bodyB, 'left');
          cx += cw[i] + 5;
        });
      }
      lines.forEach((l, i) => T(c, l, W / 2, ny + 33 + i * 10, 7.5, ST.body, 'center'));
      if (ct > 0.35) T(c, 'PRESS JUMP', W / 2, py + ph - 11, 7, ST.bodyGold, 'center', clamp((ct - 0.35) / 0.2, 0, 1) * pulse(g.t, 0.6));
      if (g.cards.length > 1) T(c, `+${g.cards.length - 1} MORE`, px + pw - 14, py + ph - 11, 6, ST.bodyDim, 'right');
      c.restore();
    },
    shopIcon(it) {
      const n = (it.id || it.name || '').toUpperCase();
      if (it.done || /CONTINUE/.test(n)) return 'arrow';
      if (/LIFE/.test(n)) return 'heart';
      if (/QUAKE/.test(n)) return 'quake';
      if (/SHIELD|BUBBLE/.test(n)) return 'bubble';
      if (/SWIFT|SPEED/.test(n)) return 'boot';
      if (/SPRING|JUMP/.test(n)) return 'spring';
      if (/HEAVY|HEAD/.test(n)) return 'heavy';
      return 'star';
    },
    // what the team already owns of an item: [filled, max] level pips, or a count
    shopOwned(it) {
      const g = G.Game, u = g.upgrades || {}, n = (it.name || '').toUpperCase();
      if (/LIFE/.test(n)) return { count: g.lives | 0 };
      if (/QUAKE/.test(n)) return { lv: clamp(g.quake | 0, 0, 3), max: 3 };
      if (/SHIELD|BUBBLE/.test(n)) return { lv: g.shieldNext ? 1 : 0, max: 1 };
      if (/SWIFT|SPEED/.test(n)) return { lv: u.swift | 0, max: 2 };
      if (/SPRING|JUMP/.test(n)) return { lv: u.boots | 0, max: 1 };
      if (/HEAVY|HEAD/.test(n)) return { lv: u.heavy | 0, max: 2 };
      return null;
    },
    // GLIMMER SHOP: a 3 x 2 grid of item tiles (supplies on top, permanent upgrades below) with
    // big icons, owned-level pips and coin cost badges, a detail strip for the selected item and
    // a wide green CONTINUE button. ↑↓ steps through the tiles in reading order.
    drawShop(c) {
      const g = G.Game;
      const items = g.shopItems();
      const n = items.length, cont = items.findIndex((it) => it.done);
      const tiles = items.filter((it) => !it.done);
      const pw = 326, ph = 230, px = Math.round(W / 2 - pw / 2), py = 24;
      const k = outBack((g.shopT || 1) / 0.3, 1.8);
      c.save(); c.translate(W / 2, py + ph / 2); c.scale(k, k); c.translate(-W / 2, -(py + ph / 2));
      panel(c, px, py, pw, ph);
      T(c, "THE GLIMMER-TRADER'S NOOK", W / 2, py + 16, 12, ST.logo, 'center');
      // the purse: the only glimmer readout on screen while shopping (the HUD plate steps aside)
      const cs = String(g.coins | 0), lab = 'GLIMMERS TO SPEND';
      const pwid = Math.ceil(10 + 3 + tw(cs, 10, ST.gold) + 6 + tw(lab, 6, ST.bodyDim) + 18);
      blit(c, pillE(pwid, 13, '#ffd34a'), W / 2 - pwid / 2 - 3, py + 31.5 - 6.5 - 3);
      let wx = W / 2 - pwid / 2 + 9;
      wx += icon(c, 'coin', wx, py + 31.5, 9) + 3;
      wx += T(c, cs, wx, py + 31.5, 10, ST.gold, 'left') + 6;
      T(c, lab, wx, py + 31.8, 6, ST.bodyDim, 'left');
      const sel = clamp(g.shopIdx | 0, 0, n - 1), selIt = items[sel];
      const TWD = 94, THT = 55, GAP = 7, gx0 = W / 2 - (TWD * 3 + GAP * 2) / 2, gy0 = py + 42;
      let curX = 0, curY = 0;
      tiles.forEach((it, i) => {
        const col = i % 3, row = (i / 3) | 0;
        const tx = gx0 + col * (TWD + GAP), ty = gy0 + row * (THT + 6);
        const on = it === selIt;
        if (on) { curX = tx; curY = ty; }
        this.shopTile(c, it, tx, ty, TWD, THT, on);
      });
      // detail strip for the selected item
      const dx = gx0, dy = gy0 + THT * 2 + 6 + 6, dw = TWD * 3 + GAP * 2, dh = 27;
      well(c, dx, dy, dw, dh, 5, 'rgba(255,200,110,0.16)');
      const dIc = this.shopIcon(selIt), dDim = !selIt.ok;
      icon(c, dIc, dx + 17, dy + dh / 2, 17, 'center', dDim ? 0.5 : 1);
      T(c, selIt.name, dx + 32, dy + 9.5, 9.5, selIt.done ? ST.green : dDim ? ST.dimH : ST.gold, 'left');
      const nextW = g.wave + 2, nextDef = G.WAVES[g.wave + 1];
      const nextLab = nextDef && nextDef.boss ? 'THE FINAL WAVE' : `WAVE ${nextW}`;
      const desc = selIt.done ? `${selIt.desc || 'Onward'}: ${nextLab}` : selIt.desc || '';
      T(c, desc, dx + 32, dy + 19.5, 6.8, ST.body, 'left');
      // status on the right: the shop's last message wins, then buy / need / maxed
      const rx = dx + dw - 9, ry = dy + dh / 2;
      if (g.shopMsg) T(c, g.shopMsg, rx, ry, 7.2, /Bought/.test(g.shopMsg) ? ST.bodyGreen : ST.bodyPink, 'right');
      else if (selIt.done) T(c, 'JUMP: GO!', rx, ry, 8, ST.green, 'right', pulse(g.t, 0.7));
      else if (!selIt.ok) T(c, 'MAXED OUT', rx, ry, 8, ST.teal, 'right');
      else if (g.coins >= selIt.cost) T(c, 'JUMP TO BUY', rx, ry, 8, ST.gold, 'right', pulse(g.t, 0.7));
      else {
        const need = selIt.cost - (g.coins | 0);
        const w1 = T(c, `NEED ${need} MORE`, rx, ry, 7.5, ST.pink, 'right');
        icon(c, 'lock', rx - w1 - 3, ry, 8, 'right');
      }
      // CONTINUE: a wide green button, always in view
      const bw = 150, bh = 17, bx = W / 2 - bw / 2, by = dy + dh + 7;
      const cOn = sel === cont;
      blit(c, cached(`contbtn:${bw}x${bh}`, bw + 8, bh + 8, (g2, cw, ch, s) => {
        const X = 4, Y = 4;
        g2.save(); g2.shadowColor = 'rgba(0,0,0,0.7)'; g2.shadowBlur = 3 * s; g2.shadowOffsetY = 1.2 * s;
        rr(g2, X, Y, bw, bh, bh / 2); g2.fillStyle = PAL.line; g2.fill(); g2.restore();
        let gr = g2.createLinearGradient(0, Y, 0, Y + bh);
        gr.addColorStop(0, '#7ff0a8'); gr.addColorStop(0.45, '#2fa860'); gr.addColorStop(1, '#16603a');
        rr(g2, X + 0.6, Y + 0.6, bw - 1.2, bh - 1.2, bh / 2 - 0.6); g2.fillStyle = gr; g2.fill();
        gr = g2.createLinearGradient(0, Y, 0, Y + bh);
        gr.addColorStop(0, '#1e5a3a'); gr.addColorStop(1, '#0c2c1c');
        rr(g2, X + 2, Y + 2, bw - 4, bh - 4, bh / 2 - 2); g2.fillStyle = gr; g2.fill();
        g2.fillStyle = 'rgba(255,255,255,0.12)'; rr(g2, X + 5, Y + 2.6, bw - 10, bh * 0.28, 3); g2.fill();
        rr(g2, X + 0.6, Y + 0.6, bw - 1.2, bh - 1.2, bh / 2 - 0.6); g2.lineWidth = 1; g2.strokeStyle = PAL.line; g2.stroke();
      }), bx - 4, by - 4);
      if (cOn) selFrame(c, bx - 1, by - 1, bw + 2, bh + 2, 0.9);
      const cl = 'CONTINUE', clw = tw(cl, 9.5, ST.green), cy2 = by + bh / 2 + 0.2;
      const ax = Math.sin(g.t * 6) * (cOn ? 1.6 : 0.6);
      T(c, cl, W / 2 - 8, cy2, 9.5, ST.green, 'center');
      icon(c, 'arrow', W / 2 - 8 + clw / 2 + 5 + ax, cy2, 9);
      T(c, nextLab, bx + bw - 9, cy2 + 0.2, 6, ST.bodyGreen, 'right', 0.85);
      if (cOn) { curX = bx - 10; curY = by + bh / 2 - 9; }
      // hero-head cursor on the selected tile's corner (or beside CONTINUE)
      const bob = Math.sin(g.t * 6) * 1.2;
      if (cOn) medallion(c, 0, bx - 9 + bob, by + bh / 2, 7.5);
      else medallion(c, 0, curX + 3 + bob * 0.5, curY + 3 - Math.abs(bob) * 0.6, 7.5);
      T(c, '↑↓ CHOOSE  ·  JUMP BUY', W / 2, py + ph - 9.5, 6, ST.bodyDim, 'center');
      c.restore();
    },
    shopTile(c, it, x, y, w, h, on) {
      const g = G.Game, maxed = !it.ok, afford = g.coins >= it.cost;
      blit(c, shopTileE(w, h, maxed ? 2 : on ? 1 : 0), x - 4, y - 4);
      if (on) selFrame(c, x - 0.5, y - 0.5, w + 1, h + 1);
      const ic = this.shopIcon(it), cx = x + w / 2;
      const lift = on ? -1.5 - Math.abs(Math.sin(g.t * 5)) * 1.6 : 0;
      // a soft pedestal glow under the icon
      if (!maxed) {
        const a0 = c.globalAlpha; c.globalAlpha = a0 * (on ? 0.55 : 0.3);
        const ge = comboGlowE(1); c.drawImage(ge.cv, cx - 18, y + 5, 36, 30); c.globalAlpha = a0;
      }
      icon(c, ic, cx, y + 19 + lift, ic === 'boot' ? 24 : 22, 'center', maxed ? 0.45 : afford || on ? 1 : 0.8);
      if (on && !maxed) sparkle(c, cx + 13, y + 9 + lift, 2.6 + Math.sin(g.t * 5), 0.85, '#fff3c4');
      T(c, it.name, cx, y + 36.5, 7.2, maxed ? ST.dimH : on ? ST.gold : ST.lilac, 'center');
      // owned: level pips (or the life count) in the top-right corner
      const own = this.shopOwned(it);
      if (own && own.max) {
        for (let i = 0; i < own.max; i++) icon(c, i < own.lv ? 'pipOn' : 'pipHollow', x + w - 7 - (own.max - 1 - i) * 6, y + 7, 5.5, 'center');
      } else if (own && own.count != null) {
        const s = `x${own.count}`, sw = tw(s, 6, ST.bodyPink);
        icon(c, 'heart', x + w - 6 - sw - 1.5, y + 7, 6, 'right');
        T(c, s, x + w - 5, y + 7.2, 6, ST.bodyPink, 'right');
      }
      // cost badge (coin + price), or the MAXED stamp
      const by = y + h - 8.5;
      if (maxed) {
        const mw = tw('MAXED', 6.5, ST.bodyB) + 14;
        blit(c, pillE(mw, 11, '#62e6d4'), cx - mw / 2 - 3, by - 5.5 - 3);
        T(c, 'MAXED', cx, by + 0.2, 6.5, ST.bodyB, 'center');
      } else {
        const cs = String(it.cost), st = afford ? ST.gold : ST.red;
        const bw = Math.ceil(7 + 2 + tw(cs, 8, st) + 12 + (afford ? 0 : 7));
        blit(c, pillE(bw, 11, afford ? '#ffd34a' : '#ff5a4a'), cx - bw / 2 - 3, by - 5.5 - 3);
        let bx = cx - bw / 2 + 6;
        if (!afford) bx += icon(c, 'lock', bx, by, 7) + 1.5;
        bx += icon(c, 'coin', bx, by, 7.5) + 2;
        T(c, cs, bx, by + 0.2, 8, st, 'left');
      }
    },
    drawPause(c) {
      const g = G.Game;
      const pw = 172, ph = 104, px = W / 2 - pw / 2, py = 78;
      panel(c, px, py, pw, ph);
      T(c, 'PAUSED', W / 2, py + 19, 17, ST.logo, 'center');
      divider(c, W / 2, py + 33, pw - 50);
      const rows = [[['ESC', 'P'], 'RESUME'], [['Q'], 'QUIT TO TITLE'], [['M'], 'SOUND ON / OFF']];
      rows.forEach(([keys, lab], i) => {
        const y = py + 48 + i * 15;
        let kx = W / 2 - 6;
        for (let j = keys.length - 1; j >= 0; j--) {
          kx -= keycap(c, keys[j], kx, y, 'right');
          if (j > 0) { kx -= 2; T(c, '/', kx - 1.5, y, 6.5, ST.bodyDim, 'center'); kx -= 5; }
        }
        T(c, lab, W / 2 + 2, y, 8, i === 0 ? ST.gold : ST.lilac, 'left');
      });
      return g;
    },
    drawTitle(c) {
      const g = G.Game, t = g.t;
      if (G.IMG && G.IMG.logo) {
        const L = G.IMG.logo, lw = 220, lh = Math.round(lw * L.height / L.width);
        const e = cached('logo', lw, lh, (g2) => g2.drawImage(L, 0, 0, lw, lh));
        blit(c, e, W / 2 - lw / 2, 40 - lh / 2 + Math.sin(t * 2) * 2);
      } else {
        T(c, 'THUNKLINGS', W / 2, 40 + Math.sin(t * 2) * 2, 40, ST.logo, 'center');
      }
      this.drawTitleMenu(c);
    },
    drawTitleMenu(c) {
      const g = G.Game, t = g.t;
      T(c, 'BONK  ·  KICK  ·  SURVIVE THE HOLLOW', W / 2, 79, 7.5, ST.bodyB, 'center');
      const opts = ['1 PLAYER', '2 PLAYERS (CO-OP)', 'DIFFICULTY', 'HOW TO PLAY'];
      const pw = 164, ph = 76, px = W / 2 - pw / 2, py = 88;
      // a soft pool of shadow and two crystal glints seat the menu slab in the open cave
      blit(c, menuHaloE(pw, ph + 30), px - 44, py - 36);
      panel(c, px, py, pw, ph);
      const sel = clamp(g.menuIdx | 0, 0, 3);
      opts.forEach((o, i) => {
        const y = py + 15 + i * 15.5, on = i === sel;
        if (on) selFrame(c, px + 12, y - 6.5, pw - 24, 13);
        const st = on ? ST.gold : ST.lilac, size = on ? 10 : 8.5;
        if (i === 2) {
          const lab = 'DIFFICULTY:', val = (g.diff && g.diff.label) || 'NORMAL';
          const lw = tw(lab, 7, ST.bodyDim), vw = tw(val, size, st), aw = on ? 9 : 0;
          const x0 = W / 2 - (lw + 4 + aw + vw + aw) / 2;
          T(c, lab, x0, y + 0.3, 7, on ? ST.bodyGold : ST.bodyDim, 'left');
          const vx = x0 + lw + 4 + aw;
          T(c, val, vx, y, size, st, 'left');
          if (on) {
            const bob = Math.sin(t * 6) * 0.8;
            this.tri(c, vx - 5 - bob, y, -1); this.tri(c, vx + vw + 5 + bob, y, 1);
          }
        } else T(c, o, W / 2, y, size, st, 'center');
      });
      medallion(c, sel === 1 && Math.floor(t * 1.5) % 2 ? 1 : 0, px + 4 + Math.sin(t * 6) * 1.2, py + 15 + sel * 15.5, 7.5);
      // high score plaque
      const hi = String(g.hiscore | 0);
      const hw = Math.ceil((12 + tw('HI', 7, ST.bodyGold) + 3 + tw(hi, 9.5, ST.green) + 14) / 4) * 4;
      panel(c, W / 2 - hw / 2, py + ph + 7, hw, 16, P_HUD);
      let hx = W / 2 - hw / 2 + 7;
      hx += icon(c, 'crown', hx, py + ph + 15.3, 8) + 3;
      hx += T(c, 'HI', hx, py + ph + 15.3, 7, ST.bodyGold, 'left') + 3;
      T(c, hi, hx, py + ph + 15.3, 9.5, ST.green, 'left');
      this.controlsStrip(c, 258);
    },
    tri(c, x, y, d) {
      c.beginPath(); c.moveTo(x + d * 3, y); c.lineTo(x - d * 1.5, y - 3.2); c.lineTo(x - d * 1.5, y + 3.2); c.closePath();
      c.lineWidth = 1.2; c.strokeStyle = PAL.line; c.stroke(); c.fillStyle = '#ffd34a'; c.fill();
    },
    controlsStrip(c, y) {
      // [tag, keys..., word] groups, high contrast keycaps on a dark stone strip
      const groups = [
        ['P1', 0, ['A', 'D'], 'move', ['W', 'SPACE'], 'jump'],
        ['P2', 1, ['←', '→'], 'move', ['↑'], 'jump'],
        [null, 0, ['M'], 'mute', ['ESC'], 'pause'],
      ];
      const SZ = 6.5;
      const keyW = (k) => Math.max(8, Math.round(tw(k, 6, ST.key) + 5));
      const segW = (keys, word) => keys.reduce((s, k) => s + keyW(k) + 1.5, 0) + 1.5 + tw(word, SZ, ST.body);
      let total = 0;
      const ws = groups.map(([tag, , k1, w1, k2, w2]) => (tag ? tw(tag, 7.5, P_TAG[0]) + 4 : 0) + segW(k1, w1) + 6 + segW(k2, w2));
      ws.forEach((w) => (total += w));
      const gpad = tw('GAMEPADS OK', SZ, ST.bodyGreen);
      total += gpad + 16 * 3;
      const w = Math.ceil((total + 20) / 4) * 4, h = 15;
      panel(c, W / 2 - w / 2, y - h / 2, w, h, { rim: 2, r: 5, mossK: 0.5, crystals: 'tl tr', ck: 0.45 });
      let x = W / 2 - total / 2;
      const seg = (keys, word) => {
        keys.forEach((k) => { x += keycap(c, k, x, y) + 1.5; });
        x += 1.5; x += T(c, word, x, y, SZ, ST.body, 'left');
      };
      groups.forEach(([tag, pi, k1, w1, k2, w2]) => {
        if (tag) x += T(c, tag, x, y, 7.5, P_TAG[pi], 'left') + 4;
        seg(k1, w1); x += 6; seg(k2, w2);
        x += 8; c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(x - 0.4, y - 4, 0.8, 8); x += 8;
      });
      T(c, 'GAMEPADS OK', x, y, SZ, ST.bodyGreen, 'left');
    },
    drawHelp(c) {
      const g = G.Game;
      this.shade(c, 1, 0.1);
      const pw = 424, ph = 226, px = W / 2 - pw / 2, py = 24;
      panel(c, px, py, pw, ph);
      T(c, 'HOW TO PLAY', W / 2, py + 17, 15, ST.logo, 'center');
      divider(c, W / 2, py + 30, pw - 80);
      const L = [
        ['grub', 'Critters crawl out of the top burrows and work their way down.'],
        ['heavy', "You can't stomp them. Jump into the ledge UNDER a critter to bonk it."],
        ['star', 'Bonked critters flip over. Touch them to KICK them away.'],
        ['hourglass', 'Wait too long and they wake up angrier and faster.'],
        ['pipOn', 'Kicked critters smash others: chain kicks for x2, x4, x8 points.'],
        ['quake', 'Bonk the QUAKE STONE (center) to flip every grounded critter. 3 uses.'],
        ['coin', 'Collect glimmers. Spend them in the shop after bonus waves.'],
        ['gem_mega', 'Gems: blue SHIELD · white SWIFT · purple MEGA BONK · orange QUAKE'],
        ['arrow', 'The left and right edges wrap around.'],
        ['crown', 'Survive 11 waves, then topple GORGEMAW, the Hollow King.'],
      ];
      L.forEach(([ic, s], i) => {
        const y = py + 43 + i * 15.5;
        icon(c, ic, px + 26, y, 9, 'center');
        T(c, s, px + 36, y, 7.2, i === L.length - 1 ? ST.bodyPink : ST.body, 'left');
      });
      T(c, 'PRESS JUMP TO GO BACK', W / 2, py + ph - 11, 7, ST.bodyGold, 'center', pulse(g.t));
    },

    // ---------------------------------------------------------------- end screens
    newBestBadge(c, x, y, t0, t, side = 1) {
      const k = outBack((t - t0) / 0.3, 3);
      if (k <= 0) return;
      c.save(); c.translate(x, y); c.rotate(side * 0.2 + Math.sin(t * 3) * 0.03); c.scale(k, k);
      const e = cached('nbbadge', 60, 30, (g) => {
        const cx = 30, cy = 15;
        g.beginPath();
        for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU, r = i % 2 ? 11.5 : 14.5; g.lineTo(cx + Math.cos(a) * r * 1.95, cy + Math.sin(a) * r); }
        g.closePath(); g.lineWidth = 1.4; g.strokeStyle = PAL.line; g.stroke();
        const gr = g.createLinearGradient(0, 2, 0, 28); gr.addColorStop(0, '#ff9a6a'); gr.addColorStop(0.5, '#e8304a'); gr.addColorStop(1, '#9a1434');
        g.fillStyle = gr; g.fill();
        g.strokeStyle = '#ffd36a'; g.lineWidth = 0.7; g.beginPath(); g.ellipse(cx, cy, 20, 9.5, 0, 0, TAU); g.stroke();
      });
      c.drawImage(e.cv, -30, -15, 60, 30);
      T(c, 'NEW', 0, -4.2, 7, ST.gold, 'center');
      T(c, 'HIGH SCORE!', 0, 4, 6.5, ST.ribbon, 'center');
      c.restore();
    },
    drawGameOver(c) {
      const g = G.Game, gt = g.goT || 0;
      const info = runInfo();
      const pw = 240, ph = 134, px = W / 2 - pw / 2, py = 66;
      const k = outBack(gt / 0.4, 1.8);
      c.save(); c.translate(W / 2, py + ph / 2); c.scale(k, k); c.translate(-W / 2, -(py + ph / 2));
      tablet(c, px, py, pw, ph, 'cracked');
      T(c, 'GAME OVER', W / 2, py + 22, 26, ST.red, 'center');
      const wave = g.reachedWave != null ? g.reachedWave : g.wave + 1;
      const title = g.reachedTitle || (g.def && g.def.title) || '';
      const rl = `Reached wave ${wave}`, rt = title ? ` – ${title}` : '';
      const w1 = tw(rl, 7.5, ST.bodyB), w2 = rt ? tw(rt, 7.5, ST.bodyGold) : 0;
      T(c, rl, W / 2 - (w1 + w2) / 2, py + 43, 7.5, ST.bodyB, 'left');
      if (rt) T(c, rt, W / 2 - (w1 + w2) / 2 + w1, py + 43, 7.5, ST.bodyGold, 'left');
      divider(c, W / 2, py + 53, pw - 60);
      // score + best
      T(c, 'SCORE', W / 2 - 52, py + 63, 6.5, ST.bodyDim, 'center');
      T(c, String(g.teamScore), W / 2 - 52, py + 77, 15, ST.white, 'center');
      T(c, 'BEST', W / 2 + 52, py + 63, 6.5, ST.bodyDim, 'center');
      T(c, String(info.best), W / 2 + 52, py + 77, 15, ST.gold, 'center');
      c.fillStyle = 'rgba(6,2,12,0.7)'; c.fillRect(W / 2 - 0.5, py + 59, 1, 25);
      // a compact run summary
      const chips = [['grub', `${info.kicks} critters`], ['star', info.bestMult > 1 ? `best x${info.bestMult}` : 'no combos'], ['hourglass', fmtTime(info.time)]];
      if (g.loop > 0) chips.unshift(['crown', `loop ${g.loop + 1}`]);
      let cw = -10;
      for (const [, v] of chips) cw += 11 + tw(v, 6.5, ST.body) + 10;
      let cx = W / 2 - cw / 2;
      const cyy = py + 97;
      c.fillStyle = 'rgba(0,0,0,0.22)'; rr(c, W / 2 - cw / 2 - 6, cyy - 6, cw + 12, 12, 4); c.fill();
      for (const [ic, v] of chips) { cx += icon(c, ic, cx, cyy, 8) + 3; cx += T(c, v, cx, cyy, 6.5, ST.body, 'left') + 10; }
      if (info.newBest) this.newBestBadge(c, px + 18, py + 8, 0.5, gt, -1);
      if (gt > 1.0) {
        const a = clamp((gt - 1.0) / 0.25, 0, 1) * pulse(g.t, 0.6);
        T(c, 'PRESS JUMP TO RETRY  ·  ESC FOR TITLE', W / 2, py + ph - 14, 7, ST.bodyGold, 'center', a);
      }
      c.restore();
    },
    // REALM CLEARED: the hero(es) leap on the left in a golden sunburst, holding Gorgemaw's
    // crystal crown aloft in a fountain of gems; on the right the arched results tablet under a
    // trophy roundel, the title on a banner draped across it, then the score and the run's stats.
    drawVictory(c) {
      const g = G.Game, vt = g.victoryT || 0;
      const info = runInfo();
      const pw = 252, ph = 212, px = W / 2 - pw / 2, py = 38, TX = px + pw / 2;
      this.victoryRect = { x: px, y: py, w: pw, h: ph }; // fx.js aims its celebration at the open side columns
      // the heroes take the side columns the tablet leaves open (P1 left with the crown; in
      // co-op P2 right with the trophy)
      this.victoryStage(c, 0, 58, 132, vt);
      if (g.players.length > 1) this.victoryStage(c, 1, W - 58, 132, vt);
      else this.victoryStage(c, -1, W - 58, 132, vt);
      const k = outBack(vt / 0.45, 1.6);
      c.save(); c.translate(TX, py + ph / 2); c.scale(k, k); c.translate(-TX, -(py + ph / 2));
      tablet(c, px, py, pw, ph, 'arch');
      // celebratory twinkles in the arch
      for (let i = 0; i < 8; i++) {
        const ph2 = g.t * 2.5 + i * 1.3;
        const sx = px + 34 + ((i * 53) % (pw - 68)), sy = py + 26 + ((i * 29) % 22);
        sparkle(c, sx, sy, 2.4 + 1.6 * Math.sin(ph2), 0.35 + 0.35 * Math.sin(ph2), i % 3 ? '#ffe9a0' : '#9ff5e8');
      }
      const ce = crownEmblemE(), bob = Math.sin(g.t * 2.2) * 0.8;
      blit(c, ce, TX - 30, py + 8 - 25 + bob);
      for (let i = 0; i < 4; i++) {
        const ph2 = g.t * 3 + i * 1.7;
        glint(c, TX + [-19, 18, 3, -6][i], py - 9 + [8, 1, -8, -3][i] + bob, 3.2 + 1.6 * Math.sin(ph2), 0.55 + 0.45 * Math.sin(ph2), i % 2 ? '#9ff5e8' : '#ffe08a');
      }
      const ty = py + 43, tk = outBack((vt - 0.15) / 0.35, 2.2);
      ribbon(c, TX, ty, 218, 26, 'plum', clamp(outBack((vt - 0.05) / 0.35, 1.4), 0, 1.2));
      T(c, 'REALM CLEARED!', TX, ty - 0.5, 21, ST.logo, 'center', 1, tk);
      // glints flare along the title
      if (tk > 0.6) {
        for (let i = 0; i < 5; i++) {
          const ph2 = g.t * 2.7 + i * 2.3, a = 0.5 + 0.5 * Math.sin(ph2);
          glint(c, TX - 92 + i * 46 + ((i * 17) % 9), ty - 12 + ((i * 23) % 22), 2.6 + 2.4 * a, a, i % 2 ? '#ffffff' : '#ffe08a');
        }
      }
      T(c, 'GORGEMAW, THE HOLLOW KING, IS TOPPLED', TX, py + 64, 6.5, ST.bodyDim, 'center');
      const sc = Math.floor(g.teamScore * outCubic((vt - 0.35) / 0.9));
      T(c, 'SCORE', TX, py + 76, 6.5, ST.bodyGold, 'center');
      T(c, String(Math.max(0, sc)), TX, py + 90, 17, ST.white, 'center');
      divider(c, TX, py + 103, pw - 70);
      const rows = [
        ['flag', 'Waves cleared', `${Math.max(info.waves, g.wave + 1)} / ${G.WAVES.length}`, ST.white],
        ['grub', 'Critters knocked out', String(info.kicks), ST.white],
        ['star', 'Best combo', info.bestMult > 1 ? `x${info.bestMult}` : '—', info.bestMult >= 8 ? ST.combo[3] : ST.gold],
        ['coin', 'Glimmers found', String(info.glim), ST.gold],
        ['hourglass', 'Time', fmtTime(info.time), ST.lilac],
      ];
      const rx0 = px + 46, rx1 = px + pw - 46;
      rows.forEach(([ic, lab, val, st], i) => {
        const a = clamp((vt - 0.6 - i * 0.12) / 0.18, 0, 1);
        if (a <= 0) return;
        const y = py + 113 + i * 12, off = (1 - a) * 10;
        c.fillStyle = i % 2 ? `rgba(255,255,255,${0.03 * a})` : `rgba(0,0,0,${0.18 * a})`;
        c.fillRect(rx0 - 8, y - 5.5, rx1 - rx0 + 16, 11);
        icon(c, ic, rx0 - off, y, 8.5, 'center', a);
        T(c, lab, rx0 + 9 - off, y, 7, ST.body, 'left', a);
        T(c, val, rx1 + off, y, 8.5, st, 'right', a);
      });
      T(c, 'But the Hollow stirs again… faster, angrier.', TX, py + 177, 6.5, ST.bodyPink, 'center', clamp((vt - 1.4) / 0.3, 0, 1));
      if (vt > 2) T(c, `PRESS JUMP FOR LOOP ${g.loop + 2}`, TX, py + 193, 9, ST.gold, 'center', clamp((vt - 2) / 0.2, 0, 1) * pulse(g.t, 0.65));
      if (info.newBest) this.newBestBadge(c, px + pw - 22, py + 84, 1.2, vt);
      c.restore();
    },
    // a hero bounces in a slow golden sunburst holding up the Hollow King's crown (P1) or the
    // trophy (P2), with a fountain of gems and crisp glints around the prize
    // idx -1: no hero (solo), the trophy hovers alone in P2's column instead
    victoryStage(c, idx, HX, HY, vt) {
      const g = G.Game, t = g.t, ped = idx < 0;
      const ek = outBack(clamp((vt - 0.2 - Math.abs(idx) * 0.12) / 0.5, 0, 1), 1.9);
      if (ek <= 0.01) return;
      const a0 = c.globalAlpha;
      // sunburst: vector wedges sharing one cached gradient (no rotated image blits)
      c.save(); c.translate(HX, HY - 10); c.rotate(t * 0.22 * (idx ? -1 : 1)); c.scale(ek, ek);
      c.globalAlpha = a0 * clamp(vt / 0.5, 0, 1);
      c.fillStyle = vicRayGrad(c); c.beginPath();
      for (let i = 0; i < 16; i++) { const w0 = (i / 16) * TAU; c.moveTo(0, 0); c.arc(0, 0, 104, w0, w0 + TAU / 38); c.closePath(); }
      c.fill(); c.restore();
      const ge = comboGlowE(1);
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = a0 * 0.42 * clamp(ek, 0, 1);
      c.drawImage(ge.cv, HX - 56 * ek, HY - 66 * ek, 112 * ek, 112 * ek);
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = a0;
      const DH = 56;
      const e = ped ? null : heroE(`p${idx + 1}_jump`, DH) || heroE(`p${idx + 1}_idle1`, DH) || heroE(`p${idx + 1}_idle`, DH);
      // a springy victory hop: squash on the ground, stretch in the air
      const b = ped ? 0 : Math.abs(Math.sin(t * 3.3 + idx * 1.35));
      const hop = -b * 9 * ek, sq = ped ? 0 : Math.max(0, 1 - b / 0.22);
      const sx = (1 + 0.07 * sq) * ek, sy = (1 - 0.09 * sq + 0.04 * (1 - sq) * b) * ek;
      const feet = HY + DH * 0.55;
      // a soft shadow on the cave floor below
      if (!ped) {
        const shk = clamp(1 + hop / 20, 0.5, 1);
        c.globalAlpha = a0 * 0.4 * ek * shk; c.fillStyle = '#05020a';
        c.beginPath(); c.ellipse(HX, feet + 3, 21 * shk, 3 * shk, 0, 0, TAU); c.fill();
        c.globalAlpha = a0;
      }
      if (e) {
        c.save(); c.translate(HX, feet + hop); c.scale(idx ? -sx : sx, sy);
        c.drawImage(e.cv, -e.w / 2, -e.h + 5, e.w, e.h);
        c.restore();
      }
      // the prize, raised overhead item-get style, with a pulsing golden glow
      const crown = idx === 0;
      const pw0 = crown ? 42 : ped ? 46 : 30;
      const pe = crown ? kingCrownE() : trophyE(pw0);
      const cw = pw0 * ek, chh = cw * (pe.h / pe.w);
      // solo: the trophy hovers alone in the column, bobbing
      const top = ped ? HY + chh * 0.5 + Math.sin(t * 2.4) * 3 : feet + hop - DH * sy;
      const cx = HX + (idx ? -1 : 1), cyB = top + (ped ? 0 : 2.5) * ek;
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = a0 * (0.6 + 0.2 * Math.sin(t * 5 + idx));
      c.drawImage(ge.cv, cx - cw, cyB - chh * 0.5 - cw * 0.85, cw * 2, cw * 1.7);
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = a0;
      c.save(); c.translate(cx, cyB); c.rotate(Math.sin(t * 3.3 + idx) * 0.05);
      c.drawImage(pe.cv, -cw / 2, -chh, cw, chh);
      c.restore();
      // gems fountain off the prize; crisp glints twinkle round it
      if (ek > 0.6) {
        gemBurst(c, cx, cyB - chh * 0.85, t + idx * 0.37, 10, 58);
        for (let i = 0; i < 6; i++) {
          const ph2 = t * 3.1 + i * 1.9 + idx, a = 0.5 + 0.5 * Math.sin(ph2);
          const ang = -Math.PI / 2 + (i - 2.5) * 0.55, rad = cw * 0.72 + (i % 2) * 7;
          glint(c, cx + Math.cos(ang) * rad, cyB - chh * 0.55 + Math.sin(ang) * rad, 2.4 + 2.6 * a, a, i % 3 ? '#ffe08a' : '#9ff5e8');
        }
        for (let i = 0; i < 4; i++) {
          const ph2 = t * 2.3 + i * 2.6 + idx * 2, a = 0.4 + 0.4 * Math.sin(ph2);
          glint(c, HX + [-40, 40, -36, 38][i] * (idx ? -1 : 1), HY + [-26, -8, 34, 26][i], 2 + 1.6 * a, a, i % 2 ? '#d9a8ff' : '#ffffff');
        }
      }
    },
  };
  // a kick's score floater was popped by game.award() just before this event, in the same call
  G.on('kick', (d) => {
    const U = G.UI, f = U._lastPop;
    U._lastPop = null;
    if (!f || !f.roomDue || f.kind !== 'score' || !d || !d.enemy) return;
    try { U.placeKick(f, d); } catch (err) { f.roomDue = true; }
  });
})();
