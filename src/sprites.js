// Painted sprite layer. Loads assets/ and overrides the procedural Art functions
// whenever the matching image is available; anything missing falls back to procedural art.
// Every actor is drawn from a cached, pre-rendered variant (tint -> dark outline -> top rim light,
// at display resolution) so characters pop off the painted plate with zero per-frame filters.
(function () {
  const G = window.G;
  const A = G.Art;
  const W = G.W, H = G.H;
  const M = 8; // overscan margin (logical px): camera shake (max ±7) never exposes the black clear

  const S = 'assets/sprites/';
  const LIST = {
    bg: 'assets/bg.webp', ledge: 'assets/ledge.webp', floor: 'assets/floor.webp', logo: 'assets/logo.webp',
    p1_idle: S + 'p1_idle.webp', p1_run: S + 'p1_run.webp', p1_dead: S + 'p1_dead.webp',
    p2_idle: S + 'p2_idle.webp', p2_run: S + 'p2_run.webp', p2_dead: S + 'p2_dead.webp',
    grub: S + 'grub.webp', quill: S + 'quill.webp', sting: S + 'sting.webp', mole: S + 'mole.webp',
    rime: S + 'rime.webp', bat: S + 'bat.webp', blob: S + 'blob.webp', wisp: S + 'wisp.webp',
    boss: S + 'boss.webp', log: S + 'log.webp', quake: S + 'quake.webp', coin: S + 'coin.webp', bubble: S + 'bubble.webp',
    gem_shield: S + 'gem_shield.webp', gem_swift: S + 'gem_swift.webp', gem_mega: S + 'gem_mega.webp', gem_quake: S + 'gem_quake.webp',
  };
  // Animation frames: assets/sprites/anim/<key>_<frame>.webp. Any missing frame set
  // falls back to the single static sprite above (and its procedural motion).
  const WALK = ['walk1', 'walk2', 'walk3', 'walk4', 'dazed'];
  const ANIM = {
    p1: ['run1', 'run2', 'run3', 'run4', 'idle1', 'idle2', 'jump', 'fall'],
    p2: ['run1', 'run2', 'run3', 'run4', 'idle1', 'idle2', 'jump', 'fall'],
    grub: WALK, quill: WALK, mole: WALK, rime: WALK, blob: WALK,
    sting: ['fly1', 'fly2', 'fly3', 'fly4', 'dazed'],
    bat: ['fly1', 'fly2', 'fly3', 'fly4', 'hang'],
    wisp: ['fx1', 'fx2', 'fx3', 'fx4', 'puff'],
    boss: ['walk1', 'walk2', 'walk3', 'spit', 'leap', 'dazed'],
  };
  for (const [k, frames] of Object.entries(ANIM)) for (const f of frames) LIST[`${k}_${f}`] = `${S}anim/${k}_${f}.webp`;
  // a frame set is only used once *every* frame of it has loaded (no half-animated actors,
  // no undefined reference frames on slow connections)
  const setReady = {};
  const ready = (k) => setReady[k] || (setReady[k] = !!ANIM[k] && ANIM[k].every((f) => IMG[`${k}_${f}`]));
  const has = (k, f) => !!IMG[`${k}_${f}`] && ready(k);
  const fr = (k, f) => IMG[`${k}_${f}`];
  const cycle = (k, base, n, phase) => { const f = `${base}${(Math.floor(phase) % n + n) % n + 1}`; return has(k, f) ? f : null; };

  const IMG = (G.IMG = {});
  // load status, so the QA harness (and a future loading screen) can wait for art
  const ASSETS = (G.ASSETS = { total: 0, loaded: 0, failed: [] });
  for (const [k, src] of Object.entries(LIST)) {
    const im = new Image();
    ASSETS.total++;
    im.onload = () => { IMG[k] = im; ASSETS.loaded++; };
    im.onerror = () => { ASSETS.failed.push(src); if (!src.includes('/anim/')) console.warn('[thunk] missing asset, using procedural art:', src); };
    im.src = src;
  }
  const assetsDone = () => ASSETS.loaded + ASSETS.failed.length >= ASSETS.total;
  const sc = () => (G.Main && G.Main.scale) || 1;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  // ------------------------------------------------------------- outlined variant cache
  // variant(): tint first, then a dark ~1 logical px outline, then a soft light rim on the
  // top/left inner edge. aura(): a shape-following coloured glow drawn additively behind.
  // No pixel readback (works from file://), one canvas per (frame, size, tint, display scale).
  const OUT = 0.9, OUT_COL = '#12061a', RIM_COL = '#fff4e0', RIM_A = 0.42;
  const vCache = new Map();
  let vScale = 0;
  const scr = [];
  function scratch(i, w, h) {
    let cv = scr[i];
    if (!cv) cv = scr[i] = document.createElement('canvas');
    if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
    const g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.shadowBlur = 0; g.shadowColor = 'rgba(0,0,0,0)'; g.filter = 'none';
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.clearRect(0, 0, cv.width, cv.height);
    return g;
  }
  function checkScale() { const s = sc(); if (s !== vScale) { vCache.clear(); vScale = s; queue.length = 0; queued.clear(); } return s; }

  // ------------------------------------------------------------- colour-key masks
  // The boss escalates by phase: its crystal spines run hot, its irises turn blood red and glowing
  // magma cracks split its hide. Spines (blue >> red) and irises (red >> blue) are keyed with
  // SVG colour-matrix filters, baked once into cached variants (no pixel readback, so it works
  // from file://). Feature-detected with an untainted probe; without it the boss only glows.
  let keyOK = null;
  function keyFilters() {
    if (keyOK !== null) return keyOK;
    keyOK = false;
    try {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
      const mk = (id, vals) => {
        const f = document.createElementNS(ns, 'filter');
        f.setAttribute('id', id); f.setAttribute('color-interpolation-filters', 'sRGB');
        const m = document.createElementNS(ns, 'feColorMatrix');
        m.setAttribute('type', 'matrix'); m.setAttribute('values', vals);
        f.appendChild(m); svg.appendChild(f);
      };
      mk('thkCryst', '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -4 0 4 0 -0.24'); // alpha = 4 (B - R) - 0.24
      mk('thkIris', '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  3 0 -3 0 -1.2');   // alpha = 3 (R - B) - 1.2
      (document.body || document.documentElement).appendChild(svg);
      const a = document.createElement('canvas'); a.width = 2; a.height = 1;
      const ga = a.getContext('2d');
      ga.fillStyle = '#2050ff'; ga.fillRect(0, 0, 1, 1); ga.fillStyle = '#ff9020'; ga.fillRect(1, 0, 1, 1);
      const b = document.createElement('canvas'); b.width = 2; b.height = 1;
      const gb = b.getContext('2d');
      if (!('filter' in gb)) return keyOK;
      gb.filter = 'url(#thkCryst)'; gb.drawImage(a, 0, 0); gb.filter = 'none';
      const d = gb.getImageData(0, 0, 2, 1).data;
      keyOK = d[3] > 200 && d[7] < 30;
    } catch (e) { keyOK = false; }
    return keyOK;
  }
  // alpha mask of the keyed pixels of src (times src's own alpha) into scratch slot
  function keyMask(slot, src, bw, bh, id) {
    const m = scratch(slot, bw, bh);
    m.filter = `url(#${id})`; m.drawImage(src, 0, 0, bw, bh, 0, 0, bw, bh); m.filter = 'none';
    m.globalCompositeOperation = 'destination-in'; m.drawImage(src, 0, 0, bw, bh, 0, 0, bw, bh);
    return scr[slot];
  }
  // recolour the masked pixels of g (whose canvas is src) keeping their painted shading
  function recolour(g, src, mask, bw, bh, col, lift) {
    const t = scratch(5, bw, bh);
    t.drawImage(src, 0, 0, bw, bh, 0, 0, bw, bh);
    t.globalCompositeOperation = 'color'; t.fillStyle = col; t.fillRect(0, 0, bw, bh);
    if (lift) { t.globalCompositeOperation = 'screen'; t.fillStyle = lift; t.fillRect(0, 0, bw, bh); }
    t.globalCompositeOperation = 'destination-in'; t.drawImage(mask, 0, 0, bw, bh, 0, 0, bw, bh);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.drawImage(scr[5], 0, 0, bw, bh, 0, 0, bw, bh);
  }
  // boss heat levels: 1 = phase II, 2 = phase III, 3 = death throes (white-hot)
  const HEAT = [null,
    { cry: '#ff8a2a', lift: 'rgba(255,190,90,0.38)', iris: '#ff2a12', irisLift: 'rgba(255,80,40,0.25)', n: 4, glow: '255,110,40', core: '#ffc860' },
    { cry: '#ff3c1c', lift: 'rgba(255,130,50,0.3)', iris: '#ff1010', irisLift: 'rgba(255,60,40,0.35)', n: 7, glow: '255,60,40', core: '#ffd070' },
    { cry: '#ff6a28', lift: 'rgba(255,200,130,0.22)', iris: '#ff1010', irisLift: 'rgba(255,90,60,0.4)', n: 8, glow: '255,190,110', core: '#fff4c8' },
  ];
  // where glowing cracks may run on each painted boss frame: [u0, v0, u1, v1] fractions (facing right)
  const CRACK_BOX = {
    walk1: [0.12, 0.4, 0.62, 0.8], walk2: [0.12, 0.4, 0.62, 0.8], walk3: [0.2, 0.4, 0.64, 0.8],
    leap: [0.12, 0.38, 0.62, 0.82], spit: [0.14, 0.46, 0.58, 0.82], dazed: [0.14, 0.22, 0.82, 0.72], boss: [0.2, 0.35, 0.6, 0.75],
  };
  const crackCache = new Map();
  // deterministic jagged crack polylines (fractions of the frame), each with a side branch
  function crackPaths(key, n) {
    const id = key + '|' + n;
    let paths = crackCache.get(id);
    if (paths) return paths;
    const box = CRACK_BOX[key.replace('boss_', '')] || CRACK_BOX.boss;
    let h = 7;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
    const R = G.rng((h >>> 0) % 100000 + 11);
    paths = [];
    for (let i = 0; i < n; i++) {
      // spread the starts over the box (stratified), so more cracks = more of the hide split open
      const cu = box[0] + (box[2] - box[0]) * ((i * 0.618 + R() * 0.35) % 1), cv = box[1] + (box[3] - box[1]) * (0.15 + R() * 0.7);
      let a = R() * Math.PI * 2, u = cu, v = cv;
      const p = [[u, v]];
      const segs = 4 + Math.floor(R() * 3);
      for (let k = 0; k < segs; k++) {
        a += (R() - 0.5) * 1.5;
        const L = 0.035 + R() * 0.035;
        u += Math.cos(a) * L; v += Math.sin(a) * L * 1.1;
        p.push([u, v]);
      }
      paths.push(p);
      const j = 1 + Math.floor(R() * (p.length - 2));
      let bu = p[j][0], bv = p[j][1], ba = a + (R() < 0.5 ? 1.3 : -1.3);
      const br = [[bu, bv]];
      for (let k = 0; k < 2; k++) { ba += (R() - 0.5) * 1.2; bu += Math.cos(ba) * 0.03; bv += Math.sin(ba) * 0.033; br.push([bu, bv]); }
      paths.push(br);
    }
    crackCache.set(id, paths);
    return paths;
  }
  function strokePaths(g, paths, bw, bh, ox, oy) {
    g.beginPath();
    for (const p of paths) {
      g.moveTo(ox + p[0][0] * bw, oy + p[0][1] * bh);
      for (let i = 1; i < p.length; i++) g.lineTo(ox + p[i][0] * bw, oy + p[i][1] * bh);
    }
    g.stroke();
  }
  // bake heat into the body in scratch 0: hot spines, red irises, glowing cracks (on the hide only)
  function heatBody(g, src, bw, bh, key, lvl) {
    const H = HEAT[lvl], s = vScale || sc();
    const cm = keyMask(4, src, bw, bh, 'thkCryst');
    const im = keyMask(6, src, bw, bh, 'thkIris');
    recolour(g, src, cm, bw, bh, H.cry, H.lift);
    recolour(g, src, im, bw, bh, H.iris, H.irisLift);
    const t = scratch(7, bw, bh);
    t.lineJoin = 'round'; t.lineCap = 'round';
    const paths = crackPaths(key, H.n);
    for (const [lw, col] of [[2.3, '#2a0806'], [1.25, H.glow === '255,190,110' ? '#ffb050' : '#ff6a1a'], [0.55, H.core]]) {
      t.lineWidth = lw * s; t.strokeStyle = col;
      strokePaths(t, paths, bw, bh, 0, 0);
    }
    t.globalCompositeOperation = 'destination-in'; t.drawImage(src, 0, 0, bw, bh, 0, 0, bw, bh);
    t.globalCompositeOperation = 'destination-out'; t.drawImage(cm, 0, 0, bw, bh, 0, 0, bw, bh);
    g.globalCompositeOperation = 'source-over'; g.drawImage(scr[7], 0, 0, bw, bh, 0, 0, bw, bh);
  }
  // body (tinted) into scratch 0, silhouette of colour col into scratch slot
  function body(im, bw, bh, tc, ta, key, lvl) {
    const g = scratch(0, bw, bh);
    g.drawImage(im, 0, 0, bw, bh);
    if (lvl && HEAT[lvl] && keyFilters()) heatBody(g, scr[0], bw, bh, key, lvl);
    if (tc) { g.globalCompositeOperation = 'source-atop'; g.globalAlpha = ta; g.fillStyle = tc; g.fillRect(0, 0, bw, bh); g.globalAlpha = 1; }
    return scr[0];
  }
  function silhouette(slot, src, bw, bh, col) {
    const g = scratch(slot, bw, bh);
    g.drawImage(src, 0, 0, bw, bh, 0, 0, bw, bh);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, bw, bh);
    return scr[slot];
  }
  function dilate(g, src, bw, bh, pad, r) {
    const N = 12;
    for (const rr of [r, r * 0.55]) for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      g.drawImage(src, 0, 0, bw, bh, pad + Math.cos(a) * rr, pad + Math.sin(a) * rr, bw, bh);
    }
  }
  function variant(key, dh, tc, ta, lvl) {
    const s = checkScale();
    const id = key + '|' + Math.round(dh * 100) + '|' + (tc || '') + (ta || '') + (lvl ? '|L' + lvl : '');
    let v = vCache.get(id);
    if (v) return v;
    const im = IMG[key], dw = (dh * im.width) / im.height;
    const bw = Math.max(1, Math.round(dw * s)), bh = Math.max(1, Math.round(dh * s));
    const o = Math.max(1, OUT * s), pad = Math.ceil(o) + 2;
    const bd = body(im, bw, bh, tc, ta, key, lvl);
    const sil = silhouette(1, bd, bw, bh, OUT_COL);
    const cv = document.createElement('canvas'); cv.width = bw + pad * 2; cv.height = bh + pad * 2;
    const g = cv.getContext('2d');
    dilate(g, sil, bw, bh, pad, o);
    g.drawImage(bd, 0, 0, bw, bh, pad, pad, bw, bh);
    // rim: the part of the sprite whose up-left neighbour is empty = a light band on the top edge
    const rg = scratch(2, bw, bh);
    rg.drawImage(bd, 0, 0, bw, bh, 0, 0, bw, bh);
    rg.globalCompositeOperation = 'source-in'; rg.fillStyle = RIM_COL; rg.fillRect(0, 0, bw, bh);
    rg.globalCompositeOperation = 'destination-out';
    const rd = Math.max(1, 0.8 * s);
    rg.drawImage(bd, 0, 0, bw, bh, rd * 0.4, rd, bw, bh);
    g.globalAlpha = RIM_A; g.globalCompositeOperation = 'source-atop';
    g.drawImage(scr[2], 0, 0, bw, bh, pad, pad, bw, bh);
    v = { cv, pad: pad / s, w: cv.width / s, h: cv.height / s, bw: bw / s, bh: bh / s };
    vCache.set(id, v);
    return v;
  }
  function aura(key, dh, rgb) {
    const s = checkScale() * 0.5; // a soft glow: half resolution is invisible and ~4x cheaper to blur
    const id = 'A' + key + '|' + Math.round(dh * 100) + '|' + rgb;
    let v = vCache.get(id);
    if (v) return v;
    const im = IMG[key], dw = (dh * im.width) / im.height;
    const bw = Math.max(1, Math.round(dw * s)), bh = Math.max(1, Math.round(dh * s));
    const o = Math.max(1, OUT * s) * 1.9, blur = 2.4 * s, pad = Math.ceil(o + blur * 1.6) + 2;
    const bd = body(im, bw, bh, null, 0);
    const sil = silhouette(1, bd, bw, bh, `rgb(${rgb})`);
    const dg = scratch(3, bw + pad * 2, bh + pad * 2);
    dilate(dg, sil, bw, bh, pad, o);
    const cv = document.createElement('canvas'); cv.width = bw + pad * 2; cv.height = bh + pad * 2;
    const g = cv.getContext('2d');
    g.shadowColor = `rgba(${rgb},1)`; g.shadowBlur = blur * 2;
    g.drawImage(scr[3], 0, 0, cv.width, cv.height, 0, 0, cv.width, cv.height);
    g.shadowBlur = 0; g.globalAlpha = 0.5;
    g.drawImage(scr[3], 0, 0, cv.width, cv.height, 0, 0, cv.width, cv.height);
    v = { cv, pad: pad / s, w: cv.width / s, h: cv.height / s, bw: bw / s, bh: bh / s };
    vCache.set(id, v);
    return v;
  }
  // edge(): a crisp coloured rim just outside the dark outline (drawn behind the variant): team
  // rims on the heroes, a back-light on low-contrast critters, the knockout's white hit outline.
  function edge(key, dh, rgb, wl) {
    const s = checkScale();
    const id = 'E' + key + '|' + Math.round(dh * 100) + '|' + rgb + '|' + wl;
    let v = vCache.get(id);
    if (v) return v;
    const im = IMG[key], dw = (dh * im.width) / im.height;
    const bw = Math.max(1, Math.round(dw * s)), bh = Math.max(1, Math.round(dh * s));
    const r = Math.max(1, OUT * s) + Math.max(1, wl * s), pad = Math.ceil(r) + 2;
    const bd = body(im, bw, bh, null, 0);
    const sil = silhouette(1, bd, bw, bh, `rgb(${rgb})`);
    const cv = document.createElement('canvas'); cv.width = bw + pad * 2; cv.height = bh + pad * 2;
    const g = cv.getContext('2d');
    for (const rr of [r, r * 0.7, r * 0.4]) for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      g.drawImage(sil, 0, 0, bw, bh, pad + Math.cos(a) * rr, pad + Math.sin(a) * rr, bw, bh);
    }
    v = { cv, pad: pad / s, w: cv.width / s, h: cv.height / s, bw: bw / s, bh: bh / s };
    vCache.set(id, v);
    return v;
  }
  // heatGlow(): the boss's escalation light (hot spines + magma cracks + burning irises), blurred
  // at half resolution and drawn additively with a pulse on top of the body
  function heatGlow(key, dh, lvl) {
    const s = checkScale() * 0.5;
    const id = 'H' + key + '|' + Math.round(dh * 100) + '|' + lvl;
    let v = vCache.get(id);
    if (v) return v;
    const H = HEAT[lvl], im = IMG[key], dw = (dh * im.width) / im.height;
    const bw = Math.max(1, Math.round(dw * s)), bh = Math.max(1, Math.round(dh * s));
    const blur = 3 * s, pad = Math.ceil(blur * 2) + 2;
    const bd = body(im, bw, bh, null, 0);
    const cv = document.createElement('canvas'); cv.width = bw + pad * 2; cv.height = bh + pad * 2;
    const g = cv.getContext('2d');
    g.shadowColor = `rgba(${H.glow},1)`; g.shadowBlur = blur * 2;
    if (keyFilters()) {
      const cm = keyMask(4, bd, bw, bh, 'thkCryst');
      const hot = silhouette(5, cm, bw, bh, `rgb(${H.glow})`);
      g.globalAlpha = 0.75; g.drawImage(hot, 0, 0, bw, bh, pad, pad, bw, bh);
      const ir = keyMask(6, bd, bw, bh, 'thkIris');
      const red = silhouette(7, ir, bw, bh, 'rgb(255,60,40)');
      g.shadowColor = 'rgba(255,40,30,1)'; g.globalAlpha = 1;
      g.drawImage(red, 0, 0, bw, bh, pad, pad, bw, bh); g.drawImage(red, 0, 0, bw, bh, pad, pad, bw, bh);
    }
    g.shadowColor = `rgba(${H.glow},1)`; g.globalAlpha = 1;
    g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = 1.6 * s; g.strokeStyle = `rgb(${H.glow})`;
    strokePaths(g, crackPaths(key, H.n), bw, bh, pad, pad);
    g.shadowBlur = 0; g.globalCompositeOperation = 'destination-in';
    // keep the glow hugging the body (it may bleed a little past the outline)
    const sil = silhouette(1, bd, bw, bh, '#fff');
    const gm = scratch(3, bw + pad * 2, bh + pad * 2);
    dilate(gm, sil, bw, bh, pad, blur * 1.2);
    g.drawImage(scr[3], 0, 0, cv.width, cv.height, 0, 0, cv.width, cv.height);
    v = { cv, pad: pad / s, w: cv.width / s, h: cv.height / s, bw: bw / s, bh: bh / s };
    vCache.set(id, v);
    return v;
  }
  // Background build queue: when an animated actor first needs a tint/aura, its sibling frames
  // are queued and built one per frame (instead of several at once as the walk cycle reaches them).
  const queue = [], queued = new Set();
  function prefetch(id, jobs) {
    if (queued.has(id)) return;
    queued.add(id);
    for (const j of jobs) queue.push(j);
  }
  // a QA reset starts a fresh scenario: drop pending background builds (they rebuild on demand)
  G.on('qaReset', () => { queue.length = 0; queued.clear(); });
  function drainQueue() {
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < 0.8) queue.shift()();
  }
  A.spriteCacheStats = () => { let px = 0; for (const v of vCache.values()) px += v.cv.width * v.cv.height; return { variants: vCache.size, mpx: Math.round(px / 1e4) / 100, queued: queue.length }; };
  // draw a variant whose sprite body's top-left lands at (x, y) (same rect the raw image used)
  // (variants are already at display resolution: bilinear is enough and far cheaper than 'high')
  const drawV = (c, v, x, y) => {
    const q = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
    c.drawImage(v.cv, x - v.pad, y - v.pad, v.w, v.h);
    c.imageSmoothingQuality = q;
  };
  // ... or stretched so the body fills (x, y, dw, dh)
  const drawVS = (c, v, x, y, dw, dh) => {
    const fx = dw / v.bw, fy = dh / v.bh, q = c.imageSmoothingQuality;
    c.imageSmoothingQuality = 'low';
    c.drawImage(v.cv, x - v.pad * fx, y - v.pad * fy, v.w * fx, v.h * fy);
    c.imageSmoothingQuality = q;
  };
  function drawAura(c, v, x, y, a) {
    if (a <= 0.02) return;
    const pa = c.globalAlpha, op = c.globalCompositeOperation;
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = pa * Math.min(1, a);
    drawV(c, v, x, y);
    c.globalAlpha = pa; c.globalCompositeOperation = op;
  }

  const TIER_TINT = [null, ['#ffd84a', 0.28], ['#ff8a2a', 0.36], ['#ff2a3a', 0.45]];
  const WHITE = ['#ffffff', 0.75];
  const RED_HI = ['#ff2010', 0.7], RED_LO = ['#ff2a18', 0.46], WARM = ['#ffb080', 0.3], WAKE_T = 1.2;
  const BACKLIT = { grub: 0.8, mole: 0.6, mini: 0.5 };
  // drawn height in logical px
  const SPEC = { grub: 13, quill: 16, sting: 15, mole: 15, rime: 14, bat: 13, blob: 17, mini: 10 };
  const PLAYER_H = 21, BOSS_H = 58;
  const TEAM = ['255,170,60', '70,240,255'];
  const TEAM_EDGE = ['255,196,84', '150,255,255'];
  A.teamRgb = TEAM_EDGE;

  function enemyDH(type, key, akey, framed) {
    const refFrame = key === 'blob' ? 'walk2' : has(key, 'walk1') ? 'walk1' : 'fly1'; // blob walk1 is the squashed pose
    const refKey = framed ? `${key}_${refFrame}` : key;
    return (SPEC[type] || 13) * (framed ? IMG[akey].height / IMG[refKey].height : 1);
  }
  const bossDH = (bkey, framed) => BOSS_H * (framed ? IMG[bkey].height / IMG.boss_walk1.height : 1);

  // Build the common variants up front (once per display scale) so no mid-game frame pays for them.
  let warmScale = 0;
  function warm() {
    const s = sc();
    if (warmScale === s || !assetsDone()) return;
    warmScale = s;
    checkScale();
    for (const type of Object.keys(SPEC)) {
      const key = type === 'mini' ? 'blob' : type;
      if (!IMG[key]) continue;
      const keys = ready(key) ? ANIM[key].map((f) => `${key}_${f}`) : [key];
      for (const ak of keys) {
        variant(ak, enemyDH(type, key, ak, ak !== key)); // tinted variants are built on first use (~1 ms each)
      }
    }
    for (const pre of ['p1', 'p2']) {
      if (!IMG[pre + '_idle']) continue;
      const animated = ready(pre);
      const f = animated ? PLAYER_H / fr(pre, 'idle1').height : PLAYER_H / IMG[pre + '_idle'].height;
      const keys = animated ? ANIM[pre].map((n) => `${pre}_${n}`) : [pre + '_idle', pre + '_run'];
      for (const k of keys) { const h = IMG[k].height * f; variant(k, h); aura(k, h, TEAM[pre === 'p1' ? 0 : 1]); edge(k, h, TEAM_EDGE[pre === 'p1' ? 0 : 1], 0.55); }
    }
    if (IMG.boss && ready('boss')) {
      for (const n of ANIM.boss) {
        const k = 'boss_' + n;
        variant(k, bossDH(k, true));
      }
    }
  }

  // ------------------------------------------------------------- background
  // Painted plate pushed back (softened, ~35% desaturated, darkened most at the bright crystal
  // ceiling) and mirror-padded by M px on every side, pre-composited once per display scale.
  // A red-violet variant is cross-faded in for the boss wave.
  let bgCache = null;
  function buildBg(s) {
    const im = IMG.bg, m = M * s, cw = (W + 2 * M) * s, ch = (H + 2 * M) * s;
    const kx = im.width / W, ky = im.height / H;
    const raw = document.createElement('canvas'); raw.width = cw; raw.height = ch;
    const r = raw.getContext('2d'); r.imageSmoothingQuality = 'high';
    r.drawImage(im, m, m, W * s, H * s);
    const strip = (sx, sy, sw, sh, dx, dy, dw, dh, fx, fy) => {
      r.save(); r.translate(dx + (fx ? dw : 0), dy + (fy ? dh : 0)); r.scale(fx ? -1 : 1, fy ? -1 : 1);
      r.drawImage(im, sx, sy, sw, sh, 0, 0, dw, dh); r.restore();
    };
    const ex = M * kx, ey = M * ky;
    strip(0, 0, ex, im.height, 0, m, m, H * s, true, false);
    strip(im.width - ex, 0, ex, im.height, m + W * s, m, m, H * s, true, false);
    strip(0, 0, im.width, ey, m, 0, W * s, m, false, true);
    strip(0, im.height - ey, im.width, ey, m, m + H * s, W * s, m, false, true);
    strip(0, 0, ex, ey, 0, 0, m, m, true, true);
    strip(im.width - ex, 0, ex, ey, m + W * s, 0, m, m, true, true);
    strip(0, im.height - ey, ex, ey, 0, m + H * s, m, m, true, true);
    strip(im.width - ex, im.height - ey, ex, ey, m + W * s, m + H * s, m, m, true, true);

    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d');
    if ('filter' in g) g.filter = `blur(${(0.3 * s).toFixed(2)}px)`; // a touch of depth of field
    g.drawImage(raw, 0, 0);
    g.filter = 'none';
    g.globalCompositeOperation = 'saturation'; g.globalAlpha = 0.36; g.fillStyle = '#808080'; g.fillRect(0, 0, cw, ch);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    const grd = g.createLinearGradient(0, 0, 0, ch);
    grd.addColorStop(0, 'rgba(10,5,22,0.58)'); grd.addColorStop(0.22, 'rgba(10,5,22,0.42)');
    grd.addColorStop(0.55, 'rgba(10,5,22,0.30)'); grd.addColorStop(1, 'rgba(10,5,22,0.36)');
    g.fillStyle = grd; g.fillRect(0, 0, cw, ch);
    // edge vignette baked into the plate (saves a full-screen blit per frame; actors stay unshaded)
    const vg = g.createRadialGradient(cw / 2, ch / 2, H * 0.4 * s, cw / 2, ch / 2, H * 0.95 * s);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = vg; g.fillRect(0, 0, cw, ch);
    return { s, cv, raw };
  }
  // per boss phase: the dusk deepens, the ceiling crystals run hotter, the floor glows like a forge
  const BOSS_BG = [null,
    { mul: 'rgb(196,112,150)', top: 'rgba(255,60,90,0.55)', fl: 0.34, dk: [0.18, 0.08, 0.2] },
    { mul: 'rgb(186,96,124)', top: 'rgba(255,80,60,0.78)', fl: 0.5, dk: [0.24, 0.1, 0.18] },
    { mul: 'rgb(176,80,100)', top: 'rgba(255,110,40,0.95)', fl: 0.66, dk: [0.3, 0.12, 0.14] },
  ];
  // built in three steps so the hotter phases can be prepared one slice per frame (no hitch)
  function bossBgSteps(base, ph) {
    const { s, cv: src } = base, cw = src.width, ch = src.height, P = BOSS_BG[ph];
    const e = { s, cv: null, steps: 0 };
    let g = null;
    const steps = [
      () => {
        e.cv = document.createElement('canvas'); e.cv.width = cw; e.cv.height = ch;
        g = e.cv.getContext('2d');
        g.drawImage(src, 0, 0);
        // red-violet cast and a heavier dusk
        g.globalCompositeOperation = 'multiply'; g.fillStyle = P.mul; g.fillRect(0, 0, cw, ch);
      },
      () => {
        // crystal accents: the ceiling crystals run hot
        g.globalCompositeOperation = 'overlay';
        const top = g.createLinearGradient(0, 0, 0, ch * 0.45);
        top.addColorStop(0, P.top); top.addColorStop(1, 'rgba(255,60,90,0)');
        g.fillStyle = top; g.fillRect(0, 0, cw, ch * 0.45);
        g.globalCompositeOperation = 'source-over';
        const dk = g.createLinearGradient(0, 0, 0, ch);
        dk.addColorStop(0, `rgba(14,0,12,${P.dk[0]})`); dk.addColorStop(0.5, `rgba(14,0,12,${P.dk[1]})`); dk.addColorStop(1, `rgba(30,0,10,${P.dk[2]})`);
        g.fillStyle = dk; g.fillRect(0, 0, cw, ch);
      },
      () => {
        // embers glowing up from the arena floor
        g.globalCompositeOperation = 'lighter';
        const fl = g.createRadialGradient(cw / 2, ch * 1.02, 0, cw / 2, ch * 1.02, cw * 0.55);
        fl.addColorStop(0, `rgba(255,${50 + 20 * (ph - 1)},60,${P.fl})`); fl.addColorStop(0.5, `rgba(255,40,60,${P.fl * 0.36})`); fl.addColorStop(1, 'rgba(255,40,60,0)');
        g.save(); g.translate(cw / 2, ch * 1.02); g.scale(1, 0.32 + 0.06 * (ph - 1)); g.translate(-cw / 2, -ch * 1.02);
        g.fillStyle = fl; g.fillRect(0, 0, cw, ch * 3.2); g.restore();
        if (ph >= 2) {
          // a molten seam glowing along the back of the arena floor
          const ly = (M + G.FLOOR_Y - 6) * s, lh = 10 * s;
          const lv = g.createLinearGradient(0, ly - lh, 0, ly + lh);
          lv.addColorStop(0, 'rgba(255,80,40,0)'); lv.addColorStop(0.6, `rgba(255,${ph >= 3 ? 110 : 80},40,${0.16 * (ph - 1)})`); lv.addColorStop(1, 'rgba(255,80,40,0)');
          g.fillStyle = lv; g.fillRect(0, ly - lh, cw, lh * 2);
        }
        g.globalCompositeOperation = 'source-over';
      },
    ];
    e.next = () => { if (e.steps < steps.length) steps[e.steps++](); return e.steps >= steps.length; };
    return e;
  }
  let bossBgs = [], bgPh = 0, bgPrevPh = 0, bgFadeAt = -99;
  const bossBgEntry = (ph) => bossBgs[ph] || (bossBgs[ph] = bossBgSteps(bgCache, ph));
  const bossBg = (ph) => { const e = bossBgEntry(ph); while (!e.next()); return e; };
  A.drawBackground = function (c, fallback, mood = 0, phase = 1) {
    warm();
    drainQueue();
    A.vignetteBaked = !!IMG.bg;
    if (!IMG.bg) return c.drawImage(fallback, -M, -M, W + 2 * M, H + 2 * M);
    const s = sc();
    if (!bgCache || bgCache.s !== s) { bgCache = buildBg(s); bossBgs = []; }
    const q = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low'; // 1:1 blits
    if (mood < 1) c.drawImage(bgCache.cv, -M, -M, W + 2 * M, H + 2 * M);
    if (mood > 0) {
      const ph = Math.max(1, Math.min(3, phase | 0 || 1)), now = G.Game ? G.Game.t : 0;
      if (!bgPh) {
        bgPh = ph; bgPrevPh = 0;
        // build the hotter phases in the background while the boss makes its entrance
        for (let p = 1; p <= 3; p++) if (p !== ph) for (let i = 0; i < 3; i++) queue.push(() => { if (bgCache) bossBgEntry(p).next(); });
      } else if (ph !== bgPh) { bgPrevPh = bgPh; bgPh = ph; bgFadeAt = now; }
      const fade = bgPrevPh ? clamp01((now - bgFadeAt) / 1.2) : 1;
      const pa = c.globalAlpha, m = Math.min(1, mood);
      if (fade < 1) { c.globalAlpha = pa * m; c.drawImage(bossBg(bgPrevPh).cv, -M, -M, W + 2 * M, H + 2 * M); }
      c.globalAlpha = pa * m * fade;
      c.drawImage(bossBg(bgPh).cv, -M, -M, W + 2 * M, H + 2 * M);
      c.globalAlpha = pa;
    } else bgPh = 0;
    c.imageSmoothingQuality = q;
  };
  G.on('qaReset', () => { bgPh = 0; bgPrevPh = 0; });

  // ------------------------------------------------------------- ledges & floor
  const basePlatform = A.platform;
  let floorCache = null;
  A.platform = function (c, p, t, charges) {
    if (p.hidden) return;
    if (p.isQuake) return A.quakeStone(c, p, t, charges);
    if (p.isFloor) {
      if (!IMG.floor) { basePlatform(c, p, t, charges); c.fillStyle = '#3a2a3a'; c.fillRect(-M, H, W + 2 * M, M); return; }
      // cached strip, overscanned M px left/right and below the screen
      const s = sc(), y0 = p.y - 4;
      if (!floorCache || floorCache.s !== s || floorCache.y0 !== y0) {
        const im = IMG.floor, dh = H - y0, k = im.height / dh, dw = im.width / k;
        const cv = document.createElement('canvas'); cv.width = (W + 2 * M) * s; cv.height = (dh + M) * s;
        const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.scale(s, s); g.translate(M, 0);
        for (let x = -dw; x < W + M; x += dw) {
          // brick rows continue below the screen edge
          g.drawImage(im, 0, im.height * 0.45, im.width, im.height * 0.55, x, dh - 1, dw + 0.5, dh * 0.55);
          g.drawImage(im, x, 0, dw + 0.5, dh);
        }
        floorCache = { s, y0, cv, h: dh + M };
      }
      const q = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
      c.drawImage(floorCache.cv, -M, y0, W + 2 * M, floorCache.h);
      c.imageSmoothingQuality = q;
      return;
    }
    if (!IMG.ledge) return basePlatform(c, p, t, charges);
    // resting ledges are one cached blit; only bumped or frosted ledges are drawn tile by tile
    const busy = p.bumps.length > 0 || p.ice.some((v) => v > 0);
    const [i0, i1] = ledgeRange(p);
    const x0 = p.x + i0 * 8, x1 = p.x + p.w + (i1 > p.tiles ? 8 : 0);
    if (!busy) {
      const s = sc();
      let e = stripCache.get(p);
      if (!e || e.s !== s) {
        const cv = document.createElement('canvas'); cv.width = Math.ceil((x1 - x0) * s) + 2; cv.height = Math.ceil(LEDGE_H * s);
        const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high';
        g.scale(s, s); g.translate(-x0, -(p.y - 3));
        drawLedgeTiles(g, p, false);
        stripCache.set(p, (e = { s, cv }));
      }
      const q = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
      c.drawImage(e.cv, x0, p.y - 3, e.cv.width / s, e.cv.height / s);
      c.imageSmoothingQuality = q;
      return;
    }
    drawLedgeTiles(c, p, true);
  };
  const LEDGE_H = 14;
  const stripCache = new WeakMap();
  // ledges touching a screen edge continue one tile past it (screen-wrap + shake overscan)
  const ledgeRange = (p) => [p.x <= 0 ? -1 : 0, p.tiles + (p.x + p.w >= W ? 1 : 0)];
  function drawLedgeTiles(c, p, live) {
    const im = IMG.ledge, dh = LEDGE_H, k = im.height / dh, srcW = im.width;
    const [i0, i1] = ledgeRange(p);
    for (let i = i0; i < i1; i++) {
      const tx = p.x + i * 8, w = i < 0 || i >= p.tiles ? 8 : Math.min(8, p.x + p.w - tx);
      const off = live ? p.offsetAt(tx + 4) : 0;
      const sx = ((tx * k) % srcW + srcW) % srcW;
      const sw = Math.min(w * k, srcW - sx);
      c.drawImage(im, sx, 0, sw, im.height, tx, p.y - 3 + off, sw / k + 0.35, dh);
      if (sw < w * k - 0.5) { // wrapped past the end of the strip: finish from its start
        const rest = w * k - sw;
        c.drawImage(im, 0, 0, rest, im.height, tx + sw / k, p.y - 3 + off, rest / k + 0.35, dh);
      }
      if (live && p.ice[i] > 0) {
        const a = Math.min(1, p.ice[i] / 2);
        c.fillStyle = `rgba(170,235,255,${0.8 * a})`; c.fillRect(tx, p.y - 2 + off, w, 4);
        c.fillStyle = `rgba(255,255,255,${0.9 * a})`; c.fillRect(tx + ((i * 3) % 5), p.y - 2 + off, 2, 1);
      }
    }
  }

  // Quake Stone: squashes, flashes white and flares when bumped (elastic settle over ~0.5 s)
  let quakeAt = -99;
  G.on('quake', () => { quakeAt = G.Game ? G.Game.t : 0; });
  G.on('qaReset', () => { quakeAt = -99; });
  const QK = [[0, 0.7], [0.05, 0.9], [0.12, 1.18], [0.19, 0.8], [0.28, 1.07], [0.38, 0.97], [0.5, 1]]; // [time, scaleY]
  const baseQuake = A.quakeStone;
  A.quakeStone = function (c, p, t, charges) {
    if (!IMG.quake) return baseQuake(c, p, t, charges);
    const off = p.offsetAt(0);
    const el = G.Game ? G.Game.t - quakeAt : 99;
    let sx = 1, sy = 1, flash = 0;
    if (el >= 0 && el < QK[QK.length - 1][0]) {
      // impact squash -> pop-up stretch -> landing squash -> settle
      let i = 1;
      while (QK[i][0] < el) i++;
      const [t0, a0] = QK[i - 1], [t1, a1] = QK[i], u = (el - t0) / (t1 - t0), e = u * u * (3 - 2 * u);
      sy = a0 + (a1 - a0) * e; sx = 1 + (1 - sy) * 0.9;
      flash = clamp01(1 - el / 0.4);
    } else if (p.bumps.length) {
      const k = Math.sin(Math.PI * clamp01(p.bumps[0].t / 0.2));
      sx = 1 + 0.12 * k; sy = 1 - 0.14 * k;
    }
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2 + off;
    const col = charges >= 3 ? '255,179,71' : charges === 2 ? '255,209,102' : '255,107,90';
    A.drawGlow(c, cx, cy, 16 + flash * 26, col, 0.42 + Math.sin(t * 4) * 0.15 + flash * 0.6);
    const dw = p.w + 2, dh = p.h + 2;
    const v = variant('quake', dh);
    c.save();
    c.translate(cx, p.y + p.h + off + 1);
    c.scale(sx, sy);
    drawVS(c, v, -dw / 2, -dh, dw, dh);
    if (flash > 0) { c.globalAlpha = flash; drawVS(c, variant('quake', dh, '#ffffff', 0.85), -dw / 2, -dh, dw, dh); c.globalAlpha = 1; }
    c.restore();
    if (flash > 0) A.drawGlow(c, cx, cy, 10 + flash * 10, '255,250,220', flash * 0.8);
    // charge pips: little glowing gems on the stone's crown
    for (let i = 0; i < 3; i++) {
      const x = p.x + 4 + i * 5.5, y = p.y - 2.5 + off + (1 - sy) * (p.h + 2);
      if (i < charges) A.drawGlow(c, x + 1.5, y + 0.75, 4, col, 0.5);
      c.fillStyle = '#1c0b14'; c.fillRect(x - 0.5, y - 0.5, 4, 2.5);
      c.fillStyle = i < charges ? `rgb(${col})` : '#3b3350'; c.fillRect(x, y, 3, 1.5);
    }
  };

  const baseBurrow = A.burrow;
  A.burrow = function (c, x, y, flip) {
    if (!IMG.log) return baseBurrow(c, x, y, flip);
    const dw = 36, dh = dw * IMG.log.height / IMG.log.width;
    c.save(); c.translate(x, y); if (flip) c.scale(-1, 1);
    drawVS(c, variant('log', dh), -6, -dh + 1, dw, dh);
    c.restore();
  };

  // ------------------------------------------------------------- players
  const basePlayer = A.player;
  A.player = function (c, p, t) {
    if (p.out) return;
    const pre = p.idx ? 'p2' : 'p1';
    if (!IMG[pre + '_idle']) return basePlayer(c, p, t);
    const moving = p.onGround && Math.abs(p.vx) > 12;
    const animated = has(pre, 'idle1') && has(pre, 'run1');
    let key, f;
    if (animated) {
      let name;
      if (p.dead) name = null;
      else if (!p.onGround) name = p.vy < 0 ? 'jump' : 'fall';
      else if (moving) name = cycle(pre, 'run', 4, p.anim / 8);
      else name = (t + p.idx * 0.7) % 2.6 > 2.45 ? 'idle2' : (t % 1.2 < 0.6 ? 'idle1' : 'idle2');
      key = name && has(pre, name) ? `${pre}_${name}` : pre + '_dead';
      if (!IMG[key]) return basePlayer(c, p, t);
      f = PLAYER_H / fr(pre, 'idle1').height;
      if (p.dead) f = PLAYER_H / IMG[pre + '_idle'].height;
    } else {
      let name = 'idle';
      if (p.dead) name = 'dead';
      else if (!p.onGround) name = p.vy < 0 ? 'jump' : 'run';
      else if (moving) name = Math.floor(p.anim / 10) % 2 ? 'run' : 'idle';
      key = IMG[pre + '_' + name] ? pre + '_' + name : pre + '_idle';
      f = PLAYER_H / IMG[pre + '_idle'].height;
    }
    const im = IMG[key];
    const dw = im.width * f, dh = im.height * f;
    const blink = p.invuln > 0 && !p.dead && Math.floor(t * 18) % 2 === 0;
    // squash & stretch, slightly exaggerated so it reads in a still: pinned at the feet on the
    // ground, at the head while it is squashed against a ledge (head bump), else about the middle
    const sx = 1 + ((p.sx || 1) - 1) * 1.15, sy = 1 + ((p.sy || 1) - 1) * 1.15;
    const pv = p.dead || p.onGround || (sy >= 1 && p.vy < 0) ? 0 : p.sqHold > 0 || (sy < 0.95 && p.vy <= 0) ? -dh + 1 : -dh * 0.5;
    c.save();
    c.translate(p.x + p.w / 2, p.y + p.h);
    if (p.dead) { c.translate(0, -p.h / 2); c.rotate(Math.min(Math.PI, p.deathT * 8)); c.translate(0, p.h / 2); }
    if (moving) c.translate(0, -Math.abs(Math.sin(p.anim * Math.PI / 16)) * (animated ? 0.7 : 1.2)); // stride bob
    if (pv) c.translate(0, pv);
    c.scale(p.facing * sx, sy);
    if (pv) c.translate(0, -pv);
    if (blink) c.globalAlpha = 0.35;
    // team-colour rim (P1 amber, P2 bright cyan-white) + soft glow so a hero never gets lost in a crowd
    if (!p.dead) {
      drawAura(c, aura(key, dh, TEAM[p.idx ? 1 : 0]), -dw / 2, -dh + 1, (p.idx ? 0.75 : 0.5) + 0.12 * Math.sin(t * 3 + p.idx));
      drawV(c, edge(key, dh, TEAM_EDGE[p.idx ? 1 : 0], 0.55), -dw / 2, -dh + 1);
    }
    drawV(c, variant(key, dh), -dw / 2, -dh + 1);
    c.restore();
    if (p.shield && !p.dead) {
      c.save(); c.globalAlpha = 0.45 + Math.sin(t * 6) * 0.1;
      const r = 14;
      if (IMG.bubble) c.drawImage(IMG.bubble, p.x + p.w / 2 - r, p.y + p.h / 2 - r - 1, r * 2, r * 2);
      c.restore();
    }
    if (p.megaT > 0 && !p.dead) { c.save(); c.globalAlpha = 0.5 + Math.sin(t * 12) * 0.3; c.fillStyle = '#c77dff'; c.fillRect(p.x - 1, p.y - 5, p.w + 2, 2); c.restore(); }
    if (p.swiftT > 0 && !p.dead && Math.abs(p.vx) > 40) { c.save(); c.globalAlpha = 0.35; c.fillStyle = '#e8f4ff'; c.fillRect(p.x - Math.sign(p.vx) * 7, p.y + 6, p.w, 1.5); c.fillRect(p.x - Math.sign(p.vx) * 11, p.y + 11, p.w, 1.5); c.restore(); }
    if (p.stunT > 0 && !p.dead) A.stars(c, p.x + p.w / 2, p.y - 7, t, { n: 3, rx: 7, ry: 2.2, size: 4 });
  };

  // ------------------------------------------------------------- enemies
  const baseEnemy = A.enemy;
  A.enemy = function (c, e, t) {
    const key = e.type === 'mini' ? 'blob' : e.type;
    if (!IMG[key] || (e.type === 'mole' && e.state === 'under')) return baseEnemy(c, e, t);
    const dazed = e.state === 'dazed', kicked = e.state === 'kicked';
    const ti = Math.min(3, (e.tier || 0) + (e.angry ? 1 : 0) + (e.frenzy ? 1 : 0));
    const dz = dazed ? Math.max(0, e.dazeT || 0) : 9;
    const urg = dazed ? clamp01(1 - dz / 1.6) : 0; // wake-up warning ramps over the last 1.6 s
    // about to wake (last 1.2 s): the whole critter throbs RED and shakes, never a neutral frame
    const waking = dazed && dz < WAKE_T, wk = waking ? clamp01(1 - dz / WAKE_T) : 0;
    const hit = e.flash > 0 && Math.floor(t * 30) % 2 === 0;
    // pick an animation frame if this creature has frames
    let akey = key, hang = false, framed = false;
    const fast = 1 + 0.28 * ti;
    if (has(key, 'walk1') || has(key, 'fly1') || has(key, 'fx1')) {
      let name = null;
      if (dazed || kicked) name = has(key, 'dazed') ? 'dazed' : null;
      else if (e.type === 'bat') name = e.state === 'perch' && has(key, 'hang') ? 'hang' : cycle(key, 'fly', 4, t * 14 + e.anim);
      else if (e.type === 'sting') name = cycle(key, 'fly', 4, t * 18 + e.anim * 3);
      else name = cycle(key, 'walk', 4, e.anim * 7 * fast * (e.type === 'mini' ? 1.6 : 1));
      if (!name && (dazed || kicked)) name = cycle(key, e.type === 'bat' || e.type === 'sting' ? 'fly' : 'walk', 4, 0);
      if (name) { akey = `${key}_${name}`; framed = true; hang = name === 'hang'; }
    }
    const dh = enemyDH(e.type, key, akey, framed), dw = dh * IMG[akey].width / IMG[akey].height;
    let tt = TIER_TINT[ti];
    if (hit) tt = WHITE;
    else if (waking) tt = Math.floor(t * (8 + 10 * wk)) % 2 === 0 ? RED_HI : RED_LO;
    else if (dazed && dz < 1.6 && Math.floor(t * 9) % 2 === 0) tt = WARM;
    const v = tt ? variant(akey, dh, tt[0], tt[1]) : variant(akey, dh);
    // glowing aura: angry / frenzied / tier >= 1 critters read as dangerous at a glance
    let auraRgb = null, auraA = 0, shakeArm = 0;
    if (!kicked) {
      if (e.frenzy) { auraRgb = '255,40,40'; auraA = 0.8 + 0.2 * Math.sin(t * 20); }
      else if (e.angry) { auraRgb = '255,80,50'; auraA = 0.62 + 0.2 * Math.sin(t * 11); }
      else if ((e.tier || 0) >= 3) { auraRgb = '255,50,80'; auraA = 0.6 + 0.2 * Math.sin(t * 9); }
      else if ((e.tier || 0) >= 2) { auraRgb = '255,150,50'; auraA = 0.7 + 0.2 * Math.sin(t * 6); }
      else if ((e.tier || 0) >= 1) { auraRgb = '255,224,70'; auraA = 0.62 + 0.18 * Math.sin(t * 5); }
      if (dazed) auraA *= 0.4;
      if (waking) { auraRgb = '255,40,30'; auraA = 0.7 + 0.3 * Math.abs(Math.sin(t * 16)); }
      // danglers: armed (about to drop) or diving -> hot red outline as a dive-bomb warning
      const armed = e.type === 'bat' && (e.state === 'swoop' || (e.state === 'perch' && ((e.aim && e.aim.armed) || (e.cool != null && e.cool < 1))));
      if (armed) {
        const arm = e.state === 'swoop' ? 1 : e.aim && e.aim.k != null ? Math.max(0.35, e.aim.k) : clamp01(1.15 - e.cool);
        auraRgb = '255,50,50'; auraA = Math.max(auraA, (0.5 + 0.4 * Math.abs(Math.sin(t * 14))) * arm);
        if (e.state === 'perch') shakeArm = Math.sin(t * 55) * 0.7 * arm;
      }
    }
    if (framed && (tt || auraRgb) && !kicked && !dazed) {
      const jobs = [];
      for (const f of ANIM[key]) {
        const ak = `${key}_${f}`, h = enemyDH(e.type, key, ak, true);
        if (tt) jobs.push(() => variant(ak, h, tt[0], tt[1]));
        if (auraRgb) jobs.push(() => aura(ak, h, auraRgb));
      }
      prefetch(e.type + '|' + (tt ? tt[0] : '') + '|' + auraRgb, jobs);
    }
    const dazedFrame = framed && akey.endsWith('_dazed');
    let shakeX = shakeArm + (dazed && dz < 1.6 ? Math.sin(t * 60) * (waking ? 1.1 + 0.9 * wk : 0.5 + 0.9 * urg) : 0);
    if (e.frenzy && !dazed && !kicked) shakeX += Math.sin(t * 53) * 0.7;
    const hop = waking ? -Math.abs(Math.sin(t * 23)) * (0.4 + 0.8 * wk) : 0;
    c.save();
    c.translate(e.x + e.w / 2 + shakeX, e.y + e.h + hop);
    if (kicked) { c.translate(0, -dh / 2); c.rotate(e.rot); c.translate(0, dh / 2); }
    if (e.state === 'emerge') c.globalAlpha = Math.min(1, 0.55 + e.t * 1.5);
    const upside = ((dazed && e.type !== 'bat') || e.state === 'perch') && !dazedFrame && !hang;
    if (upside) { c.translate(0, -dh / 2); c.scale(1, -1); c.translate(0, dh / 2); }
    c.scale(e.dir < 0 ? -1 : 1, 1);
    let sx = 1, sy = 1;
    const walking = e.state === 'walk' || e.state === 'emerge';
    if (walking && e.type !== 'sting') { const ph = e.anim * (e.type === 'mini' ? 16 : 10), amp = framed ? 0.5 : 1; sy = 1 + Math.sin(ph) * 0.06 * amp; sx = 1 - Math.sin(ph) * 0.05 * amp; }
    if (e.type === 'blob' || e.type === 'mini') { c.globalAlpha *= 0.96; if (!dazed) { sx *= 1 + Math.sin(e.anim * 6) * 0.06; sy *= 1 - Math.sin(e.anim * 6) * 0.06; } }
    if (e.type === 'sting' && !dazed) sy *= 1 + Math.sin(t * 40) * 0.04;
    if (e.type === 'bat' && !framed && ['swoop', 'return', 'flyin'].includes(e.state)) sy *= 0.85 + Math.abs(Math.sin(t * 16)) * 0.3;
    c.scale(sx, sy);
    const x0 = -dw / 2, y0 = hang ? -e.h : -dh + (e.type === 'bat' ? 2 : 1); // bats hang from the ledge underside
    if (auraRgb) drawAura(c, aura(akey, dh, auraRgb), x0, y0, auraA);
    // a pale back-light rim on the earthy critters so they never melt into the mossy ledges
    if (BACKLIT[e.type] && !kicked) { const pa = c.globalAlpha; c.globalAlpha = pa * BACKLIT[e.type]; drawV(c, edge(akey, dh, '228,220,255', 0.5), x0, y0); c.globalAlpha = pa; }
    drawV(c, v, x0, y0);
    c.restore();
    if (dazed) {
      const full = e.dazeTime ? e.dazeTime() : 4;
      A.stars(c, e.x + e.w / 2, e.y - 7, t, { n: 3, rx: 9.5, ry: 2.8, size: 5.6, urgency: urg, frac: dz / full });
    } else if ((e.frenzy || e.angry) && !kicked && e.state !== 'perch') {
      A.angerMark(c, e.x + e.w / 2 + (e.dir < 0 ? -5 : 5), e.y - 4, t, e.frenzy ? 1.1 : 0.85);
    }
  };
  const basePreview = A.enemyPreview;
  A.enemyPreview = function (c, type, x, y, t) {
    if (!IMG[type === 'mini' ? 'blob' : type]) return basePreview(c, type, x, y, t);
    const d = G.ENEMIES[type];
    A.enemy(c, { type, x: x - d.w / 2, y: y - d.h, w: d.w, h: d.h, tier: 0, dir: 1, anim: t, state: type === 'bat' ? 'swoop' : 'walk', t: 1, flash: 0, rot: 0 }, t);
  };

  const baseWisp = A.wisp;
  A.wisp = function (c, w, t) {
    if (!IMG.wisp) return baseWisp(c, w, t);
    const x = w.x + 5, y = w.y + 5;
    A.drawGlow(c, x, y, 13 + Math.sin(t * 20) * 2, '255,140,50', 0.6);
    const nm = cycle('wisp', 'fx', 4, t * 12 + w.x * 0.1);
    const wkey = nm ? 'wisp_' + nm : 'wisp';
    const wim = IMG[wkey];
    const dh = 13 * (nm ? wim.height / fr('wisp', 'fx1').height : 1), dw = dh * wim.width / wim.height;
    const k = nm ? 1 : 1 + Math.sin(t * 24) * 0.06;
    c.save(); c.translate(x, y + 5); c.scale(1, k);
    drawV(c, variant(wkey, dh), -dw / 2, -dh);
    c.restore();
  };

  // smoke puff when a wisp is snuffed
  A.puff = function (c, f) {
    const im = fr('wisp', 'puff');
    if (!im) return;
    const k = f.t / 0.6, dh = 10 + k * 6, dw = dh * im.width / im.height;
    c.save(); c.globalAlpha = Math.max(0, 1 - k);
    c.drawImage(im, f.x - dw / 2, f.y - dh - k * 6, dw, dh);
    c.restore();
  };

  // ------------------------------------------------------------- boss
  const baseBoss = A.boss;
  const PHASE_TINT = [null, ['#ff6a30', 0.2], ['#ff3a30', 0.3], ['#ff2040', 0.38]];
  // feature points per painted frame, as fractions of the frame (x from its left edge, facing right)
  const EYES = {
    walk1: [[0.678, 0.314], [0.909, 0.31]], walk2: [[0.706, 0.316], [0.943, 0.317]], walk3: [[0.751, 0.314], [0.952, 0.313]],
    spit: [[0.625, 0.151], [0.856, 0.066]], leap: [[0.658, 0.218], [0.885, 0.207]], dazed: [[0.748, 0.705]],
  };
  const CRYSTALS = { walk1: [0.32, 0.14], walk2: [0.32, 0.14], walk3: [0.3, 0.14], spit: [0.26, 0.24], leap: [0.28, 0.16], dazed: [0.45, 0.86] };
  const MOUTH = [0.8, 0.36], BELLY = [0.55, 0.3];
  const ease = (x) => 1 - (1 - x) * (1 - x);
  // landing squash: [time, scaleY] keyframes after a leap touches down (sx mirrors it)
  const LAND = [[0, 0.7], [0.07, 0.78], [0.14, 1.1], [0.22, 0.95], [0.32, 1.02], [0.42, 1]];
  let bossLandT = -99;
  G.on('bossLand', () => { bossLandT = G.Game ? G.Game.t : 0; });
  G.on('qaReset', () => { bossLandT = -99; });
  const clampN = (v, a) => (v < -a ? -a : v > a ? a : v);
  // escalation level baked into the boss variants: 0 calm, 1 phase II, 2 phase III, 3 death throes
  function bossHeat(b) {
    if (b.state === 'dying') return 3;
    return Math.max(0, Math.min(2, (b.phase || 1) - 1));
  }
  A.boss = function (c, b, t) {
    if (b.dead) return;
    if (!IMG.boss) return baseBoss(c, b, t);
    const st = b.state, dazed = st === 'dazed', dying = st === 'dying', windup = st === 'windup', leaping = st === 'leap';
    const fl = !dying && (b.flash > 0 || b.invuln > 0) && Math.floor(t * 24) % 2 === 0;
    let nm = null, bkey = 'boss', bframed = false;
    if (has('boss', 'walk1')) {
      if (dazed || dying) nm = 'dazed';
      else if (st === 'spit' || b.mouth > 0) nm = 'spit';
      else if (windup) nm = 'walk1';
      else if (leaping || st === 'enter' || !b.onGround) nm = 'leap';
      else nm = cycle('boss', 'walk', 3, b.anim * (b.charging ? 12 : 6));
      if (nm && has('boss', nm)) { bkey = 'boss_' + nm; bframed = true; } else nm = null;
    }
    const phase = b.phase || 1;
    const pi = Math.min(3, phase - 1 + (b.charging ? 1 : 0));
    const heat = bframed ? bossHeat(b) : 0;
    let tt = dying ? null : PHASE_TINT[pi];
    if (fl) tt = ['#ffffff', 0.7];
    const lvl = fl ? 0 : heat;
    const dh = bossDH(bkey, bframed), dw = dh * IMG[bkey].width / IMG[bkey].height;
    const v = tt ? variant(bkey, dh, tt[0], tt[1], lvl) : variant(bkey, dh, null, 0, lvl);
    const wd = b.windupDur || (G.BOSS && G.BOSS.windup) || 0.45;
    const we = windup ? ease(clamp01(b.t / wd)) : 0;
    const wob = b.wobble > 0 ? Math.sin(t * 60) * 2 : 0;
    // squash & stretch
    const breathe = Math.sin(t * (3 + pi)) * 0.025;
    const gulp = b.mouth > 0 ? Math.sin(t * 30) * 0.05 : 0;
    let sx = 1 - breathe + gulp, sy = 1 + breathe - gulp, ox = 0, oy = 0, rot = 0, lift = 0, pivot = 0;
    if (windup) { sx *= 1 + 0.16 * we; sy *= 1 - 0.2 * we; ox = Math.sin(t * 70) * 1.3 * we; }
    // leap: stretched along its path in proportion to speed, leaning into the direction of travel
    let vy = 0, vx = 0, spd = 0;
    if (leaping) {
      const L = b.leap;
      vy = b.vyLeap || 0;
      if (!vy && L) { const k = clamp01(b.t / L.dur); vy = ((L.y1 - L.y0) - Math.PI * Math.cos(Math.PI * k) * L.arc) / L.dur; }
      vx = L ? (L.x1 - L.x0) / L.dur : b.vx || 0;
      spd = clamp01(Math.abs(vy) / 330);
      sy *= 1 + 0.32 * spd; sx *= 1 - 0.2 * spd;
      rot = clampN(vx / 520, 0.17) * (0.4 + 0.6 * spd);
      pivot = -dh * 0.48;
    }
    // touchdown: heavy squash then an elastic settle
    const le = G.Game ? G.Game.t - bossLandT : 99;
    if (!leaping && !dying && le >= 0 && le < LAND[LAND.length - 1][0]) {
      let i = 1;
      while (LAND[i][0] < le) i++;
      const [t0, a0] = LAND[i - 1], [t1, a1] = LAND[i], u = (le - t0) / (t1 - t0), e = u * u * (3 - 2 * u);
      const ky = a0 + (a1 - a0) * e;
      sy *= ky; sx *= 1 + (1 - ky) * 0.85;
    }
    if (dazed) { rot = Math.sin(t * 4.2) * 0.075; lift = Math.abs(Math.sin(t * 4.2)) * 0.8; } // rocking on its back
    // death throes: violent shudder, rocking, squash pulses that jolt harder on every rupture
    let koA = 0;
    if (dying) {
      const k = clamp01(b.t / 2.6), jolt = b.flash > 0 ? 1 : 0;
      ox = Math.sin(t * 71) * (1.6 + 1.4 * k) + Math.sin(t * 43 + 1.3) * 1.1;
      oy = Math.sin(t * 57 + 0.7) * (0.8 + 0.8 * k);
      rot = Math.sin(t * 17) * (0.07 + 0.05 * k) + Math.sin(t * 53) * 0.025;
      const pz = Math.sin(t * 24);
      sx *= 1 + (0.07 + 0.05 * k) * pz + 0.06 * jolt; sy *= 1 - (0.08 + 0.05 * k) * pz + 0.04 * jolt;
      lift = Math.abs(Math.sin(t * 9)) * 2.5;
      pivot = -dh * 0.45;
      koA = 0.55 + 0.45 * Math.abs(Math.sin(t * 13)) + 0.3 * jolt;
    }
    const walkBob = st === 'walk' && b.onGround && !bframed ? Math.abs(Math.sin(b.anim * 8)) * 1.5 : 0;
    // aura: windup (red-orange, building), flipped (gold = vulnerable), phase 2+ (hotter, faster)
    let auraRgb = null, auraA = 0;
    if (windup) { auraRgb = '255,90,40'; auraA = 0.35 + 0.65 * we * (0.75 + 0.25 * Math.sin(t * 40)); }
    else if (dazed) { auraRgb = '255,215,110'; auraA = 0.45 + 0.25 * Math.sin(t * 7); }
    else if (dying) { auraRgb = '255,255,255'; auraA = 0.3 + 0.35 * koA; }
    else if (pi >= 1) { auraRgb = pi >= 2 ? '255,40,60' : '255,110,40'; auraA = (pi >= 2 ? 0.75 : 0.62) + 0.25 * Math.sin(t * (pi >= 2 ? 9 : 6)); }
    if (bframed) {
      // this phase's frames first, then the next phase's (so a phase change never hitches)
      const lv = bossHeat(b);
      const heatJobs = (L) => [].concat(...ANIM.boss.map((f) => {
        const k = 'boss_' + f, h = bossDH(k, true), T = PHASE_TINT[L];
        const jobs = [];
        if (L && L < 3 && T) jobs.push(() => variant(k, h, T[0], T[1], L));
        if (L && L < 3) jobs.push(() => heatGlow(k, h, L));
        if (L === 1) jobs.push(() => aura(k, h, '255,110,40'));
        if (L === 2) jobs.push(() => aura(k, h, '255,40,60'));
        return jobs;
      }));
      prefetch('boss', ANIM.boss.map((f) => () => variant('boss_' + f, bossDH('boss_' + f, true), '#ffffff', 0.7))
        .concat([() => aura('boss_walk1', bossDH('boss_walk1', true), '255,90,40'), () => aura('boss_dazed', bossDH('boss_dazed', true), '255,215,110')]));
      if (lv < 3) prefetch('boss|' + lv, heatJobs(lv).concat(lv < 2 ? heatJobs(lv + 1) : []));
    }
    const y0 = -dh + (dazed || dying ? 3 : 2);
    const x0 = -dw / 2;
    const P = (u, w) => [x0 + u * dw, y0 + w * dh];
    // speed lines streaming off the trailing edge while it flies
    if (leaping && spd > 0.15) {
      const cx = b.x + b.w / 2, cy = b.y + b.h * 0.5, sp = Math.hypot(vx, vy) || 1, ux = -vx / sp, uy = -vy / sp;
      c.save();
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const off = (i - 2.5) * 9.5, px = -uy * off, py = ux * off;
        const r0 = 20 + (i % 2) * 5 + Math.abs(off) * 0.25, len = (16 + 22 * spd) * (0.75 + 0.25 * ((i * 7) % 3));
        const ph = (t * 3 + i * 0.37) % 1;
        c.globalAlpha = (0.22 + 0.3 * spd) * (0.6 + 0.4 * Math.sin(ph * Math.PI));
        c.lineWidth = i % 2 ? 1.4 : 2.2; c.strokeStyle = pi >= 1 ? '#ffc8a0' : '#fff0dc';
        c.beginPath(); c.moveTo(cx + px + ux * r0, cy + py + uy * r0); c.lineTo(cx + px + ux * (r0 + len), cy + py + uy * (r0 + len)); c.stroke();
      }
      c.restore();
    }
    c.save();
    c.translate(b.x + b.w / 2 + wob + ox, b.y + b.h - lift + oy);
    if (pivot) c.translate(0, pivot);
    if (rot) c.rotate(rot);
    if (pivot) c.translate(0, -pivot);
    if (dazed && !bframed) { c.translate(0, -b.h / 2); c.scale(1, -1); c.translate(0, b.h / 2); }
    c.scale(b.dir < 0 ? -1 : 1, 1);
    c.translate(0, -walkBob);
    if (pivot) { c.translate(0, pivot); c.scale(sx, sy); c.translate(0, -pivot); } else c.scale(sx, sy);
    if (auraRgb && bframed) drawAura(c, aura(bkey, dh, auraRgb), x0, y0, auraA);
    // knockout: a pulsing white hit-flash outline so the whole silhouette reads through the blast
    if (dying && bframed) drawAura(c, edge(bkey, dh, '255,255,255', 1.1), x0, y0, Math.min(1, koA));
    drawV(c, v, x0, y0);
    if (bframed && !fl && heat > 0 && keyFilters()) {
      // escalation light: hot spines, burning eyes and magma cracks breathe with the phase
      const ha = heat >= 3 ? 0.3 + 0.3 * koA : (heat >= 2 ? 0.75 : 0.6) + 0.35 * Math.sin(t * (heat >= 2 ? 9 : 5.5));
      drawAura(c, heatGlow(bkey, dh, heat), x0, y0, ha);
    }
    if (bframed && !fl) {
      // phase escalation: crystals run hotter, eyes burn red
      if (pi >= 1 && CRYSTALS[nm] && !dying) {
        const [cx, cy] = P(CRYSTALS[nm][0], CRYSTALS[nm][1]);
        A.drawGlow(c, cx, cy, dw * 0.4, pi >= 2 ? '255,60,50' : '255,130,50', (pi >= 2 ? 0.55 : 0.42) + 0.18 * Math.sin(t * (pi >= 2 ? 9 : 6)), dh * 0.28);
      }
      if ((pi >= 1 || windup || b.charging) && EYES[nm] && !dazed && !dying) {
        for (const [u, w] of EYES[nm]) {
          const [ex, ey] = P(u, w);
          A.drawGlow(c, ex, ey, 5 + 1.5 * Math.sin(t * 12) + pi, '255,40,30', 0.9);
          A.drawGlow(c, ex, ey, 2.2, '255,230,200', 0.5 + 0.3 * Math.sin(t * 12));
        }
      }
      // spit wind-up: the gullet glows brighter until the minion pops out
      if (nm === 'spit' && (st !== 'spit' || !b.spat)) {
        const k = st === 'spit' ? clamp01(b.t / 0.55) : clamp01(b.mouth);
        const [mx, my] = P(MOUTH[0], MOUTH[1]);
        A.drawGlow(c, mx, my, 7 + 9 * k + Math.sin(t * 30) * 1.5, '190,255,110', 0.45 + 0.55 * k);
        A.drawGlow(c, mx, my, 3 + 3 * k, '255,255,220', 0.5 + 0.5 * k);
      }
      // death throes: the cracks blaze white-hot and the spines flare
      if (dying) {
        const k = clamp01(b.t / 2.6);
        if (CRYSTALS[nm]) { const [cx, cy] = P(CRYSTALS[nm][0], CRYSTALS[nm][1]); A.drawGlow(c, cx, cy, dw * 0.4, '255,170,90', (0.25 + 0.2 * k) * koA, dh * 0.2); }
      }
      // flipped: glowing, pulsing target on the exposed belly
      if (dazed) {
        const [bx, by] = P(BELLY[0], BELLY[1]);
        const pz = 0.5 + 0.5 * Math.sin(t * 9);
        A.drawGlow(c, bx, by, 20 + 5 * pz, '255,210,90', 0.7 + 0.3 * pz, 14 + 3 * pz);
        const r = 9 + 3 * pz;
        c.lineCap = 'round';
        // dark-backed rings so the target reads on the pale belly
        for (const [lw, col] of [[3, 'rgba(70,20,0,0.55)'], [1.5, `rgba(255,${200 + Math.round(40 * pz)},90,1)`]]) {
          c.lineWidth = lw; c.strokeStyle = col;
          c.beginPath(); c.ellipse(bx, by, r, r * 0.72, 0, 0, Math.PI * 2); c.stroke();
          c.beginPath(); c.ellipse(bx, by, r * 0.42, r * 0.3, 0, 0, Math.PI * 2); c.stroke();
          c.beginPath();
          for (const sd of [-1, 1]) { c.moveTo(bx + sd * (r + 1.5), by); c.lineTo(bx + sd * (r + 5), by); c.moveTo(bx, by + sd * (r * 0.72 + 1.5)); c.lineTo(bx, by + sd * (r * 0.72 + 4.5)); }
          c.stroke();
        }
      }
    }
    if (b.crack > 0 && !dazed && !dying) {
      c.strokeStyle = 'rgba(255,220,120,0.9)'; c.lineWidth = 1.2;
      for (let i = 0; i < b.crack && i < 4; i++) {
        c.beginPath(); const qx = -16 + i * 10; c.moveTo(qx, -40); c.lineTo(qx + 3, -33); c.lineTo(qx - 2, -27); c.lineTo(qx + 2, -20); c.stroke();
      }
    }
    c.restore();
    if (dazed) A.stars(c, b.x + b.w / 2, b.y - 16, t, { n: 5, rx: 26, ry: 5, size: 7 });
    if (dying) A.stars(c, b.x + b.w / 2 + ox, b.y - 10, t * 1.6, { n: 6, rx: 30, ry: 6, size: 7.5 });
  };
  A.bossPreview = function (c, t) {
    A.boss(c, { x: -30, y: -40, w: 60, h: 40, dir: 1, state: 'walk', onGround: true, anim: t, phase: 1, crack: 0, wobble: 0, mouth: Math.sin(t * 2) > 0.5 ? 1 : 0, flash: 0, invuln: 0, spat: true }, t);
  };

  // ------------------------------------------------------------- pickups
  const basePickup = A.pickup;
  A.pickup = function (c, k, t) {
    const key = k.kind === 'coin' ? 'coin' : 'gem_' + k.kind;
    if (!IMG[key]) return basePickup(c, k, t);
    if (k.life < 2 && Math.floor(t * 12) % 2 === 0) return;
    const x = k.x + 4, y = k.y + 4;
    if (k.kind === 'coin') {
      const sx = Math.max(0.15, Math.abs(Math.cos(k.t * 4)));
      A.drawGlow(c, x, y, 7, '255,210,90', 0.3);
      c.save(); c.translate(x, y); c.scale(sx, 1);
      drawV(c, variant('coin', 9), -4.5 * IMG.coin.width / IMG.coin.height, -4.5);
      c.restore();
      return;
    }
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.35;
    c.fillStyle = A.gemColor[k.kind]; c.beginPath(); c.arc(x, y, 7 + Math.sin(t * 6), 0, 7); c.fill(); c.restore();
    const im = IMG[key], dh = 11, dw = dh * im.width / im.height;
    drawV(c, variant(key, dh), x - dw / 2, y - dh / 2 + Math.sin(t * 4) * 0.8);
  };
})();
