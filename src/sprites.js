// Painted actors. Loads assets/, bakes each frame once per display scale (tint, dark keyline, soft
// top light) and draws it, so a frame of gameplay is plain drawImage calls.
(function () {
  const G = window.G;
  const A = (G.Art = {});
  const clamp = G.clamp, TAU = Math.PI * 2;
  const sc = () => (G.Main && G.Main.scale) || 1;

  // ------------------------------------------------------------------ loading
  const S = 'assets/sprites/', LIST = {
    bg: 'assets/bg.webp', ledge: 'assets/ledge.webp', logo: 'assets/logo.webp',
    p1_dead: S + 'p1_dead.webp', p2_dead: S + 'p2_dead.webp', log: S + 'log.webp', bubble: S + 'bubble.webp',
    gem_shield: S + 'gem_shield.webp', gem_swift: S + 'gem_swift.webp', gem_mega: S + 'gem_mega.webp', gem_quake: S + 'gem_quake.webp',
  };
  const WALK = ['walk1', 'walk2', 'walk3', 'walk4', 'dazed'], FLY = ['fly1', 'fly2', 'fly3', 'fly4'];
  const HERO = ['run1', 'run2', 'run3', 'run4', 'idle1', 'idle2', 'jump', 'fall'];
  const ANIM = {
    p1: HERO, p2: HERO, grub: WALK, quill: WALK, mole: WALK, rime: WALK, blob: WALK,
    sting: [...FLY, 'dazed'], bat: [...FLY, 'hang'], wisp: ['fx1', 'fx2', 'fx3', 'fx4', 'puff'],
    boss: ['walk1', 'walk2', 'walk3', 'spit', 'leap', 'dazed'],
  };
  for (const [k, fs] of Object.entries(ANIM)) for (const f of fs) LIST[`${k}_${f}`] = `${S}anim/${k}_${f}.webp`;
  const IMG = (G.IMG = {});
  const ASSETS = (G.ASSETS = { total: 0, loaded: 0, failed: [] });
  for (const [k, src] of Object.entries(LIST)) {
    const im = new Image();
    ASSETS.total++;
    im.onload = () => { IMG[k] = im; ASSETS.loaded++; };
    im.onerror = () => { ASSETS.failed.push(src); console.warn('[thunk] missing asset:', src); };
    im.src = src;
  }
  A.ready = () => ASSETS.loaded + ASSETS.failed.length >= ASSETS.total && ASSETS.failed.length === 0;
  A.progress = () => ASSETS.loaded / ASSETS.total;

  // ------------------------------------------------------------------ baked variants
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
  A.canvas = mk;
  const scr = [];
  function scratch(i, w, h) {
    let cv = scr[i] || (scr[i] = mk(1, 1));
    if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
    const g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.shadowBlur = 0; g.shadowColor = 'transparent';
    g.imageSmoothingQuality = 'high'; g.clearRect(0, 0, cv.width, cv.height);
    return g;
  }
  const cache = new Map();
  let cacheScale = 0;
  function flat(slot, src, w, h, col) {
    const g = scratch(slot, w, h);
    g.drawImage(src, 0, 0, w, h, 0, 0, w, h); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, w, h);
    return scr[slot];
  }
  // [colour, strength, lift]: recolours the paint but keeps its shading, then lifts it with light
  const TINTS = { cold: ['#4cc4ff', 0.85, 0.2], rage: ['#e0281c', 0.62, 0], spicy: ['#ff6a1a', 0.8, 0.1] };
  // key: image, h: drawn height in logical px, tint: name in TINTS
  function baked(key, h, tint) {
    const s = sc();
    if (s !== cacheScale) { cache.clear(); cacheScale = s; }
    const id = key + '|' + Math.round(h * 4) + (tint ? '|' + tint : '');
    let v = cache.get(id);
    if (v) return v;
    const im = IMG[key], w = (h * im.width) / im.height;
    const bw = Math.max(1, Math.round(w * s)), bh = Math.max(1, Math.round(h * s)), o = Math.max(1, 0.75 * s), pad = Math.ceil(o) + 2;
    const b = scratch(0, bw, bh); b.drawImage(im, 0, 0, bw, bh);
    if (tint) {
      const [c, a, lift] = TINTS[tint];
      b.globalCompositeOperation = 'color'; b.globalAlpha = a; b.fillStyle = c; b.fillRect(0, 0, bw, bh);
      if (lift) { b.globalCompositeOperation = 'screen'; b.globalAlpha = lift; b.fillStyle = '#ffffff'; b.fillRect(0, 0, bw, bh); }
      b.globalCompositeOperation = 'destination-in'; b.globalAlpha = 1; b.drawImage(im, 0, 0, bw, bh);
    }
    const dark = flat(1, scr[0], bw, bh, '#150a1e');
    const cv = mk(bw + pad * 2, bh + pad * 2), g = cv.getContext('2d');
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.drawImage(dark, 0, 0, bw, bh, pad + Math.cos(a) * o, pad + Math.sin(a) * o, bw, bh); }
    g.drawImage(scr[0], 0, 0, bw, bh, pad, pad, bw, bh);
    // a soft light from above
    flat(2, scr[0], bw, bh, '#fff2dc');
    const r = scr[2].getContext('2d'); r.globalCompositeOperation = 'destination-out'; r.drawImage(scr[0], 0, 0, bw, bh, 0.3 * s, 0.8 * s, bw, bh);
    g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.34; g.drawImage(scr[2], 0, 0, bw, bh, pad, pad, bw, bh);
    v = { cv, pad: pad / s, w: cv.width / s, h: cv.height / s, bw: bw / s, bh: bh / s };
    cache.set(id, v);
    return v;
  }
  A.baked = baked;
  // draw a frame with its feet at the origin, horizontally centred
  function put(c, key, h, tint, cx = 0.5) {
    const v = baked(key, h, tint);
    c.drawImage(v.cv, -v.bw * cx - v.pad, -v.bh - v.pad, v.w, v.h);
    return v;
  }
  A.put = put;

  // ------------------------------------------------------------------ shared bits of light
  const glows = {};
  function glowSprite(rgb) {
    if (glows[rgb]) return glows[rgb];
    const cv = mk(64, 64), g = cv.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, `rgba(${rgb},1)`); r.addColorStop(0.35, `rgba(${rgb},0.45)`); r.addColorStop(0.7, `rgba(${rgb},0.11)`); r.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return (glows[rgb] = cv);
  }
  A.glow = function (c, x, y, rx, rgb, a, ry = rx) {
    if (a <= 0.01) return;
    const pa = c.globalAlpha, op = c.globalCompositeOperation;
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = pa * Math.min(1, a);
    c.drawImage(glowSprite(rgb), x - rx, y - ry, rx * 2, ry * 2);
    c.globalAlpha = pa; c.globalCompositeOperation = op;
  };
  let shadowCv = null;
  // contact shadow on the skin below (x, y): fades and spreads with height
  A.shadow = function (c, x, y, w) {
    const gy = G.Drum.y(x), up = gy - y;
    if (up > 130) return;
    if (!shadowCv) { shadowCv = mk(64, 32); const g = shadowCv.getContext('2d'), r = g.createRadialGradient(32, 16, 0, 32, 16, 16); r.addColorStop(0, 'rgba(8,2,16,0.75)'); r.addColorStop(1, 'rgba(8,2,16,0)'); g.setTransform(2, 0, 0, 1, -32, 0); g.fillStyle = r; g.fillRect(0, 0, 64, 32); }
    const k = 1 - up / 130, ww = w * (0.75 + 0.35 * (1 - k));
    c.globalAlpha = 0.75 * k; c.drawImage(shadowCv, x - ww / 2, gy - 2.6, ww, 6); c.globalAlpha = 1;
  };
  A.starPath = function (c, x, y, r, n = 4, inner = 0.34, rot = 0) {
    c.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = rot - Math.PI / 2 + (i * Math.PI) / n, q = i % 2 ? r * inner : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    c.closePath();
  };
  function dizzy(c, x, y, t, r, k = 1) {
    for (let i = 0; i < 3; i++) {
      const a = t * 5 + (i * TAU) / 3, z = Math.sin(a);
      A.starPath(c, x + Math.cos(a) * r, y + z * r * 0.28, (2 + z * 0.4) * k, 5, 0.45, a);
      c.fillStyle = z > -0.3 ? '#ffe27a' : '#c99a3a'; c.fill();
    }
  }

  // ------------------------------------------------------------------ thunklings
  const HERO_H = 25;
  const heroH = (pre, f) => HERO_H * (f === 'dead' ? 0.86 : IMG[`${pre}_${f}`].height / IMG[`${pre}_idle1`].height);
  A.TEAM = ['#ffb13d', '#3fe0cf'];
  A.TEAM_RGB = ['255,177,61', '63,224,207'];
  A.player = function (c, p, t) {
    if (p.out) return;
    const pre = p.idx ? 'p2' : 'p1';
    let f = 'idle1', rot = 0, lift = 0, sx = p.sx, sy = p.sy;
    const sad = p.state === 'caught' || p.state === 'grabbed';
    if (p.state === 'slam') { f = 'jump'; rot = Math.PI * clamp(p.t / 0.1, 0, 1); }
    else if (p.state === 'stuck') { f = 'jump'; rot = Math.PI; lift = 7; }
    else if (p.state === 'tumble') { f = p.invuln > 0 ? 'dead' : 'fall'; rot = p.rot; } // fresh out of the king: X-eyed
    else if (sad) f = 'fall';
    else if (!p.grounded) { f = p.vy < 40 ? 'jump' : 'fall'; rot = clamp(p.vx / 124, -1, 1) * 0.12; }
    else if (p.brace) { sx *= 1.18; sy *= 0.76; f = 'idle2'; }
    else if (Math.abs(p.vx) > 14) { f = 'run' + (1 + (Math.floor(p.stride / 9) % 4)); lift = -Math.abs(Math.sin((p.stride / 18) * Math.PI)) * 1.4; rot = clamp(p.vx / 124, -1, 1) * 0.07; }
    else { f = (t + p.idx * 0.9) % 3.1 > 2.95 ? 'idle2' : 'idle1'; const b = Math.sin(t * 4 + p.idx) * 0.018; sx *= 1 - b; sy *= 1 + b; }
    c.save();
    c.translate(p.x, p.y + lift);
    if (p.invuln > 0 && p.state !== 'caught' && Math.floor(t * 16) % 2) c.globalAlpha = 0.45;
    const h = heroH(pre, f);
    if (rot) { c.translate(0, -h * 0.5); c.rotate(rot * (p.state === 'slam' ? p.facing : 1)); c.translate(0, h * 0.5); }
    c.scale(p.facing * sx, sy);
    if (p.state === 'stuck') c.rotate(Math.sin(t * 46) * 0.06); // legs waggling
    put(c, `${pre}_${f}`, h);
    c.restore();
    if (p.bubble && !p.out) { const r = 17 + Math.sin(t * 5) * 0.5; c.globalAlpha = 0.6; c.drawImage(IMG.bubble, p.x - r, p.y - 12 - r, r * 2, r * 2); c.globalAlpha = 1; }
  };
  // the king's aim: a ring that closes on a thunkling who has been in the air too long
  A.lockOn = function (c, p, t) {
    if (p.lock <= 0.06 || p.state === 'caught') return;
    const k = p.lock, y = p.y - 11, r = 25 - 11 * k, col = k > 0.6 ? '#ff4a3a' : '#ffe9c4';
    c.save(); c.translate(p.x, y); c.rotate(t * 1.6);
    c.globalAlpha = Math.min(1, k * 1.6); c.lineCap = 'round';
    for (const [w, s] of [[3, '#1a0a1c'], [1.5, col]]) { c.lineWidth = w; c.strokeStyle = s; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(0, 0, r, i * (TAU / 4) + 0.3, (i + 1) * (TAU / 4) - 0.3); c.stroke(); } }
    c.restore();
  };

  // ------------------------------------------------------------------ critters
  const SIZE = { grub: 14.5, quill: 18, sting: 16.5, mole: 17.5, rime: 16, bat: 15, blob: 18.5, mini: 10.5, wisp: 15 };
  const REF = { sting: 'fly1', bat: 'fly1', wisp: 'fx1', blob: 'walk2' };
  A.critter = function (c, e, t) {
    const key = e.type === 'mini' ? 'blob' : e.type;
    const fl = e.type === 'sting' || e.type === 'bat', air = e.state === 'air' || e.state === 'blown' || e.state === 'caught';
    let f, flip = false;
    if (e.type === 'wisp') f = 'fx' + (1 + (Math.floor(e.anim * 11) % 4));
    else if (e.type === 'bat') f = e.state === 'hang' ? 'hang' : 'fly' + (1 + (Math.floor(e.anim * (e.state === 'carry' ? 20 : 13)) % 4));
    else if (e.state === 'dazed' || (air && e.soft)) f = 'dazed';
    else if (fl) f = 'fly' + (1 + (Math.floor(e.anim * 18) % 4));
    else f = 'walk' + (1 + (Math.floor(e.anim * (3 + e.def.speed * 0.2)) % 4));
    if (e.type === 'bat' && e.state === 'air') flip = true;
    const k = `${key}_${f}`, h = SIZE[e.type] * (IMG[k].height / IMG[`${key}_${REF[key] || 'walk1'}`].height);
    c.save();
    let jx = 0;
    if (e.state === 'dazed' && e.dazeT < 0.9) jx = Math.sin(t * 50) * 0.9;
    if (e.state === 'aim' || (e.state === 'hang' && e.aim)) jx = Math.sin(t * 60) * 0.8;
    c.translate(e.x + jx, e.y);
    if (e.state === 'hang') { put(c, k, h); c.restore(); return; }
    if (air) { c.translate(0, -h / 2); c.rotate(e.rot); c.translate(0, h / 2); }
    if (flip) { c.translate(0, -h / 2); c.scale(1, -1); c.translate(0, h / 2); }
    c.scale((e.dir < 0 ? -1 : 1) * e.sx, e.sy);
    if (e.type === 'blob' || e.type === 'mini') { const w = Math.sin(e.anim * 6) * 0.05; c.scale(1 + w, 1 - w); }
    put(c, k, h);
    c.restore();
    if (e.type === 'wisp') A.glow(c, e.x, e.y - 6, 20 + Math.sin(t * 17) * 2, '255,140,50', 0.42);
    if (e.state === 'dazed') dizzy(c, e.x, e.y - h - 2, t + e.anim, 6, e.dazeT < 0.9 ? 0.7 : 1);
  };
  A.icon = function (c, type, x, y, h) { // a still portrait, feet at y
    const key = type === 'mini' ? 'blob' : type, f = REF[key] || 'walk1';
    c.save(); c.translate(x, y); put(c, `${key}_${f}`, h); c.restore();
  };
  A.puff = function (c, x, y, k) { const h = 11 + k * 8; c.globalAlpha = 1 - k; c.save(); c.translate(x, y - k * 9); const im = IMG.wisp_puff, w = (h * im.width) / im.height; c.drawImage(im, -w / 2, -h, w, h); c.restore(); c.globalAlpha = 1; };

  // ------------------------------------------------------------------ the king
  // crown seat per frame: [u, v, tilt] as fractions of the frame (facing right)
  const CROWN = { walk1: [0.795, 0.205, 0.16], walk2: [0.775, 0.2, 0.16], walk3: [0.8, 0.205, 0.16], spit: [0.735, 0.1, -0.12], leap: [0.71, 0.145, 0.1] };
  function crown(c, w) { // a stubby gold crown, origin at the centre of its base
    const h = w * 0.62, g = c.createLinearGradient(0, -h, 0, 0);
    g.addColorStop(0, '#ffe88a'); g.addColorStop(0.55, '#ffc23a'); g.addColorStop(1, '#c97a18');
    c.beginPath(); c.moveTo(-w / 2, 0); c.lineTo(-w * 0.58, -h * 0.82); c.lineTo(-w * 0.27, -h * 0.42); c.lineTo(0, -h); c.lineTo(w * 0.27, -h * 0.42); c.lineTo(w * 0.58, -h * 0.82); c.lineTo(w / 2, 0); c.quadraticCurveTo(0, h * 0.2, -w / 2, 0); c.closePath();
    c.lineJoin = 'round'; c.lineWidth = 1.7; c.strokeStyle = '#1e0c18'; c.stroke(); c.fillStyle = g; c.fill();
    c.fillStyle = '#ff5a6a'; c.beginPath(); c.arc(0, -h * 0.2, w * 0.09, 0, TAU); c.fill();
    c.fillStyle = '#6be8d8'; for (const s of [-1, 1]) { c.beginPath(); c.arc(s * w * 0.3, -h * 0.18, w * 0.065, 0, TAU); c.fill(); }
  }
  A.crown = crown;
  A.kingFrame = function (k) {
    if (k.state === 'sleep') return 'dazed';
    if (k.tongue || k.state === 'burp' || k.spatT > 0) return 'spit';
    if (k.meal || k.state === 'leap' || k.state === 'full') return 'leap';
    if (k.state === 'walk') return 'walk' + (1 + (Math.floor(k.anim * 3.4) % 3));
    return 'walk1';
  };
  A.king = function (c, k, t) {
    const f = A.kingFrame(k), im = IMG['boss_' + f], ref = IMG.boss_walk1;
    const h = k.h * (im.height / ref.height), grow = k.shownH / k.h; // bake at the settled size, scale while growing
    let sx = k.sx, sy = k.sy, jx = 0, tint = null;
    const belly = G.Game.belly;
    if (k.frozen > 0) { tint = 'cold'; jx = Math.sin(t * 70) * 0.7; }
    else if (k.spiced > 0) { tint = 'spicy'; jx = Math.sin(t * 60) * 1.1; }
    else if (k.hangry) tint = 'rage';
    if (k.state === 'windup') { const w = clamp(k.t / (k.leap ? k.leap.wind : 0.5), 0, 1); sy *= 1 - 0.24 * w; sx *= 1 + 0.17 * w; jx = Math.sin(t * 55) * w * 1.3; }
    else if (k.state === 'full') { const w = clamp(k.t / 0.9, 0, 1); sx *= 1 + 0.13 * w; sy *= 1 + 0.05 * w; jx = Math.sin(t * 64) * (0.4 + 1.8 * w); }
    else if (k.state === 'burp') { jx = Math.sin(t * 50) * 1.5; sx *= 1.03; }
    else if (k.state === 'sleep') { const b = Math.sin(t * 1.5) * 0.035; sy *= 1 + b; sx *= 1 - b * 0.5; }
    else if (k.meal) { const b = Math.sin(k.meal.t * 26) * 0.045; sx *= 1 + b; sy *= 1 - b; }
    else if (k.state !== 'leap') { const b = Math.sin(t * (k.hangry ? 6 : 2.4)) * 0.016; sy *= 1 + b; sx *= 1 - b; sx *= 0.97 + 0.07 * belly; }
    else { const v = k.t / k.leap.dur; sy *= v < 0.5 ? 1.1 : 1.04; sx *= 0.94; }
    c.save();
    c.translate(k.x + jx, k.y + 1.5);
    if (k.state === 'leap') c.rotate((k.leap.x1 > k.leap.x0 ? 1 : -1) * (k.t / k.leap.dur - 0.5) * 0.24);
    c.scale(k.dir * sx * grow, sy * grow);
    const v = put(c, 'boss_' + f, h, tint);
    const cr = CROWN[f];
    if (cr) { c.save(); c.translate((cr[0] - 0.5) * v.bw, (cr[1] - 1) * v.bh); c.rotate(cr[2]); crown(c, k.h * 0.25); c.restore(); }
    c.restore();
  };

  A.tongue = function (c, k) {
    const T = k.tongue; if (!T) return;
    const m = k.mouth, pts = [m, ...T.path, T];
    const w = 4.2 + k.level * 0.22;
    c.lineCap = 'round'; c.lineJoin = 'round';
    const trace = () => {
      c.beginPath(); c.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], d = Math.hypot(b.x - a.x, b.y - a.y);
        c.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + d * 0.07, b.x, b.y); // a little slack
      }
    };
    trace(); c.lineWidth = w + 2.6; c.strokeStyle = '#2a0818'; c.stroke();
    c.beginPath(); c.arc(T.x, T.y, w * 1.12 + 1.3, 0, TAU); c.fillStyle = '#2a0818'; c.fill();
    trace(); c.lineWidth = w; c.strokeStyle = '#e8506e'; c.stroke();
    c.beginPath(); c.arc(T.x, T.y, w * 1.12, 0, TAU); c.fillStyle = '#f46a84'; c.fill();
    c.save(); c.translate(0, -w * 0.22); trace(); c.lineWidth = w * 0.28; c.strokeStyle = 'rgba(255,205,212,0.85)'; c.stroke(); c.restore();
  };

  // ------------------------------------------------------------------ falling rock
  const rocks = {};
  A.rock = function (c, r, t) {
    const id = r.seed % 3;
    if (!rocks[id + '|' + sc()]) {
      const s = sc(), cv = mk(22 * s, 34 * s), g = cv.getContext('2d'), R = G.rng(id * 91 + 7); g.scale(s, s); g.translate(11, 1);
      g.beginPath(); g.moveTo(-8, 1); for (let i = 1; i < 6; i++) g.lineTo(-8 + i * 1.3 + (R() - 0.5) * 1.4, 1 + i * 5.2); g.lineTo(0, 32); for (let i = 5; i > 0; i--) g.lineTo(8 - i * 1.3 + (R() - 0.5) * 1.4, 1 + i * 5.2); g.lineTo(8, 1); g.closePath();
      g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = '#150a1e'; g.stroke();
      const q = g.createLinearGradient(-8, 0, 8, 0); q.addColorStop(0, '#a99cc0'); q.addColorStop(0.45, '#77698f'); q.addColorStop(1, '#43375a'); g.fillStyle = q; g.fill();
      g.strokeStyle = 'rgba(30,18,46,0.5)'; g.lineWidth = 0.8; for (const yy of [8, 15, 21]) { g.beginPath(); g.moveTo(-6 + yy * 0.2, yy); g.lineTo(0, yy + 2.5); g.lineTo(6 - yy * 0.22, yy - 0.5); g.stroke(); }
      rocks[id + '|' + s] = cv;
    }
    const j = r.state === 'warn' ? Math.sin(t * 60) * 1.2 * (r.t / r.warn) : 0;
    c.drawImage(rocks[id + '|' + sc()], r.x - 11 + j, r.y - 17, 22, 34);
  };

  // bake the common frames once so the first bite never hitches
  let warmed = 0;
  A.warm = function () {
    if (warmed === sc() || !A.ready()) return;
    warmed = sc();
    for (const pre of ['p1', 'p2']) for (const f of [...HERO, 'dead']) baked(`${pre}_${f}`, heroH(pre, f));
    for (const type of Object.keys(SIZE)) { const key = type === 'mini' ? 'blob' : type; for (const f of ANIM[key]) baked(`${key}_${f}`, SIZE[type] * (IMG[`${key}_${f}`].height / IMG[`${key}_${REF[key] || 'walk1'}`].height)); }
  };
})();
