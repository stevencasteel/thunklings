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
    p1_dead: S + 'p1_dead.webp', p2_dead: S + 'p2_dead.webp', p1_hat: S + 'p1_hat.webp', p2_hat: S + 'p2_hat.webp', log: S + 'log.webp', bubble: S + 'bubble.webp',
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
  // two more tries for a dropped request, then an empty picture: a missing sprite must never stop the game
  function fetchArt(k, src, tries) {
    const im = new Image();
    im.onload = () => { IMG[k] = im; ASSETS.loaded++; };
    im.onerror = () => {
      if (tries < 2) { setTimeout(() => fetchArt(k, src, tries + 1), 500 * (tries + 1)); return; }
      IMG[k] = A.canvas(32, 32); ASSETS.failed.push(src); console.warn('[thunk] missing asset:', src);
    };
    im.src = src + (tries ? '?again=' + tries : '');
  }
  for (const [k, src] of Object.entries(LIST)) { ASSETS.total++; fetchArt(k, src, 0); }
  A.progress = () => (ASSETS.loaded + ASSETS.failed.length) / ASSETS.total;
  A.ready = () => A.progress() >= 1;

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
  const TINTS = { cold: ['#4cc4ff', 0.85, 0.2], rage: ['#e0281c', 0.62, 0], spicy: ['#ff6a1a', 0.8, 0.1], jelly: ['#ff5fb0', 0.72, 0.08], loaf: ['#f0a04a', 0.5, 0.13] };
  // food stands out: warm grubs, pink jelly. Nothing else in the cave is pink or the colour of toast.
  const COAT = { grub: 'loaf', blob: 'jelly', mini: 'jelly' };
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
    const cheer = G.Game.state === 'won' && p.grounded;
    const sad = p.state === 'caught' || p.state === 'grabbed';
    if (p.state === 'slam') { f = 'jump'; rot = Math.PI * clamp(p.t / 0.1, 0, 1); }
    else if (p.state === 'stuck') { f = 'jump'; rot = Math.PI; lift = 7; }
    else if (p.state === 'tumble') { f = p.invuln > 0 ? 'dead' : 'fall'; rot = p.rot; } // fresh out of the king: X-eyed
    else if (sad) f = 'fall';
    else if (cheer) { const b = Math.abs(Math.sin(t * 5 + p.idx * 1.3)); f = b > 0.25 ? 'jump' : 'idle2'; lift = -9 * b; sx *= 1.06 - 0.1 * b; sy *= 0.94 + 0.1 * b; }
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
    if (cheer && !p.idx) { c.translate(0.6, -h * 0.93); c.rotate(-0.06); crown(c, 13); }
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
    put(c, k, h, COAT[e.type]);
    c.restore();
    if (e.type === 'wisp') A.glow(c, e.x, e.y - 6, 20 + Math.sin(t * 17) * 2, '255,140,50', 0.42);
    if (e.state === 'dazed') dizzy(c, e.x, e.y - h - 2, t + e.anim, 6, e.dazeT < 0.9 ? 0.7 : 1);
  };
  A.icon = function (c, type, x, y, h) { // a still portrait, feet at y
    const key = type === 'mini' ? 'blob' : type, f = REF[key] || 'walk1';
    c.save(); c.translate(x, y); put(c, `${key}_${f}`, h, COAT[type]); c.restore();
  };
  A.hat = function (c, idx, x, y, w, rot = 0) { const im = IMG[idx ? 'p2_hat' : 'p1_hat'], h = (w * im.height) / im.width; c.save(); c.translate(x, y); c.rotate(rot); c.drawImage(im, -w / 2, -h, w, h); c.restore(); };
  A.puff = function (c, x, y, k) { const h = 11 + k * 8; c.globalAlpha = 1 - k; c.save(); c.translate(x, y - k * 9); const im = IMG.wisp_puff, w = (h * im.width) / im.height; c.drawImage(im, -w / 2, -h, w, h); c.restore(); c.globalAlpha = 1; };

  // ------------------------------------------------------------------ the king
  // crown seat per frame: [u, v, tilt] as fractions of the frame (facing right)
  const CROWN = { walk1: [0.795, 0.205, 0.16], walk2: [0.775, 0.2, 0.16], walk3: [0.8, 0.205, 0.16], spit: [0.7, 0.066, -0.1], leap: [0.71, 0.135, 0.1] };
  function crown(c, w) { // a stubby gold crown, origin at the centre of its base
    const h = w * 0.62, P = [[-0.5, 0], [-0.58, 0.82], [-0.27, 0.42], [0, 1], [0.27, 0.42], [0.58, 0.82], [0.5, 0]];
    const body = () => { c.beginPath(); for (const [x, y] of P) c.lineTo(x * w, -y * h); c.quadraticCurveTo(0, h * 0.24, -w / 2, 0); c.closePath(); };
    c.lineJoin = 'round';
    // the far side of the rim, seen through the gaps
    c.beginPath(); c.moveTo(-w * 0.5, -h * 0.4); c.lineTo(-w * 0.3, -h * 0.78); c.lineTo(-w * 0.13, -h * 0.5); c.lineTo(w * 0.13, -h * 0.5); c.lineTo(w * 0.3, -h * 0.78); c.lineTo(w * 0.5, -h * 0.4); c.closePath();
    c.lineWidth = w * 0.09; c.strokeStyle = '#2b1210'; c.stroke(); c.fillStyle = '#9c5a1c'; c.fill();
    body(); c.lineWidth = w * 0.115; c.strokeStyle = '#2b1210'; c.stroke();
    let g = c.createLinearGradient(0, -h, 0, h * 0.1); g.addColorStop(0, '#ffe07a'); g.addColorStop(0.5, '#f2ad34'); g.addColorStop(1, '#b8641a'); c.fillStyle = g; c.fill();
    c.save(); body(); c.clip();
    g = c.createLinearGradient(-w * 0.5, 0, w * 0.55, 0); g.addColorStop(0, 'rgba(255,246,196,0.55)'); g.addColorStop(0.35, 'rgba(255,246,196,0)'); g.addColorStop(0.6, 'rgba(110,40,20,0)'); g.addColorStop(1, 'rgba(110,40,20,0.55)'); c.fillStyle = g; c.fillRect(-w, -h, w * 2, h * 1.3);
    for (const [dy, col, lw] of [[-0.36, 'rgba(110,48,16,0.75)', 0.035], [-0.33, 'rgba(255,240,170,0.8)', 0.025]]) { c.beginPath(); c.moveTo(-w * 0.6, h * dy); c.quadraticCurveTo(0, h * (dy + 0.24), w * 0.6, h * dy); c.lineWidth = w * lw; c.strokeStyle = col; c.stroke(); }
    c.restore();
    for (const [x, y, r, col] of [[0, -0.1, 0.085, '#e8374f'], [-0.3, -0.13, 0.055, '#36c2b0'], [0.3, -0.13, 0.055, '#36c2b0']]) {
      c.beginPath(); c.ellipse(x * w, y * h, r * w, r * w * 1.1, 0, 0, TAU); c.fillStyle = col; c.fill(); c.lineWidth = w * 0.03; c.strokeStyle = '#6e2c14'; c.stroke();
      c.beginPath(); c.arc((x - r * 0.3) * w, y * h - r * w * 0.35, r * w * 0.32, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
    }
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
    if (f === 'dazed') for (const [u, v0, rx, ry, a] of [[0.745, 0.707, 0.056, 0.064, 0.12], [0.973, 0.65, 0.021, 0.042, 0.1]]) { // eyes shut
      const x = (u - 0.5) * v.bw, y = (v0 - 1) * v.bh, X = rx * v.bw, Y = ry * v.bh, q = c.createLinearGradient(0, y - Y, 0, y + Y);
      q.addColorStop(0, '#5b5a34'); q.addColorStop(1, '#77754a'); c.beginPath(); c.ellipse(x, y, X, Y, a, 0, TAU); c.fillStyle = q; c.fill();
      c.beginPath(); c.ellipse(x, y - Y * 0.1, X * 0.92, Y * 0.5, a, Math.PI * 1.04, Math.PI * 1.96); c.lineCap = 'round'; c.lineWidth = Math.max(1, v.bh * 0.016); c.strokeStyle = '#241424'; c.stroke();
    }
    const cr = CROWN[f];
    if (cr) { c.save(); c.translate((cr[0] - 0.5) * v.bw, (cr[1] - 1) * v.bh); c.rotate(cr[2]); crown(c, k.h * 0.25); c.restore(); }
    c.restore();
  };

  // The tongue: rooted deep in his throat, thick at the root, thin at full stretch, with a fat wet tip.
  A.tongue = function (c, k) {
    const T = k.tongue; if (!T) return;
    const m = k.mouth, w = 4.4 + k.level * 0.24, root = { x: m.x - k.dir * k.h * 0.13, y: m.y + k.h * 0.045 };
    const pts = [root, ...T.path, T], P = [];
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d / 3)), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2 + d * 0.07; // a little slack
      for (let j = i === 1 ? 0 : 1; j <= n; j++) { const u = j / n, v = 1 - u; P.push({ x: v * v * a.x + 2 * v * u * cx + u * u * b.x, y: v * v * a.y + 2 * v * u * cy + u * u * b.y, l: len + d * u }); }
      len += d;
    }
    const thin = Math.max(0.62, 1 - len / 520), wid = (l) => w * (thin + 0.75 * Math.exp(-l / 11) + 0.42 * Math.exp(-(len - l) / 6));
    const pass = (extra, col, dx, dy, from = 0) => { c.lineCap = 'round'; c.strokeStyle = col; for (let i = 1; i < P.length; i++) { const p = P[i - 1], q = P[i]; if (p.l < from) continue; c.lineWidth = Math.max(0.4, typeof extra === 'number' ? wid(q.l) + extra : extra(q.l)); c.beginPath(); c.moveTo(p.x + dx, p.y + dy); c.lineTo(q.x + dx, q.y + dy); c.stroke(); } };
    const tipR = w * 0.86;
    pass(2.4, '#2a0818', 0, 0); c.fillStyle = '#2a0818'; c.beginPath(); c.arc(T.x, T.y, tipR + 1.2, 0, TAU); c.fill();
    pass(0, '#b83a58', 0, 0); c.fillStyle = '#b83a58'; c.beginPath(); c.arc(T.x, T.y, tipR, 0, TAU); c.fill();
    pass((l) => wid(l) * 0.72, '#e4607c', 0, -w * 0.1); c.fillStyle = '#ee718b'; c.beginPath(); c.arc(T.x - 0.3, T.y - tipR * 0.16, tipR * 0.78, 0, TAU); c.fill();
    pass((l) => wid(l) * 0.17, 'rgba(255,214,218,0.75)', 0, -w * 0.27, 9); c.fillStyle = 'rgba(255,228,230,0.9)'; c.beginPath(); c.ellipse(T.x - tipR * 0.3, T.y - tipR * 0.45, tipR * 0.3, tipR * 0.18, -0.5, 0, TAU); c.fill();
    // it comes out of the dark
    const g = c.createRadialGradient(root.x, root.y, 0, root.x, root.y, w * 2.1); g.addColorStop(0, 'rgba(60,14,34,0.95)'); g.addColorStop(0.5, 'rgba(60,14,34,0.6)'); g.addColorStop(1, 'rgba(60,14,34,0)');
    c.fillStyle = g; c.beginPath(); c.arc(root.x, root.y, w * 2.1, 0, TAU); c.fill();
  };
  // a sticky loop around whatever it caught last
  A.wrap = function (c, k) {
    if (!k.tongue) return;
    const last = k.tongue.caught[k.tongue.caught.length - 1];
    for (const e of last ? [last] : []) {
      const h = e.isPlayer ? 22 : e.h, r = (e.isPlayer ? 17 : e.w) * 0.56, y = e.y - h * 0.5;
      c.lineCap = 'round';
      for (const [w, col, dy] of [[5.4, '#2a0818', 0], [3.4, '#c8435f', 0], [2, '#ee718b', -0.5]]) { c.beginPath(); c.ellipse(e.x, y - 1.4, r, h * 0.2, 0.18, Math.PI * 0.08, Math.PI * 0.92); c.lineWidth = w; c.strokeStyle = col; c.save(); c.translate(0, dy); c.stroke(); c.restore(); }
    }
  };

  // ------------------------------------------------------------------ falling rock
  const rocks = {};
  A.rock = function (c, r, t) {
    const id = r.seed % 3, key = id + '|' + sc();
    if (!rocks[key]) {
      const s = sc(), cv = mk(30 * s, 62 * s), g = cv.getContext('2d'), R = G.rng(id * 91 + 7); g.scale(s, s); g.translate(15, 1);
      // a dripstone: lumpy sides, a few long flutes, light from the left
      const n = 9, L = [], Q = [], bulge = (u) => 11.5 * Math.pow(1 - u, 0.72) * (1 + 0.09 * Math.sin(u * 17 + id * 2)) + 1.1;
      for (let i = 0; i <= n; i++) { const u = i / n; L.push([-bulge(u) + (R() - 0.5) * 1.6 * (1 - u), u * 57]); Q.push([bulge(u) + (R() - 0.5) * 1.6 * (1 - u), u * 57]); }
      const side = (A) => { for (let i = 1; i < A.length; i++) { const p = A[i - 1], v = A[i]; g.quadraticCurveTo(p[0], p[1], (p[0] + v[0]) / 2, (p[1] + v[1]) / 2); } };
      const body = () => { g.beginPath(); g.moveTo(L[0][0], L[0][1]); side(L); g.quadraticCurveTo(-0.6, 58.6, 0.6, 58.6); side(Q.slice().reverse()); g.lineTo(Q[0][0], 0); g.closePath(); };
      g.lineJoin = g.lineCap = 'round'; body(); g.lineWidth = 2.2; g.strokeStyle = '#150a1e'; g.stroke();
      const q = g.createLinearGradient(0, 0, 0, 58); q.addColorStop(0, '#2f2749'); q.addColorStop(0.5, '#5d5280'); q.addColorStop(1, '#968ab6'); g.fillStyle = q; g.fill();
      g.save(); body(); g.clip();
      const h = g.createLinearGradient(-11, 0, 11, 0); h.addColorStop(0, 'rgba(214,204,244,0.34)'); h.addColorStop(0.35, 'rgba(214,204,244,0.06)'); h.addColorStop(0.55, 'rgba(18,8,34,0.1)'); h.addColorStop(1, 'rgba(18,8,34,0.6)'); g.fillStyle = h; g.fillRect(-15, 0, 30, 60);
      for (let i = 0; i < 4; i++) { const x = -6 + i * 4 + (R() - 0.5) * 2, y0 = R() * 10, y1 = 24 + R() * 22; for (const [dx, col, w] of [[0, 'rgba(18,8,34,0.42)', 1.2], [-0.9, 'rgba(214,204,244,0.26)', 0.7]]) { g.beginPath(); g.moveTo(x + dx, y0); g.quadraticCurveTo(x * 0.9 + dx + 1, (y0 + y1) / 2, x * 0.42 + dx, y1); g.lineWidth = w; g.strokeStyle = col; g.stroke(); } }
      g.restore();
      rocks[key] = cv;
    }
    const j = r.state === 'warn' ? Math.sin(t * 60) * 1.2 * (r.t / r.warn) : 0;
    c.drawImage(rocks[key], r.x - 15 + j, r.y - 44, 30, 62);
  };

  // bake the common frames once so the first bite never hitches
  let warmed = 0;
  A.warm = function () {
    if (warmed === sc() || !A.ready()) return;
    warmed = sc();
    for (const pre of ['p1', 'p2']) for (const f of [...HERO, 'dead']) baked(`${pre}_${f}`, heroH(pre, f));
    for (const type of Object.keys(SIZE)) { const key = type === 'mini' ? 'blob' : type; for (const f of ANIM[key]) baked(`${key}_${f}`, SIZE[type] * (IMG[`${key}_${f}`].height / IMG[`${key}_${REF[key] || 'walk1'}`].height), COAT[type]); }
  };
})();
