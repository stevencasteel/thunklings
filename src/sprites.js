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
  // thick: the earthy critters (olive grub, brown mole, teal blob) get a heavier keyline and a
  // stronger top rim so their edge always reads brighter than the brick and moss behind them
  function variant(key, dh, tc, ta, lvl, thick) {
    const s = checkScale();
    const id = key + '|' + Math.round(dh * 100) + '|' + (tc || '') + (ta || '') + (lvl ? '|L' + lvl : '') + (thick ? '|T' : '');
    let v = vCache.get(id);
    if (v) return v;
    const im = IMG[key], dw = (dh * im.width) / im.height;
    const bw = Math.max(1, Math.round(dw * s)), bh = Math.max(1, Math.round(dh * s));
    const o = Math.max(1, OUT * (thick ? 1.3 : 1) * s), pad = Math.ceil(o) + 2;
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
    const rd = Math.max(1, (thick ? 1.05 : 0.8) * s);
    rg.drawImage(bd, 0, 0, bw, bh, rd * 0.4, rd, bw, bh);
    g.globalAlpha = thick ? 0.68 : RIM_A; g.globalCompositeOperation = 'source-atop';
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
  // rim2(): a two-tone team rim behind a hero: a dark keyline outside a saturated colour band, so
  // the silhouette reads over white flashes as well as over the dark cave. hollow: the body itself
  // is cut out (the x-ray outline drawn over whatever hides the hero).
  function rim2(key, dh, rgb, wl, hollow) {
    const s = checkScale();
    const id = (hollow ? 'X' : 'R') + key + '|' + Math.round(dh * 100) + '|' + rgb + '|' + wl;
    let v = vCache.get(id);
    if (v) return v;
    const im = IMG[key], dw = (dh * im.width) / im.height;
    const bw = Math.max(1, Math.round(dw * s)), bh = Math.max(1, Math.round(dh * s));
    const r1 = Math.max(1, OUT * s) + Math.max(1, wl * s), r2 = r1 + Math.max(1, 0.75 * s), pad = Math.ceil(r2) + 2;
    const bd = body(im, bw, bh, null, 0);
    const cv = document.createElement('canvas'); cv.width = bw + pad * 2; cv.height = bh + pad * 2;
    const g = cv.getContext('2d');
    const ring = (sil, r) => {
      for (const rr of [r, r * 0.72, r * 0.45]) for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        g.drawImage(sil, 0, 0, bw, bh, pad + Math.cos(a) * rr, pad + Math.sin(a) * rr, bw, bh);
      }
    };
    ring(silhouette(1, bd, bw, bh, '#0a0618'), r2);
    ring(silhouette(1, bd, bw, bh, `rgb(${rgb})`), r1);
    if (hollow) {
      // keep a thin dark keyline on the inside too, then punch the body out
      const k = silhouette(1, bd, bw, bh, '#0a0618');
      g.globalCompositeOperation = 'source-atop';
      g.globalAlpha = 0.9;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, rr = Math.max(1, 0.55 * s);
        g.drawImage(k, 0, 0, bw, bh, pad + Math.cos(a) * rr, pad + Math.sin(a) * rr, bw, bh);
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'destination-out';
      g.drawImage(bd, 0, 0, bw, bh, pad, pad, bw, bh);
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

  // Tier hue ladder. RED is reserved for danger telegraphs (Dangler dive, stalactite marks, boss
  // landing), so tiers climb amber -> orange -> violet-magenta and a frenzied last critter pulses
  // hot pink. The wake-up tell is its own thing (white countdown ring + "!" + kicking pose).
  const TIER_TINT = [null, ['#ffc43a', 0.3], ['#ff8216', 0.4], ['#b44cff', 0.48]];
  const TIER_AURA = [null, '255,204,64', '255,132,26', '184,82,255'];
  const FRENZY_HI = ['#ff3cb4', 0.55], FRENZY_LO = ['#ff3cb4', 0.3], FRENZY_AURA = '255,70,186';
  const WHITE = ['#ffffff', 0.75], WAKE_FL = ['#ffffff', 0.5], WAKE_T = 1.2;
  // earthy critters (olive grub, brown mole, teal blob) sit on olive/brown ledges and in front of
  // teal mushrooms: they get a heavier keyline, a stronger top rim and a pale outer back-light
  const EARTHY = { grub: 1, mole: 1, blob: 1, mini: 1 };
  const BACK_RGB = '240,236,255', BACK_W = 1.05; // ring width measured past the 0.9 px keyline
  // drawn height in logical px
  const SPEC = { grub: 13, quill: 16, sting: 15, mole: 15, rime: 14, bat: 13, blob: 17, mini: 10 };
  const PLAYER_H = 21, BOSS_H = 58;
  const TEAM = ['255,170,60', '70,240,255'];
  const TEAM_EDGE = ['255,196,84', '120,248,255'];
  const TEAM_RIM = ['255,178,52', '30,226,255']; // saturated: holds its hue over a white flash
  const TEAM_HEX = ['#ffb234', '#1ee2ff'];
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
        const h = enemyDH(type, key, ak, ak !== key);
        variant(ak, h, null, 0, 0, !!EARTHY[type]); // tinted variants are built on first use (~1 ms each)
        if (EARTHY[type]) edge(ak, h, BACK_RGB, BACK_W);
      }
    }
    for (const pre of ['p1', 'p2']) {
      if (!IMG[pre + '_idle']) continue;
      const animated = ready(pre);
      const f = animated ? PLAYER_H / fr(pre, 'idle1').height : PLAYER_H / IMG[pre + '_idle'].height;
      const keys = animated ? ANIM[pre].map((n) => `${pre}_${n}`) : [pre + '_idle', pre + '_run'];
      for (const k of keys) { const h = IMG[k].height * f; variant(k, h); aura(k, h, TEAM[pre === 'p1' ? 0 : 1]); rim2(k, h, TEAM_RIM[pre === 'p1' ? 0 : 1], 0.6); }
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
  // Every ledge is ONE cached strip per display scale and arena-damage level: the painted brick
  // run, rounded mossy end-stones on its open ends, and per-ledge dressing (hanging roots, tiny
  // glowing mushrooms, cracks, stone corbels under the long ledges). From boss phase II the arena
  // physically breaks: bitten-off ends and glowing cracks on the ledges, a molten seam and cracks
  // across the floor (more in phase III). Purely visual: collision never changes.
  const basePlatform = A.platform;
  const LEDGE_H = 14, DEC_UP = 10, DEC_DN = 22, CAP_PAD = 9;
  const stripCache = new WeakMap();
  let floorCache = null;
  // ledges touching a screen edge continue one tile past it (screen-wrap + shake overscan)
  const ledgeRange = (p) => [p.x <= 0 ? -1 : 0, p.tiles + (p.x + p.w >= W ? 1 : 0)];
  // arena damage level (0 intact, 1 phase II, 2 phase III), cross-faded when it changes
  let arenaLvl = -1, arenaPrev = -1, arenaAt = -99;
  A.setArenaDamage = function (lvl, t, boss) {
    if (arenaLvl < 0) arenaLvl = lvl;
    else if (lvl !== arenaLvl) { arenaPrev = arenaLvl; arenaLvl = lvl; arenaAt = t; }
    // in the boss wave, the next level's broken ledges are prepared a slice per frame ahead of need
    if (boss && lvl < 2 && G.level && IMG.ledge && IMG.floor) {
      const nx = lvl + 1, id = 'arena' + nx;
      if (!queued.has(id)) prefetch(id, G.level.plats.filter((p) => !p.isQuake).map((p) => () => { if (p.isFloor) floorStrip(p, nx); else ledgeStrip(p, nx); }));
    }
  };
  G.on('qaReset', () => { arenaLvl = -1; arenaPrev = -1; });
  const arenaFade = (t) => (arenaPrev >= 0 ? clamp01((t - arenaAt) / 1.1) : 1);

  // -- dressing helpers (logical px, drawn into the strip once)
  const INK = '#1a0c10';
  function drip(g, x, y, len) {
    g.lineCap = 'round';
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(26,20,4,0.8)';
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 0.6, y + len * 0.5, x - 0.2, y + len); g.stroke();
    g.lineWidth = 0.8; g.strokeStyle = '#7d8c22';
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 0.6, y + len * 0.5, x - 0.2, y + len); g.stroke();
    g.fillStyle = '#a9b83a'; g.beginPath(); g.arc(x - 0.2, y + len + 0.3, 0.75, 0, Math.PI * 2); g.fill();
  }
  function rootStrand(g, x, y, len, sway, R) {
    const cx = x + sway * 0.9, cy = y + len * 0.45, ex = x + sway * (0.3 + R() * 0.5), ey = y + len;
    const path = () => { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(cx, cy, ex, ey); };
    g.lineCap = 'round';
    path(); g.lineWidth = 2.1; g.strokeStyle = INK; g.stroke();
    path(); g.lineWidth = 1.1; g.strokeStyle = '#6e4c34'; g.stroke();
    g.beginPath(); g.moveTo(x - 0.3, y + 1); g.quadraticCurveTo(cx - 0.4, cy, ex - 0.3, ey - 1.5);
    g.lineWidth = 0.4; g.strokeStyle = 'rgba(214,170,120,0.55)'; g.stroke();
    // a hair root or two
    for (let k = 0; k < 2; k++) {
      const u = 0.35 + 0.4 * R(), px = x + (cx - x) * 2 * u * (1 - u) + (ex - x) * u * u, py = y + (cy - y) * 2 * u * (1 - u) + (ey - y) * u * u;
      const d = R() < 0.5 ? -1 : 1;
      g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + d * 1.6, py + 1, px + d * 2.4, py + 2.6 + R() * 1.5);
      g.lineWidth = 1.2; g.strokeStyle = INK; g.stroke();
      g.lineWidth = 0.55; g.strokeStyle = '#7a5638'; g.stroke();
    }
  }
  function corbel(g, x, y) {
    // a stepped masonry corbel under a long ledge (y: its top, tucked behind the bricks)
    const blk = (x0, y0, w, h, c0, c1) => {
      g.beginPath();
      if (g.roundRect) g.roundRect(x0, y0, w, h, 1.2); else g.rect(x0, y0, w, h);
      const gr = g.createLinearGradient(0, y0, 0, y0 + h);
      gr.addColorStop(0, c0); gr.addColorStop(1, c1);
      g.fillStyle = gr; g.fill();
      g.lineWidth = 0.9; g.strokeStyle = INK; g.stroke();
      g.fillStyle = 'rgba(255,232,196,0.25)'; g.fillRect(x0 + 0.6, y0 + 0.5, w - 1.2, 0.7);
    };
    blk(x - 5, y, 10, 3.6, '#7f6650', '#55423a');
    blk(x - 3.4, y + 3.3, 6.8, 2.9, '#6e5646', '#45352f');
    blk(x - 1.9, y + 5.9, 3.8, 2.3, '#5e4a3e', '#3a2d28');
    g.fillStyle = '#7d8c22'; g.fillRect(x - 4.4, y + 3.2, 2.4, 0.8); // a moss lip on the step
  }
  function shroom(g, x, y, h, rx, col) {
    // tiny glowing cave mushroom: a fat dome cap on a short stem, soft halo baked in
    const hr = rx * 3.6, cy = y - h;
    const hg = g.createRadialGradient(x, cy, 0, x, cy, hr);
    hg.addColorStop(0, col.replace('rgb', 'rgba').replace(')', ',0.55)')); hg.addColorStop(0.45, col.replace('rgb', 'rgba').replace(')', ',0.18)')); hg.addColorStop(1, col.replace('rgb', 'rgba').replace(')', ',0)'));
    g.fillStyle = hg; g.fillRect(x - hr, cy - hr, hr * 2, hr * 2);
    g.beginPath(); g.moveTo(x - 0.9, y + 0.3); g.lineTo(x - 0.6, cy); g.lineTo(x + 0.6, cy); g.lineTo(x + 0.9, y + 0.3); g.closePath();
    g.fillStyle = '#e6dcef'; g.fill(); g.lineWidth = 0.6; g.strokeStyle = INK; g.stroke();
    const cap = () => { g.beginPath(); g.moveTo(x - rx, cy + 0.2); g.bezierCurveTo(x - rx, cy - rx * 1.05, x + rx, cy - rx * 1.05, x + rx, cy + 0.2); g.quadraticCurveTo(x, cy - rx * 0.12, x - rx, cy + 0.2); g.closePath(); };
    cap(); g.lineWidth = 1; g.strokeStyle = INK; g.stroke();
    g.fillStyle = col; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath(); g.arc(x - rx * 0.35, cy - rx * 0.45, rx * 0.22, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x + rx * 0.3, cy - rx * 0.25, rx * 0.15, 0, Math.PI * 2); g.fill();
  }
  const SHROOM = ['rgb(94,240,212)', 'rgb(240,138,216)', 'rgb(170,150,255)'];
  function crackLine(g, x, y0, y1, R, w) {
    g.beginPath(); g.moveTo(x, y0);
    let px = x;
    for (let y = y0 + 1.5; y < y1; y += 1.4 + R() * 1.2) { px += (R() - 0.5) * 2.2; g.lineTo(px, y); }
    g.lineWidth = w; g.stroke();
  }
  // one open end: a rounded mossy boulder (plus a smaller stone tucked under it) hiding the flat cut
  function endCap(g, xe, top, dir, R, shrooms) {
    g.save(); g.translate(xe, top); g.scale(dir, 1);
    // under-stone
    g.beginPath(); g.ellipse(-3.2, 9.2, 4.6, 3, 0, 0, Math.PI * 2);
    let gr = g.createLinearGradient(0, 6, 0, 12.4);
    gr.addColorStop(0, '#7d6249'); gr.addColorStop(1, '#45352c');
    g.fillStyle = gr; g.fill(); g.lineWidth = 1; g.strokeStyle = INK; g.stroke();
    // boulder
    const bp = () => {
      g.beginPath(); g.moveTo(-9.5, 0.6);
      g.bezierCurveTo(-8, -2.6, -1, -2.8, 1.6, -1.6);
      g.bezierCurveTo(4.2, -0.4, 4.4, 4.6, 2.6, 7.4);
      g.bezierCurveTo(1, 9.6, -5.5, 10, -9.5, 8.6);
      g.closePath();
    };
    bp();
    gr = g.createLinearGradient(-6, -2.5, -2, 9.5);
    gr.addColorStop(0, '#b39677'); gr.addColorStop(0.45, '#8a6e54'); gr.addColorStop(1, '#4c392e');
    g.fillStyle = gr; g.fill(); g.lineWidth = 1.1; g.strokeStyle = INK; g.stroke();
    g.save(); bp(); g.clip();
    g.fillStyle = 'rgba(20,8,6,0.3)'; g.beginPath(); g.ellipse(1.5, 6.5, 4, 4.5, 0.3, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(26,12,10,0.7)'; g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(-3.6, 2.2); g.lineTo(-2.4, 4.2); g.lineTo(-3.2, 6.6); g.stroke();
    g.strokeStyle = 'rgba(255,236,206,0.4)'; g.lineWidth = 0.5;
    g.beginPath(); g.moveTo(-3.2, 2.4); g.lineTo(-2, 4.2); g.stroke();
    g.restore();
    // moss draped over the crown, scalloped edge, drips over the outer face
    g.beginPath(); g.moveTo(-10, 0.8);
    g.bezierCurveTo(-8.4, -3.4, -0.6, -3.6, 2.2, -2.2);
    g.bezierCurveTo(4, -1.2, 4.6, 1, 4.2, 2.6);
    const sc = [[3.4, 1.8], [2.6, 3.4], [1.6, 2], [0.4, 3.2], [-1, 1.6], [-2.6, 2.8], [-4.2, 1.4], [-6, 2.4], [-7.8, 1.2], [-10, 2]];
    for (const [u, v] of sc) g.lineTo(u, v + (R() - 0.5) * 0.6);
    g.closePath();
    g.fillStyle = '#5c6a1c'; g.fill(); g.lineWidth = 0.8; g.strokeStyle = 'rgba(24,18,4,0.9)'; g.stroke();
    g.fillStyle = '#8c9b26';
    g.beginPath(); g.ellipse(-3.6, -1.4, 4.6, 1.1, -0.05, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#b4c23c';
    for (let i = 0; i < 5; i++) g.fillRect(-8 + i * 2.4 + R() * 0.8, -2.2 - R() * 0.7, 1.1, 0.7);
    drip(g, 3.6, 2.2, 3 + R() * 4);
    drip(g, 0.6, 3, 2 + R() * 3);
    if (R() < 0.7) drip(g, -5, 2.4, 1.5 + R() * 2.5);
    if (shrooms) {
      const col = SHROOM[Math.floor(R() * SHROOM.length)];
      shroom(g, -4.6, -2.2, 2, 2.1, col);
      shroom(g, -1.4, -2.2, 1.3, 1.5, col);
      if (R() < 0.5) shroom(g, -7.4, -1.4, 1.1, 1.2, col);
    }
    g.restore();
  }
  // brick run (no ice; the live path paints ice over the cached strip)
  function paintTiles(g, p) {
    const im = IMG.ledge, dh = LEDGE_H, k = im.height / dh, srcW = im.width;
    const [i0, i1] = ledgeRange(p);
    for (let i = i0; i < i1; i++) {
      const tx = p.x + i * 8, w = i < 0 || i >= p.tiles ? 8 : Math.min(8, p.x + p.w - tx);
      const sx = ((tx * k) % srcW + srcW) % srcW;
      const sw = Math.min(w * k, srcW - sx);
      g.drawImage(im, sx, 0, sw, im.height, tx, p.y - 3, sw / k + 0.35, dh);
      if (sw < w * k - 0.5) {
        const rest = w * k - sw;
        g.drawImage(im, 0, 0, rest, im.height, tx + sw / k, p.y - 3, rest / k + 0.35, dh);
      }
    }
  }
  function paintLedge(g, p, lvl, e) {
    const R = G.rng(((p.x * 31 + p.y * 977) | 0) + 17);
    const top = p.y, under = p.y + 7.5, xl = p.x, xr = p.x + p.w;
    const openL = xl > 0, openR = xr < W;
    const lo = openL ? xl + 10 : xl + 4, hi = openR ? xr - 10 : xr - 4;
    // behind the bricks: corbels under the long ledges, then hanging roots
    // e.ext: where dressing spills above / below the main band (only those bits are blitted)
    const ext = (x0, y0, x1, y1) => e.ext.push([x0, y0, x1, y1]);
    if (p.w >= 150) {
      const n = p.w >= 190 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const x = Math.round(lo + (hi - lo) * (n === 1 ? 0.5 : 0.22 + 0.56 * i) + (R() - 0.5) * 10);
        corbel(g, x, under - 1); ext(x - 6.5, under - 1, x + 6.5, under + 9);
      }
    }
    const roots = 1 + Math.floor(R() * (p.w >= 150 ? 3 : 2));
    for (let i = 0; i < roots; i++) {
      const x = lo + R() * (hi - lo), len = 6 + R() * 11, sway = (R() - 0.5) * 7;
      rootStrand(g, x, under, len, sway, R); ext(x - 5 + Math.min(0, sway), under, x + 5 + Math.max(0, sway), under + len + 5);
    }
    paintTiles(g, p);
    // weathering cracks on the brick face
    const cracks = Math.floor(R() * 3);
    for (let i = 0; i < cracks; i++) {
      const x = lo + R() * (hi - lo);
      g.strokeStyle = 'rgba(18,8,6,0.8)'; crackLine(g, x, top + 2, top + 7.5, R, 0.7);
    }
    // end caps on the open ends (mushrooms on some), a mushroom cluster on some ledge tops
    if (openL) { endCap(g, xl + 1.5, top, -1, R, R() < 0.55); ext(xl - 4.5, top - 13, xl + 13, top + 18); }
    if (openR) { endCap(g, xr - 1.5, top, 1, R, R() < 0.55); ext(xr - 13, top - 13, xr + 4.5, top + 18); }
    if (R() < 0.6) {
      const x = R() < 0.5 ? lo + 2 + R() * 8 : hi - 2 - R() * 8, col = SHROOM[Math.floor(R() * SHROOM.length)];
      shroom(g, x, top - 1.2, 2.2, 1.5, col); shroom(g, x + 2.4, top - 1.1, 1.4, 1, col);
      ext(x - 6.5, top - 12, x + 8.5, top);
    }
    if (lvl) damageLedge(g, p, lvl, G.rng(((p.x * 13 + p.y * 71) | 0) + 101 * lvl), e);
  }
  // molten crack, painted only onto existing stone (source-atop): a soft heat halo, then a dark
  // split whose width swells and tapers per segment, an orange core and a white-hot thread
  function hotCrack(g, pts, glowW, wMax = 1.3) {
    const n = pts.length - 1;
    if (n < 1) return;
    const path = () => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i <= n; i++) g.lineTo(pts[i][0], pts[i][1]); };
    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.lineCap = 'round'; g.lineJoin = 'round';
    path(); g.lineWidth = glowW; g.strokeStyle = 'rgba(255,96,24,0.2)'; g.stroke();
    path(); g.lineWidth = glowW * 0.45; g.strokeStyle = 'rgba(255,130,50,0.28)'; g.stroke();
    for (const [k, col] of [[1, '#170403'], [0.5, '#ff7a1c'], [0.2, '#ffe6a8']]) {
      g.strokeStyle = col;
      for (let i = 0; i < n; i++) {
        const tp = Math.sin(Math.PI * (i + 0.5) / n), w = (0.35 + (wMax - 0.35) * tp) * k;
        if (k < 0.3 && tp < 0.45) continue;
        g.lineWidth = Math.max(0.15, w);
        g.beginPath(); g.moveTo(pts[i][0], pts[i][1]); g.lineTo(pts[i + 1][0], pts[i + 1][1]); g.stroke();
      }
    }
    g.restore();
  }
  function jag(x, y, dx, dy, n, R, amp) {
    const pts = [[x, y]];
    for (let i = 1; i <= n; i++) pts.push([x + (dx * i) / n + (R() - 0.5) * amp, y + (dy * i) / n + (R() - 0.5) * amp * 0.5]);
    return pts;
  }
  function damageLedge(g, p, lvl, R, e) {
    const top = p.y, xl = p.x, xr = p.x + p.w;
    const ends = [];
    if (xl > 0) ends.push([xl + 1.5, -1]);
    if (xr < W) ends.push([xr - 1.5, 1]);
    // bites knocked out of the open ends (bottom corner; the top corner too in phase III)
    const bites = [];
    const BOT = [[6, 1.8], [2.4, 3], [0.8, 5.4], [-2.4, 6.2], [-3.4, 8.8], [-7.2, 9.8], [-8.8, 14], [6, 14]];
    const CHIP = lvl >= 2 ? [[6, -6], [-2.6, -6], [-2, -2.6], [-0.2, -0.8], [1.8, 0.6], [3, 2.6], [6, 2.8]]
      : [[6, -6], [0.8, -6], [0.4, -2.8], [1.8, -1.2], [3.2, 0.4], [6, 0.8]];
    for (const [xe, d] of ends) {
      bites.push(BOT.map(([u, v]) => [xe + d * u, top + v + (u < 5 ? (R() - 0.5) * 0.8 : 0)]));
      bites.push(CHIP.map(([u, v]) => [xe + d * u, top + v]));
    }
    if (p.w > 100) {
      // a chunk knocked out of the underside (bigger in phase III)
      const bx = p.x + p.w * (0.3 + 0.4 * R()), bt = top + 8.5, k = lvl >= 2 ? 1 : 0.6;
      bites.push([[bx - 6 * k, bt + 6], [bx - 4.4 * k, bt - 0.4 * k], [bx - 1.5 * k, bt - 2.4 * k], [bx + 1.6 * k, bt - 1.4 * k], [bx + 3.8 * k, bt - 2.2 * k], [bx + 6 * k, bt + 6]]);
    }
    g.save();
    g.globalCompositeOperation = 'destination-out';
    for (const b of bites) { g.beginPath(); g.moveTo(b[0][0], b[0][1]); for (const q of b) g.lineTo(q[0], q[1]); g.closePath(); g.fill(); }
    g.restore();
    // broken faces: a dark lip with a hot rim, as if the stone glows from inside
    for (const b of bites) {
      const edge = b.slice(1, b.length - 1);
      hotCrack(g, edge, 2.6);
    }
    // glowing cracks splitting the bricks (2 in phase II, 4 in phase III), some from the bites
    const n = lvl >= 2 ? 4 : 2;
    for (let i = 0; i < n; i++) {
      let x;
      if (i < ends.length) x = ends[i][0] - ends[i][1] * (6 + R() * 6);
      else x = p.x + 14 + R() * Math.max(10, p.w - 28);
      if (x < 2 || x > W - 2) x = Math.max(6, Math.min(W - 6, x));
      const pts = jag(x, top - 0.5, (R() - 0.5) * 6, 9, 5, R, 2.2);
      hotCrack(g, pts, 3.4);
      // a branch
      const j = pts[2];
      hotCrack(g, jag(j[0], j[1], (R() < 0.5 ? -1 : 1) * (3 + R() * 3), 3 + R() * 2, 3, R, 1.4), 2.2);
      e.glows.push([x, top + 4]);
    }
    // a broken chunk dangling from each bitten end, about to drop, still glowing at the break
    for (const [xe, d] of ends) {
      const ax = xe - d * 6.4, ay = top + 9.5;
      g.save(); g.translate(ax, ay); g.rotate(d * (0.5 + 0.25 * R())); g.scale(d, 1);
      const P = [[-0.6, -0.4], [3, 0.2], [3.9, 3.2], [1.4, 4.6], [-0.6, 2.6]];
      g.beginPath(); g.moveTo(P[0][0], P[0][1]); for (const q of P) g.lineTo(q[0], q[1]); g.closePath();
      const gr = g.createLinearGradient(0, -0.5, 0, 4.6);
      gr.addColorStop(0, '#9a7d61'); gr.addColorStop(1, '#4a382d');
      g.fillStyle = gr; g.fill(); g.lineWidth = 0.8; g.strokeStyle = INK; g.stroke();
      g.lineCap = 'round';
      g.lineWidth = 0.9; g.strokeStyle = '#ff7a1c'; g.beginPath(); g.moveTo(-0.4, -0.2); g.lineTo(2.6, 0.3); g.stroke();
      g.lineWidth = 0.35; g.strokeStyle = '#ffe6a8'; g.beginPath(); g.moveTo(0.2, -0.1); g.lineTo(2, 0.25); g.stroke();
      g.restore();
    }
  }
  function ledgeStrip(p, lvl) {
    const s = sc();
    let arr = stripCache.get(p);
    if (!arr || arr.s !== s) { arr = { s, v: [] }; stripCache.set(p, arr); }
    let e = arr.v[lvl];
    if (e) return e;
    const [i0, i1] = ledgeRange(p);
    const xa = p.x + i0 * 8, xb = p.x + p.w + (i1 > p.tiles ? 8 : 0);
    const X0 = xa - CAP_PAD, X1 = xb + CAP_PAD, Y0 = p.y - 3 - DEC_UP, Y1 = p.y - 3 + LEDGE_H + DEC_DN;
    const cv = document.createElement('canvas'); cv.width = Math.ceil((X1 - X0) * s); cv.height = Math.ceil((Y1 - Y0) * s);
    const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.scale(s, s); g.translate(-X0, -Y0);
    e = { cv, X0, Y0, w: cv.width / s, h: cv.height / s, s, glows: [], ext: [], rects: null };
    paintLedge(g, p, lvl, e);
    e.rects = stripRects(e, p.y - 4.5, p.y + 12.5);
    arr.v[lvl] = e;
    return e;
  }
  // Blit plan for a resting ledge: the full-width main band plus only the slices of the canvas
  // where dressing hangs below / sprouts above it (merged so no pixel is drawn twice). Most of the
  // strip canvas is transparent; skipping it keeps the per-frame blend area near the old strip's.
  function stripRects(e, b0, b1) {
    const s = e.s, out = [];
    const dev = (x0, y0, x1, y1) => {
      const sx = Math.max(0, Math.floor((x0 - e.X0) * s)), sy = Math.max(0, Math.floor((y0 - e.Y0) * s));
      const ex = Math.min(e.cv.width, Math.ceil((x1 - e.X0) * s)), ey = Math.min(e.cv.height, Math.ceil((y1 - e.Y0) * s));
      if (ex > sx && ey > sy) out.push([sx, sy, ex - sx, ey - sy]);
    };
    dev(e.X0, b0, e.X0 + e.w, b1);
    const by0 = Math.floor((b0 - e.Y0) * s) / s + e.Y0, by1 = Math.ceil((b1 - e.Y0) * s) / s + e.Y0;
    for (const below of [false, true]) {
      const iv = e.ext.filter((r) => (below ? r[3] > by1 : r[1] < by0)).map((r) => [r[0], r[1], r[2], r[3]]).sort((a, b) => a[0] - b[0]);
      const m = [];
      for (const r of iv) {
        const L = m[m.length - 1];
        if (L && r[0] <= L[2]) { L[2] = Math.max(L[2], r[2]); L[1] = Math.min(L[1], r[1]); L[3] = Math.max(L[3], r[3]); } else m.push(r);
      }
      for (const r of m) if (below) dev(r[0], by1, r[2], r[3]); else dev(r[0], r[1], r[2], by0);
    }
    return out;
  }
  function blitStrip(c, e) {
    const s = e.s;
    for (const [sx, sy, sw, sh] of e.rects) c.drawImage(e.cv, sx, sy, sw, sh, e.X0 + sx / s, e.Y0 + sy / s, sw / s, sh / s);
  }
  // a bumped ledge: the main band sliced into 8 px columns that ride the bump wave; each hanging
  // or sprouting bit rides the wave at its own x
  function blitStripLive(c, p, e) {
    const [i0, i1] = ledgeRange(p), s = e.s, band = e.rects[0], by = e.Y0 + band[1] / s, bh = band[3] / s;
    const at = (x) => p.offsetAt(Math.min(p.x + p.w - 1, Math.max(p.x, x)));
    for (let i = i0 - 1; i <= i1; i++) {
      const first = i < i0, last = i >= i1;
      const tx = first ? e.X0 : p.x + i * 8, tw = first ? p.x + i0 * 8 - e.X0 : last ? e.X0 + e.w - tx : 8;
      if (tw <= 0) continue;
      const off = at(tx + (first ? tw : last ? 0 : 4));
      const sx = (tx - e.X0) * s, sw = Math.min(e.cv.width - sx, (tw + 0.35) * s);
      c.drawImage(e.cv, sx, band[1], sw, band[3], tx, by + off, sw / s, bh);
    }
    for (let k = 1; k < e.rects.length; k++) {
      const [sx, sy, sw, sh] = e.rects[k];
      c.drawImage(e.cv, sx, sy, sw, sh, e.X0 + sx / s, e.Y0 + sy / s + at(e.X0 + (sx + sw / 2) / s), sw / s, sh / s);
    }
  }
  A.platform = function (c, p, t, charges) {
    if (p.hidden) return;
    if (p.isQuake) return A.quakeStone(c, p, t, charges);
    const lvl = Math.max(0, arenaLvl), fade = arenaFade(t);
    if (p.isFloor) {
      if (!IMG.floor) { basePlatform(c, p, t, charges); c.fillStyle = '#3a2a3a'; c.fillRect(-M, H, W + 2 * M, M); return; }
      const q = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
      const f = floorStrip(p, lvl);
      c.drawImage(f.cv, -M, f.y0, W + 2 * M, f.h);
      if (fade < 1) { const pa = c.globalAlpha; c.globalAlpha = pa * (1 - fade); const f0 = floorStrip(p, Math.max(0, arenaPrev)); c.drawImage(f0.cv, -M, f0.y0, W + 2 * M, f0.h); c.globalAlpha = pa; }
      c.imageSmoothingQuality = q;
      // the molten seams breathe
      if (lvl) for (let i = 0; i < f.glows.length; i++) {
        const [x, y] = f.glows[i];
        A.drawGlow(c, x, y, 13 + 3 * Math.sin(t * 2.3 + i * 1.7), lvl >= 2 ? '255,120,40' : '255,96,40', fade * (0.32 + 0.16 * Math.sin(t * 3.1 + i * 2.3)), 6);
      }
      return;
    }
    if (!IMG.ledge) return basePlatform(c, p, t, charges);
    // a resting ledge is a handful of 1:1 blits; only a bumped one is sliced into columns
    const bumped = p.bumps.length > 0;
    const e = ledgeStrip(p, lvl);
    const q = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
    if (!bumped) {
      blitStrip(c, e);
      if (fade < 1) { const pa = c.globalAlpha; c.globalAlpha = pa * (1 - fade); blitStrip(c, ledgeStrip(p, Math.max(0, arenaPrev))); c.globalAlpha = pa; }
    } else blitStripLive(c, p, e);
    c.imageSmoothingQuality = q;
    // frost on the bricks (rime)
    for (let i = 0; i < p.tiles; i++) {
      if (!(p.ice[i] > 0)) continue;
      const tx = p.x + i * 8, w = Math.min(8, p.x + p.w - tx), off = bumped ? p.offsetAt(tx + 4) : 0;
      const a = Math.min(1, p.ice[i] / 2);
      c.fillStyle = `rgba(170,235,255,${0.8 * a})`; c.fillRect(tx, p.y - 2 + off, w, 4);
      c.fillStyle = `rgba(255,255,255,${0.9 * a})`; c.fillRect(tx + ((i * 3) % 5), p.y - 2 + off, 2, 1);
    }
    if (lvl && e.glows.length) for (let i = 0; i < e.glows.length; i++) {
      const [x, y] = e.glows[i], off = p.bumps.length ? p.offsetAt(x) : 0;
      A.drawGlow(c, x, y + off, 6 + 1.5 * Math.sin(t * 2.7 + i), '255,110,40', fade * (0.3 + 0.18 * Math.sin(t * 3.3 + i * 1.9 + p.x)));
    }
  };
  // floor: cached strip, overscanned M px left/right and below the screen; broken variants add a
  // molten seam under the turf and glowing cracks running down through the bricks
  function floorStrip(p, lvl) {
    const s = sc(), y0 = p.y - 4;
    if (!floorCache || floorCache.s !== s || floorCache.y0 !== y0) floorCache = { s, y0, v: [] };
    let f = floorCache.v[lvl];
    if (f) return f;
    const im = IMG.floor, dh = H - y0, k = im.height / dh, dw = im.width / k;
    const cv = document.createElement('canvas'); cv.width = (W + 2 * M) * s; cv.height = (dh + M) * s;
    const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.scale(s, s); g.translate(M, 0);
    for (let x = -dw; x < W + M; x += dw) {
      // brick rows continue below the screen edge
      g.drawImage(im, 0, im.height * 0.45, im.width, im.height * 0.55, x, dh - 1, dw + 0.5, dh * 0.55);
      g.drawImage(im, x, 0, dw + 0.5, dh);
    }
    f = { cv, y0, h: dh + M, glows: [] };
    if (lvl) {
      const R = G.rng(9001 + 37 * lvl);
      const seamY = 7.5;
      // molten seam(s) under the turf, broken into runs
      const runs = lvl >= 2 ? [[-6, 150], [176, 304], [330, 486]] : [[40, 150], [300, 420]];
      for (const [a, b] of runs) {
        const pts = [];
        for (let x = a; x <= b; x += 3 + R() * 4) pts.push([x, seamY + (R() - 0.5) * 2.4]);
        hotCrack(g, pts, lvl >= 2 ? 6 : 4.5, lvl >= 2 ? 1.8 : 1.5);
        for (let x = a + 20; x < b - 10; x += 46 + R() * 30) f.glows.push([x, y0 + seamY]);
      }
      // cracks splitting down through the bricks
      const n = lvl >= 2 ? 11 : 6;
      for (let i = 0; i < n; i++) {
        const x = 18 + ((i + R() * 0.6) / n) * (W - 36);
        const pts = jag(x, seamY - 1, (R() - 0.5) * 10, 9 + R() * (dh - 12), 6, R, 3);
        hotCrack(g, pts, 3.6);
        const j = pts[2 + Math.floor(R() * 3)];
        hotCrack(g, jag(j[0], j[1], (R() < 0.5 ? -1 : 1) * (4 + R() * 5), 3 + R() * 4, 3, R, 1.6), 2.4);
      }
    }
    floorCache.v[lvl] = f;
    return f;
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
  // the pose shared by the hero and its x-ray outline (one reused object: no per-frame allocation)
  const PP = { key: '', dw: 0, dh: 0, sx: 1, sy: 1, pv: 0, bob: 0 };
  function playerPose(p, t) {
    const pre = p.idx ? 'p2' : 'p1';
    if (!IMG[pre + '_idle']) return null;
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
      if (!IMG[key]) return null;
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
    PP.key = key; PP.dw = im.width * f; PP.dh = im.height * f;
    // squash & stretch, slightly exaggerated so it reads in a still: pinned at the feet on the
    // ground, at the head while it is squashed against a ledge (head bump), else about the middle
    PP.sx = 1 + ((p.sx || 1) - 1) * 1.15; PP.sy = 1 + ((p.sy || 1) - 1) * 1.15;
    PP.pv = p.dead || p.onGround || (PP.sy >= 1 && p.vy < 0) ? 0 : p.sqHold > 0 || (PP.sy < 0.95 && p.vy <= 0) ? -PP.dh + 1 : -PP.dh * 0.5;
    PP.bob = moving ? Math.abs(Math.sin(p.anim * Math.PI / 16)) * (animated ? 0.7 : 1.2) : 0; // stride bob
    return PP;
  }
  function playerXf(c, p, P) {
    c.translate(p.x + p.w / 2, p.y + p.h);
    if (p.dead) { c.translate(0, -p.h / 2); c.rotate(Math.min(Math.PI, p.deathT * 8)); c.translate(0, p.h / 2); }
    if (P.bob) c.translate(0, -P.bob);
    if (P.pv) c.translate(0, P.pv);
    c.scale(p.facing * P.sx, P.sy);
    if (P.pv) c.translate(0, -P.pv);
  }
  A.player = function (c, p, t) {
    if (p.out) return;
    const P = playerPose(p, t);
    if (!P) return basePlayer(c, p, t);
    const { key, dw, dh } = P, ti = p.idx ? 1 : 0;
    const blink = p.invuln > 0 && !p.dead && Math.floor(t * 18) % 2 === 0;
    c.save();
    playerXf(c, p, P);
    if (blink) c.globalAlpha = 0.35;
    // team-colour rim (P1 amber, P2 saturated cyan, each with a dark keyline outside it so it
    // still cuts out over a white flash) + soft glow so a hero never gets lost in a crowd
    if (!p.dead) {
      drawAura(c, aura(key, dh, TEAM[ti]), -dw / 2, -dh + 1, (p.idx ? 0.75 : 0.5) + 0.12 * Math.sin(t * 3 + p.idx));
      drawV(c, rim2(key, dh, TEAM_RIM[ti], 0.6), -dw / 2, -dh + 1);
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
  // X-ray outline (Smash-style): drawn over whatever hides a hero (the knocked-out boss, a flying
  // critter, a big impact flash). k: 0..1 strength; fill: also lay a see-through team-tinted body.
  A.playerXray = function (c, p, t, k, fill) {
    if (p.out || p.dead || k <= 0.02) return;
    const P = playerPose(p, t);
    if (!P) return;
    const { key, dw, dh } = P, ti = p.idx ? 1 : 0;
    const pulse = 0.85 + 0.15 * Math.sin(t * 9 + p.idx);
    c.save();
    playerXf(c, p, P);
    const pa = c.globalAlpha;
    if (fill) {
      c.globalAlpha = pa * k * 0.62;
      drawV(c, variant(key, dh, TEAM_HEX[ti], 0.5), -dw / 2, -dh + 1);
    }
    c.globalAlpha = pa * Math.min(1, k * pulse);
    drawV(c, rim2(key, dh, TEAM_RIM[ti], 0.6, true), -dw / 2, -dh + 1);
    c.restore();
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
    // about to wake (last 1.2 s): white blink, kicking legs-up struggle, countdown ring + "!"
    const waking = dazed && dz < WAKE_T, wk = waking ? clamp01(1 - dz / WAKE_T) : 0;
    const hit = e.flash > 0 && Math.floor(t * 30) % 2 === 0;
    const thick = !!EARTHY[e.type];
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
    let tt = e.frenzy && !dazed && !kicked ? (Math.floor(t * 9) % 2 ? FRENZY_HI : FRENZY_LO) : TIER_TINT[ti];
    if (hit) tt = WHITE;
    else if (waking && Math.floor(t * (7 + 9 * wk)) % 2 === 0) tt = WAKE_FL;
    const v = tt ? variant(akey, dh, tt[0], tt[1], 0, thick) : variant(akey, dh, null, 0, 0, thick);
    // glowing aura in the tier's hue (never red); a pulsing white one while it is about to wake
    let auraRgb = null, auraA = 0, shakeArm = 0;
    if (!kicked) {
      if (e.frenzy) { auraRgb = FRENZY_AURA; auraA = 0.78 + 0.22 * Math.sin(t * 20); }
      else if (ti >= 1) { auraRgb = TIER_AURA[ti]; auraA = (ti >= 3 ? 0.72 : ti >= 2 ? 0.7 : 0.62) + 0.18 * Math.sin(t * (3 + 2 * ti)); }
      if (dazed) auraA *= 0.4;
      if (waking) { auraRgb = '255,255,255'; auraA = 0.35 + 0.45 * Math.abs(Math.sin(t * 14)); }
      // danglers: armed (about to drop) or diving -> hot red outline as a dive-bomb warning
      const armed = e.type === 'bat' && (e.state === 'swoop' || (e.state === 'perch' && ((e.aim && e.aim.armed) || (e.cool != null && e.cool < 1))));
      if (armed) {
        const arm = e.state === 'swoop' ? 1 : e.aim && e.aim.k != null ? Math.max(0.35, e.aim.k) : clamp01(1.15 - e.cool);
        auraRgb = '255,50,50'; auraA = Math.max(auraA, (0.5 + 0.4 * Math.abs(Math.sin(t * 14))) * arm);
        if (e.state === 'perch') shakeArm = Math.sin(t * 55) * 0.7 * arm;
      }
    }
    const pid = framed && (tt || auraRgb) && !kicked && !dazed ? e.type + '|' + (tt ? tt[0] + tt[1] : '') + '|' + auraRgb : null;
    if (pid && !queued.has(pid)) {
      const jobs = [];
      for (const f of ANIM[key]) {
        const ak = `${key}_${f}`, h = enemyDH(e.type, key, ak, true);
        if (tt) jobs.push(() => variant(ak, h, tt[0], tt[1], 0, thick));
        if (auraRgb) jobs.push(() => aura(ak, h, auraRgb));
      }
      prefetch(pid, jobs);
    }
    const dazedFrame = framed && akey.endsWith('_dazed');
    let shakeX = shakeArm + (dazed && dz < 1.6 ? Math.sin(t * 60) * (waking ? 0.8 + 0.6 * wk : 0.4 + 0.6 * urg) : 0);
    if (e.frenzy && !dazed && !kicked) shakeX += Math.sin(t * 53) * 0.7;
    const hop = waking ? -Math.abs(Math.sin(t * 13)) * (0.8 + 1.6 * wk) : 0;
    c.save();
    c.translate(e.x + e.w / 2 + shakeX, e.y + e.h + hop);
    if (kicked) {
      // squash on the boot (frozen through the hit-stop), then stretched along the flight path;
      // the deformation follows the velocity, the spin rides on top of it
      const vx = e.vx || 0, vy = e.vy || 0, sp = Math.hypot(vx, vy), a = Math.atan2(vy, vx);
      const imp = clamp01(1 - (e.t || 0) / 0.07), k = clamp01(sp / 240) * (1 - imp);
      const along = 1 + 0.5 * k - 0.32 * imp, across = 1 - 0.3 * k + 0.3 * imp;
      c.translate(0, -dh / 2);
      if (sp > 1) { c.rotate(a); c.scale(along, across); c.rotate(-a); }
      c.rotate(e.rot);
      c.translate(0, dh / 2);
    }
    if (waking) {
      // legs-up struggle: rocking side to side and kicking, faster as the wake nears
      const kick = Math.sin(t * (18 + 14 * wk));
      c.translate(0, -dh / 2); c.rotate(kick * (0.1 + 0.16 * wk)); c.scale(1 + 0.07 * kick, 1 - 0.07 * kick); c.translate(0, dh / 2);
    }
    if (e.state === 'emerge') c.globalAlpha = Math.min(1, 0.7 + e.t * 1.5);
    const upside = ((dazed && e.type !== 'bat') || e.state === 'perch') && !dazedFrame && !hang;
    if (upside) { c.translate(0, -dh / 2); c.scale(1, -1); c.translate(0, dh / 2); }
    c.scale(e.dir < 0 ? -1 : 1, 1);
    let sx = 1, sy = 1;
    const walking = e.state === 'walk' || e.state === 'emerge';
    if (walking && e.type !== 'sting') { const ph = e.anim * (e.type === 'mini' ? 16 : 10), amp = framed ? 0.5 : 1; sy = 1 + Math.sin(ph) * 0.06 * amp; sx = 1 - Math.sin(ph) * 0.05 * amp; }
    if (e.type === 'blob' || e.type === 'mini') { c.globalAlpha *= 0.96; if (!dazed && !kicked) { sx *= 1 + Math.sin(e.anim * 6) * 0.06; sy *= 1 - Math.sin(e.anim * 6) * 0.06; } }
    if (e.type === 'sting' && !dazed) sy *= 1 + Math.sin(t * 40) * 0.04;
    if (e.type === 'bat' && !framed && ['swoop', 'return', 'flyin'].includes(e.state)) sy *= 0.85 + Math.abs(Math.sin(t * 16)) * 0.3;
    c.scale(sx, sy);
    const x0 = -dw / 2, y0 = hang ? -e.h : -dh + (e.type === 'bat' ? 2 : 1); // bats hang from the ledge underside
    if (auraRgb) drawAura(c, aura(akey, dh, auraRgb), x0, y0, auraA);
    // a pale back-light rim on the earthy critters so they never melt into the mossy ledges
    if (thick) drawV(c, edge(akey, dh, BACK_RGB, BACK_W), x0, y0);
    drawV(c, v, x0, y0);
    c.restore();
    if (dazed) {
      const full = e.dazeTime ? e.dazeTime() : 4;
      A.stars(c, e.x + e.w / 2, e.y - 7, t, { n: 3, rx: 9.5, ry: 2.8, size: 5.6, urgency: urg, frac: dz / full });
      if (waking && A.wakeTell) A.wakeTell(c, e.x + e.w / 2, e.y + e.h - dh * 0.5, dz / WAKE_T, t, Math.max(dw, dh));
    } else if ((e.frenzy || e.angry) && !kicked && e.state !== 'perch') {
      A.angerMark(c, e.x + e.w / 2 + (e.dir < 0 ? -5 : 5), e.y - 4, t, e.frenzy ? 1.1 : 0.85, e.frenzy ? '#ff4ac0' : '#ff9a2a');
    }
  };
  const basePreview = A.enemyPreview;
  A.enemyPreview = function (c, type, x, y, t) {
    if (!IMG[type === 'mini' ? 'blob' : type]) return basePreview(c, type, x, y, t);
    const d = G.ENEMIES[type];
    // (a parading Dangler is flying in, not diving: no red dive-warning outline on the title)
    A.enemy(c, { type, x: x - d.w / 2, y: y - d.h, w: d.w, h: d.h, tier: 0, dir: 1, anim: t, state: type === 'bat' ? 'flyin' : 'walk', t: 1, flash: 0, rot: 0 }, t);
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
  // leap wind-up: the body strobes white-hot / blood-red, quickening as the jump nears
  // wind-up strobe: hot but never so strong that the toad's face and crystals wash out
  const WU_HOT = ['#ffd8a0', 0.2], WU_RED = ['#ff3a1c', 0.3];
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
  const bossTop = new WeakMap();
  A.bossTop = (b) => bossTop.get(b);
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
    const wd = b.windupDur || (G.BOSS && G.BOSS.windup) || 0.45;
    const we = windup ? ease(clamp01(b.t / wd)) : 0;
    if (windup && we > 0.06) tt = Math.floor(t * (8 + 14 * we)) % 3 === 2 ? WU_RED : WU_HOT;
    if (fl) tt = ['#ffffff', 0.7];
    const lvl = fl ? 0 : heat;
    const dh = bossDH(bkey, bframed), dw = dh * IMG[bkey].width / IMG[bkey].height;
    const v = tt ? variant(bkey, dh, tt[0], tt[1], lvl) : variant(bkey, dh, null, 0, lvl);
    const wob = b.wobble > 0 ? Math.sin(t * 60) * 2 : 0;
    // squash & stretch
    const breathe = Math.sin(t * (3 + pi)) * 0.025;
    const gulp = b.mouth > 0 ? Math.sin(t * 30) * 0.05 : 0;
    let sx = 1 - breathe + gulp, sy = 1 + breathe - gulp, ox = 0, oy = 0, rot = 0, lift = 0, pivot = 0, pivotX = 0;
    if (windup) {
      // anticipation: a deep crouch that trembles, rearing back on its hind feet away from the leap
      const thr = Math.sin(t * (26 + 34 * we));
      sx *= 1 + 0.27 * we + 0.03 * we * thr; sy *= 1 - 0.31 * we - 0.03 * we * thr;
      ox = Math.sin(t * 70) * 1.2 * we;
      rot = -(b.dir < 0 ? -1 : 1) * 0.12 * we;
      pivotX = -(b.dir < 0 ? -1 : 1) * dw * 0.34;
    }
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
    if (bframed && (!queued.has('boss') || !queued.has('boss|' + bossHeat(b)))) {
      // this phase's frames first, then the next phase's (so a phase change never hitches)
      const lv = bossHeat(b);
      const heatJobs = (L) => [].concat(...ANIM.boss.map((f) => {
        const k = 'boss_' + f, h = bossDH(k, true), T = PHASE_TINT[L];
        const jobs = [];
        if (L && L < 3 && T) jobs.push(() => variant(k, h, T[0], T[1], L));
        if (L && L < 3) jobs.push(() => heatGlow(k, h, L));
        if (f === 'walk1') { jobs.push(() => variant(k, h, WU_HOT[0], WU_HOT[1], Math.min(2, L))); jobs.push(() => variant(k, h, WU_RED[0], WU_RED[1], Math.min(2, L))); }
        if (L === 1) jobs.push(() => aura(k, h, '255,110,40'));
        if (L === 2) jobs.push(() => aura(k, h, '255,40,60'));
        return jobs;
      }));
      prefetch('boss', ANIM.boss.map((f) => () => variant('boss_' + f, bossDH('boss_' + f, true), '#ffffff', 0.7))
        .concat([() => aura('boss_walk1', bossDH('boss_walk1', true), '255,90,40'), () => aura('boss_walk1', bossDH('boss_walk1', true), '255,236,200'),
          () => variant('boss_walk1', bossDH('boss_walk1', true), WU_HOT[0], WU_HOT[1], 0), () => variant('boss_walk1', bossDH('boss_walk1', true), WU_RED[0], WU_RED[1], 0),
          () => edge('boss_walk1', bossDH('boss_walk1', true), '255,244,214', 1),
          () => aura('boss_dazed', bossDH('boss_dazed', true), '255,215,110')]));
      if (lv < 3) prefetch('boss|' + lv, heatJobs(lv).concat(lv < 2 ? heatJobs(lv + 1) : []));
    }
    const y0 = -dh + (dazed || dying ? 3 : 2);
    const x0 = -dw / 2;
    // where the top of the drawn body is (the in-world crack pips float above it)
    bossTop.set(b, b.y + b.h - lift + oy + y0 * sy);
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
    if (windup) {
      // the ledge glows hot under its feet and light streaks in toward it as it gathers itself
      const fx0 = b.x + b.w / 2, fy = b.y + b.h, beat = 0.5 + 0.5 * Math.sin(t * (14 + 20 * we));
      A.drawGlow(c, fx0, fy - 3, 40 + 12 * we, '255,90,40', 0.3 + 0.4 * we * (0.7 + 0.3 * beat), 10);
      c.save();
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      const cy = b.y + b.h * 0.35;
      // focus lines: two staggered rings of radial dashes closing in on the body
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + 0.17, ph = (t * (2 + 1.6 * we) + (i % 2) * 0.5) % 1;
        const r0 = 40 + 30 * (1 - ph), len = 7 + 12 * (1 - ph);
        c.globalAlpha = (0.25 + 0.55 * we) * Math.sin(ph * Math.PI);
        c.lineWidth = i % 2 ? 1.3 : 2.1; c.strokeStyle = i % 3 ? '#ffd8a8' : '#fff6e8';
        const ca = Math.cos(a), sa = Math.sin(a) * 0.7;
        c.beginPath(); c.moveTo(fx0 + ca * r0, cy + sa * r0); c.lineTo(fx0 + ca * (r0 + len), cy + sa * (r0 + len)); c.stroke();
      }
      c.restore();
    }
    c.save();
    c.translate(b.x + b.w / 2 + wob + ox, b.y + b.h - lift + oy);
    if (pivot || pivotX) c.translate(pivotX, pivot);
    if (rot) c.rotate(rot);
    if (pivot || pivotX) c.translate(-pivotX, -pivot);
    if (dazed && !bframed) { c.translate(0, -b.h / 2); c.scale(1, -1); c.translate(0, b.h / 2); }
    c.scale(b.dir < 0 ? -1 : 1, 1);
    c.translate(0, -walkBob);
    if (pivot) { c.translate(0, pivot); c.scale(sx, sy); c.translate(0, -pivot); } else c.scale(sx, sy);
    if (auraRgb && bframed) drawAura(c, aura(bkey, dh, auraRgb), x0, y0, auraA);
    // knockout: a pulsing white hit-flash outline so the whole silhouette reads through the blast
    if (dying && bframed) drawAura(c, edge(bkey, dh, '255,255,255', 1.1), x0, y0, Math.min(1, koA));
    // wind-up: a white-hot rim that throbs faster as the jump nears
    if (windup && bframed && we > 0.06) {
      const pa = c.globalAlpha;
      c.globalAlpha = pa * (0.55 + 0.45 * Math.abs(Math.sin(t * (9 + 13 * we))));
      drawV(c, edge(bkey, dh, '255,244,214', 1), x0, y0);
      c.globalAlpha = pa;
    }
    drawV(c, v, x0, y0);
    if (windup && bframed && we > 0.06) drawAura(c, aura(bkey, dh, '255,236,200'), x0, y0, (0.02 + 0.05 * we) * (0.6 + 0.4 * Math.sin(t * (20 + 20 * we))));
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
          A.drawGlow(c, ex, ey, 5 + 1.5 * Math.sin(t * 12) + pi + 7 * we, '255,40,30', 0.9);
          A.drawGlow(c, ex, ey, 2.2 + 2.5 * we, '255,230,200', 0.5 + 0.3 * Math.sin(t * 12) + 0.4 * we);
          if (we > 0.2) {
            // the eyes flare: a white lens star on each
            const sz = (5 + 7 * we) * (0.85 + 0.15 * Math.sin(t * 31)), st = A.starSprite('#fff8e8');
            c.drawImage(st, ex - sz / 2, ey - sz / 2, sz, sz);
          }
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
