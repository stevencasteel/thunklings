// HUD, banners, floating words, title and end screens. Drawn after the world without shake.
// House style: big outlined Lilita One straight on the scene, Nunito for small print, no panels.
// Labels are rendered once at display scale and cached.
(function () {
  const G = window.G;
  const W = G.W, H = G.H, TAU = Math.PI * 2;
  const clamp = G.clamp;
  const scl = () => (G.Main && G.Main.scale) || 1;
  const mk = (w, h) => { const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.ceil(w)); cv.height = Math.max(1, Math.ceil(h)); return cv; };
  const outBack = (k, o = 1.70158) => { k = clamp(k, 0, 1) - 1; return 1 + (o + 1) * k * k * k + o * k * k; };
  const ease = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);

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
    tcache.clear();
    for (const k in capK) delete capK[k];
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

  const INK = '#1c0b26';
  const ST = {
    big: { f: 'h', fill: ['#fff3bd', '#ffc64a', '#f28522'], ol: INK, shine: true },
    white: { f: 'h', fill: ['#ffffff', '#efe6ff'], ol: INK },
    dim: { f: 'h', fill: '#a493c4', ol: INK },
    teal: { f: 'h', fill: ['#e6fffa', '#6eeadb', '#25b3a6'], ol: INK, shine: true },
    red: { f: 'h', fill: ['#ffe3c4', '#ff7a4c', '#dc2f3c'], ol: '#2b0814', shine: true },
    ice: { f: 'h', fill: ['#ffffff', '#a9ecff'], ol: '#0c2338' },
    green: { f: 'h', fill: ['#f6ffd4', '#b9e86a', '#6fae32'], ol: '#17240c' },
    body: { f: 'b', w: 800, fill: '#f4ecff', ol: INK },
    soft: { f: 'b', w: 800, fill: '#c4b4e0', ol: INK },
    gold: { f: 'b', w: 900, fill: '#ffd98a', ol: INK },
  };

  // ------------------------------------------------------------------ icons
  const PLUM = '#1c0b26';
  function heart(c, x, y, s, on) {
    c.save(); c.translate(x, y); c.scale(s / 10, s / 10);
    const path = () => { c.beginPath(); c.moveTo(0, 4.6); c.bezierCurveTo(-6.2, 0.8, -5.8, -4.8, -2.8, -4.4); c.bezierCurveTo(-1.2, -4.2, -0.4, -3, 0, -2.1); c.bezierCurveTo(0.4, -3, 1.2, -4.2, 2.8, -4.4); c.bezierCurveTo(5.8, -4.8, 6.2, 0.8, 0, 4.6); c.closePath(); };
    path(); c.lineJoin = 'round'; c.lineWidth = 2.6; c.strokeStyle = PLUM; c.stroke(); c.fillStyle = on ? '#ff5476' : '#43325a'; c.fill();
    if (on) { c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); c.ellipse(-2.5, -2.4, 1.3, 0.8, -0.6, 0, TAU); c.fill(); }
    c.restore();
  }
  function spring(c, x, y, s) {
    c.save(); c.translate(x, y); c.scale(s / 20, s / 20); c.lineCap = 'round'; c.lineJoin = 'round';
    for (const [w, col] of [[5, PLUM], [2.4, '#ffc24a']]) { c.beginPath(); c.moveTo(-7, 9); for (let i = 0; i < 4; i++) { c.lineTo(7, 6.4 - i * 3.6); c.lineTo(-7, 4.4 - i * 3.6); } c.lineWidth = w; c.strokeStyle = col; c.stroke(); }
    c.beginPath(); c.ellipse(0, -9, 9, 3.4, 0, 0, TAU); c.lineWidth = 2; c.strokeStyle = PLUM; c.fillStyle = '#9b94ac'; c.fill(); c.stroke(); c.restore();
  }
  function balloon(c, x, y, s) { // a grub on a balloon
    G.Art.icon(c, 'grub', x, y + s * 0.5, s * 0.42);
    c.save(); c.translate(x, y - s * 0.2); c.lineCap = 'round'; c.beginPath(); c.moveTo(0, s * 0.18); c.quadraticCurveTo(s * 0.06, s * 0.28, 0, s * 0.36); c.lineWidth = s * 0.05; c.strokeStyle = '#fff1d8'; c.stroke();
    c.beginPath(); c.ellipse(0, -s * 0.06, s * 0.24, s * 0.28, 0, 0, TAU); c.lineWidth = s * 0.1; c.strokeStyle = PLUM; c.stroke(); c.fillStyle = '#ff5476'; c.fill();
    c.beginPath(); c.ellipse(-s * 0.08, -s * 0.16, s * 0.05, s * 0.08, 0.5, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill(); c.restore();
  }
  function waves(c, x, y, s) { // one wave after another
    c.save(); c.translate(x, y + s * 0.2); c.lineCap = 'round'; c.lineJoin = 'round';
    for (const [k, col] of [[1, '#54f0e0'], [0.56, '#ffbe54']]) for (const [w, q] of [[s * 0.22, PLUM], [s * 0.12, col]]) { c.beginPath(); c.moveTo(-s * 0.5, 0); c.quadraticCurveTo(-s * 0.26 * k, 0, -s * 0.15 * k, -s * 0.3 * k); c.quadraticCurveTo(0, -s * 0.72 * k, s * 0.15 * k, -s * 0.3 * k); c.quadraticCurveTo(s * 0.26 * k, 0, s * 0.5, 0); c.lineWidth = w; c.strokeStyle = q; c.stroke(); }
    c.restore();
  }
  function giftIcon(c, id, x, y, s) {
    const k = G.GIFTS[id].icon;
    if (k === 'balloon') return balloon(c, x, y, s);
    if (k === 'waves') return waves(c, x, y, s);
    if (k === 'heart') return heart(c, x, y, s, true);
    if (k === 'spring') return spring(c, x, y, s);
    const im = G.IMG[k]; if (!im) return;
    const f = Math.min((s * 1.15) / im.width, s / im.height), w = im.width * f, h = im.height * f;
    c.drawImage(im, x - w / 2, y - h / 2, w, h);
  }
  // the king's face, cropped from his sprite, as the belly meter's portrait
  function face(c, x, y, r, mood) {
    const im = G.IMG[mood === 'open' ? 'boss_spit' : mood === 'full' ? 'boss_leap' : 'boss_walk1'];
    if (!im) return;
    const B = mood === 'open' ? [0.5, 0.01, 0.5] : mood === 'full' ? [0.44, 0.06, 0.52] : [0.52, 0.13, 0.46];
    c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = mood === 'open' ? '#5a1626' : '#38284e'; c.fill(); c.clip();
    const s = im.width * B[2]; c.drawImage(im, im.width * B[0], im.height * B[1], s, s, x - r * 1.05, y - r * 1.05, r * 2.1, r * 2.1); c.restore();
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.lineWidth = 1.7; c.strokeStyle = PLUM; c.stroke();
    c.beginPath(); c.arc(x, y, r - 0.9, 0, TAU); c.lineWidth = 0.8; c.strokeStyle = mood === 'open' ? '#ff7a5a' : '#ffd36a'; c.stroke();
  }

  // ------------------------------------------------------------------ floating words
  const UI = (G.UI = { words: [], banner: null, toast: null, shownBelly: 0.4, scoreK: 0, shown: 0, text: T, ST });
  const say = (x, y, str, size, st, o = {}) => { UI.words.push(Object.assign({ x, y, str, size, st, t: 0, life: 0.95, rise: 20, tilt: 0 }, o)); if (UI.words.length > 14) UI.words.shift(); };
  G.on('reset', () => { UI.words = []; UI.banner = null; UI.toast = null; UI.shown = 0; UI.shownBelly = 0.45; });
  G.on('course', (d) => { UI.banner = { t: 0, life: 3.4, i: d.i, def: d.def }; });
  G.on('gulp', (d) => {
    if (G.Game.state === 'title') return;
    const k = d.king, x = clamp(k.x, 60, W - 60), y = k.y - k.h * 1.2 - 12;
    UI.words = UI.words.filter((w) => !w.bite); // one mouthful at a time
    if (d.pts > 0) say(x, y, `+${d.pts.toLocaleString('en-US')}`, 8 + Math.min(8, d.n * 1.4), d.n >= 3 ? ST.big : ST.white, { life: 1.1, bite: true });
    if (d.n >= 2) say(x + 6, y - 14 - d.n, d.n >= 7 ? `x${d.n} BANQUET!` : d.n >= 5 ? `x${d.n} FEAST!` : `x${d.n}`, 12 + Math.min(12, d.n * 1.8), d.n >= 5 ? ST.red : ST.big, { life: 1.25, tilt: -0.06, pop: true, bite: true });
    if (d.craved) say(x - 34, y - 2, 'YUM!', 11, ST.green, { tilt: 0.1, pop: true, bite: true });
    if (d.calmed) UI.toast = { str: 'Phew. He\u2019s calm. For now.', t: 0, life: 2.2, st: ST.green };
  });
  G.on('thunk', (d) => { if (G.Game.state === 'play' && d.kind === 'thunk' && !d.aftershock && d.a > 16.5) say(d.x, G.SKIN.y - 40, 'THUNK!', 15, ST.big, { life: 0.6, rise: 8, pop: true, tilt: (d.x % 2 ? 1 : -1) * 0.08 }); });
  G.on('clap', (d) => say(d.x, G.SKIN.y - 48, 'CLAP!', 14, ST.teal, { life: 0.75, pop: true }));
  G.on('tooHeavy', (d) => { if (!UI.words.some((w) => w.str === 'too heavy!')) say(d.critter.x, d.critter.y - 24, 'too heavy!', 7.5, ST.body, { life: 0.8, rise: 8 }); });
  let farT = -9;
  G.on('toss', (d) => { d.critter.seen = false; });
  G.on('plop', (d) => { const g = G.Game, e = d.critter, k = g.king; if (g.state !== 'play' || g.phase !== 'eat' || e.seen || !e.by || !e.soft || e.type === 'wisp' || k.asleep || g.t - farT < 2.5) return; farT = g.t; say(e.x, e.y - 20, 'out of reach!', 7.5, ST.body, { life: 0.9, rise: 8 }); });
  G.on('spat', (d) => say(d.king.mouth.x + d.king.dir * 22, d.king.mouth.y - 14, d.last ? 'PTOO!' : 'BLEH!', 15, ST.green, { pop: true, tilt: -0.1 }));
  G.on('whiff', (d) => say(d.player.x, d.player.y - 34, 'phew!', 7.5, ST.body, { life: 0.7, rise: 8 }));
  G.on('spicy', (d) => say(d.king.x, Math.max(46, d.king.y - d.king.h * 1.2 - 34), 'HOT! HOT! HOT!', 13, ST.red, { pop: true }));
  G.on('brainfreeze', (d) => say(d.king.x, Math.max(46, d.king.y - d.king.h * 1.2 - 44), 'BRAIN FREEZE', 13, ST.ice, { pop: true, life: 1.6, rise: 8 }));
  G.on('hangry', () => { UI.banner = null; UI.toast = { str: 'HANGRY!', t: 0, life: 1.7, st: ST.red, size: 26, sub: 'Feed him before he feeds himself', y: 50 }; });
  G.on('burp', (d) => say(clamp(d.king.mouth.x + d.king.dir * 40, 90, W - 90), d.king.mouth.y - 26, 'BUUURP!', 26, ST.green, { pop: true, life: 1.4, rise: 12, tilt: -0.05 }));
  G.on('gifts', () => { UI.toast = { str: 'A present! Jump into one to keep it', t: 0, life: 99, st: ST.white, size: 13, gift: true }; });
  G.on('gift', (d) => { UI.toast = { str: d.gift.name + '!', t: 0, life: 1.1, st: ST.teal, size: 17 }; });
  G.on('snuff', (d) => { if (d.by && d.by.isPlayer) say(d.critter.x, d.critter.y - 18, '+150', 8, ST.white); });
  G.on('mute', (d) => { UI.toast = { str: d.muted ? 'Sound off' : 'Sound on', t: 0, life: 1, st: ST.white, size: 11 }; });

  UI.update = function (dt) {
    for (const w of UI.words) w.t += dt;
    UI.words = UI.words.filter((w) => w.t < w.life);
    for (const k of ['banner', 'toast']) if (UI[k] && (UI[k].t += dt) > UI[k].life) UI[k] = null;
    if (UI.toast && UI.toast.gift && G.Game.phase !== 'gift') UI.toast = null;
    const g = G.Game;
    UI.shownBelly += (g.belly - UI.shownBelly) * Math.min(1, dt * 7);
    const d = g.score - UI.shown; UI.shown = Math.abs(d) < 6 ? g.score : UI.shown + d * Math.min(1, dt * 9);
    UI.scoreK = Math.max(0, UI.scoreK - dt * 4); if (d > 30) UI.scoreK = Math.min(1, UI.scoreK + dt * 9);
  };

  // ------------------------------------------------------------------ in-game HUD
  function belly(c, g, t) {
    const k = g.king, x = W / 2 - 74, y = 15, w = 158, h = 10, v = clamp(UI.shownBelly, 0, 1), low = v < G.KING.hungry, hot = k.hangry;
    const jx = hot ? Math.sin(t * 40) * 0.8 : 0;
    c.save(); c.translate(jx, 0);
    const rr = (a, b, q, r, z) => { c.beginPath(); c.roundRect ? c.roundRect(a, b, q, r, z) : c.rect(a, b, q, r); };
    rr(x - 1.6, y - h / 2 - 1.6, w + 3.2, h + 3.2, 7); c.fillStyle = PLUM; c.fill();
    rr(x, y - h / 2, w, h, 5); c.fillStyle = hot ? '#4b1420' : '#33244a'; c.fill();
    c.save(); rr(x, y - h / 2, w, h, 5); c.clip();
    const q = c.createLinearGradient(0, y - h / 2, 0, y + h / 2), P = low ? ['#ffb09a', '#f2553e', '#b72a2e'] : ['#fff0a8', '#ffbe3c', '#ee8420'];
    P.forEach((col, i) => q.addColorStop(i / 2, col)); c.fillStyle = q;
    const fw = w * v, wob = Math.sin(t * 5) * 0.8; c.beginPath(); c.moveTo(x, y - h); c.lineTo(x + fw + wob, y - h / 2); c.quadraticCurveTo(x + fw - wob * 2.4, y, x + fw + wob, y + h / 2); c.lineTo(x, y + h); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.32)'; c.fillRect(x, y - h / 2 + 1.2, fw, 1.7);
    if (hot) { c.fillStyle = 'rgba(255,214,140,0.9)'; c.fillRect(x + w * G.KING.hungry - 0.6, y - h / 2, 1.2, h); } // feed him to here to calm him
    c.restore();
    // what a full belly is for
    const near = !hot && v > 0.72 && g.phase === 'eat', gx = x + w + 1, gr = 9 + (near ? Math.abs(Math.sin(t * 6)) * 1.6 : 0);
    if (near) G.Art.glow(c, gx, y, 20, '150,240,255', 0.6);
    c.beginPath(); c.arc(gx, y, gr * 0.86, 0, TAU); c.fillStyle = '#1b4a5a'; c.fill(); c.drawImage(G.IMG.bubble, gx - gr, y - gr, gr * 2, gr * 2);
    G.Art.starPath(c, gx, y + 0.4, 4.6, 5, 0.48); c.lineJoin = 'round'; c.lineWidth = 1.6; c.strokeStyle = PLUM; c.stroke(); c.fillStyle = '#ffd35a'; c.fill();
    face(c, x - 5, y, 11 + (low ? Math.abs(Math.sin(t * 7)) * 0.9 : 0), hot || low ? 'open' : v > 0.8 ? 'full' : 'calm');
    if (hot) T(c, 'HANGRY!', x + w / 2 + 4, y, 8.5, ST.red, 'center');
    else if (low && g.phase === 'eat') T(c, 'HUNGRY\u2026', x + w * 0.62, y, 7.5, ST.red, 'center', 0.6 + 0.4 * Math.sin(t * 8));
    else if (near) T(c, 'ALMOST FULL!', x + w * 0.44, y, 7.5, ST.white, 'center', 0.9 + 0.1 * Math.sin(t * 8));
    const n = G.COURSES.length; // courses served
    if (!g.endless) for (let i = 0; i < n; i++) { c.beginPath(); c.arc(W / 2 + (i - (n - 1) / 2) * 7, y + 12, i === g.course ? 2 : 1.4, 0, TAU); c.fillStyle = i < g.course ? '#ffc64a' : i === g.course ? '#fff6dc' : 'rgba(164,147,196,0.45)'; c.fill(); }
    c.restore();
  }
  function hud(c, g, t) {
    belly(c, g, t);
    const max = Math.max(g.nPlayers === 1 ? G.HEARTS.solo : G.HEARTS.duo, g.hearts);
    for (let i = 0; i < max; i++) { const last = g.hearts === 1 && i === 0; heart(c, 15 + i * 13, 15, 11 + (last ? Math.sin(t * 9) : 0), i < g.hearts); }
    T(c, Math.round(UI.shown).toLocaleString('en-US'), W - 10, 15, 13 + UI.scoreK * 2, ST.white, 'right');
    let x = W - 13; // what the king has burped up so far
    for (const id of Object.keys(g.gifts)) for (let n = 0; n < g.gifts[id]; n++) { c.globalAlpha = 0.9; giftIcon(c, id, x, 31, 9); c.globalAlpha = 1; x -= 12; }
  }
  function words(c) {
    for (const w of UI.words) {
      const k = w.t / w.life, a = Math.min(1, (1 - k) * 3.2), s = w.pop ? 0.5 + 0.5 * outBack(w.t / 0.16, 3) : 1;
      c.save(); c.translate(w.x, w.y - w.rise * ease(k)); if (w.tilt) c.rotate(w.tilt); T(c, w.str, 0, 0, w.size, w.st, 'center', a, s); c.restore();
    }
  }
  function banner(c, b, t) {
    const a = Math.min(1, b.t * 4, (b.life - b.t) * 3), y = 58, s = 0.7 + 0.3 * outBack(b.t / 0.28, 2), d = b.def;
    const top = b.i >= G.COURSES.length ? 'ENDLESS' : d.finale ? 'FINAL COURSE' : `COURSE ${b.i + 1}`;
    T(c, top, W / 2, y - 18, 8.5, ST.teal, 'center', a);
    const size = d.name.length > 18 ? 20 : 24, wd = T(c, d.name, W / 2, y, size, d.finale ? ST.red : ST.big, 'center', a, s);
    if (d.add) { c.globalAlpha = a; for (const m of [-1, 1]) { c.save(); c.translate(W / 2 + m * (wd / 2 + 20), y + 9 - Math.abs(Math.sin(t * 6)) * 5); c.scale(-m, 1); G.Art.icon(c, d.add, 0, 0, 20); c.restore(); } c.globalAlpha = 1; }
    if (b.i > 0) T(c, d.sub, W / 2, y + 19, 8.5, ST.body, 'center', a);
  }
  function toast(c, q, y) {
    const a = Math.min(1, q.t * 5, (q.life - q.t) * 4), s = 0.75 + 0.25 * outBack(q.t / 0.25, 2.4);
    T(c, q.str, W / 2, y, q.size || 11, q.st, 'center', a, s);
    if (q.sub) T(c, q.sub, W / 2, y + (q.size || 11) * 0.5 + 9, 8, ST.body, 'center', a);
  }
  const touch = () => G.Input.touch && G.Input.touch.used;
  function coach(c, g) { // the whole tutorial: three lines, each gone once you have done it
    const h = g.hint; if (!h || g.course > 0 || g.phase !== 'eat' || g.king.hangry) return;
    const lines = [
      [touch() ? 'Tap to jump. Tap again in the air to dive.' : 'JUMP, then press it again in the air to DIVE', 'The ground is a drum. Thunk it with your head.'],
      ['Get a grub between you and the king', 'then thunk it into the air'],
      ['He loved it. Fill his belly', 'and he\u2019ll burp you up a present'],
      ['Anything in the air is dinner.', 'Even you.'],
    ][h.step];
    if (!lines || (h.step === 3 && h.t > 4.2)) return;
    const a = Math.min(1, (h.t - (h.step === 0 ? 3.2 : 0.3)) * 3) * (h.step === 3 ? Math.min(1, (4.2 - h.t) * 2) : 1); if (a <= 0) return;
    T(c, lines[0], W / 2, 52, 13, ST.white, 'center', a); T(c, lines[1], W / 2, 68, h.step === 3 ? 15 : 9, h.step === 3 ? ST.red : ST.gold, 'center', a);
  }
  function gifts(c, g, t) {
    if (g.phase !== 'gift' && g.phase !== 'next') { gifts.a = 0; return; }
    gifts.a = (gifts.a || 0) + ((g.phase === 'gift' ? 0.42 : 0) - (gifts.a || 0)) * 0.08; dim(c, gifts.a);
    for (const o of g.offers) {
      if (o.px === undefined || o.popped) continue;
      const gi = G.GIFTS[o.id], s = ease(o.t / 0.7), r = 21 * s * (1 + Math.sin(t * 3 + o.tx) * 0.02), a = clamp((o.t - 0.55) * 4, 0, 1);
      G.Art.glow(c, o.px, o.py, r * 1.7, '150,240,255', 0.3);
      c.globalAlpha = 0.8; c.drawImage(G.IMG.bubble, o.px - r, o.py - r, r * 2, r * 2); c.globalAlpha = 1; giftIcon(c, o.id, o.px, o.py, 22 * s);
      T(c, gi.name, o.px, o.py - 38, 10.5, ST.big, 'center', a); T(c, gi.desc, o.px, o.py - 27.5, 6.6, ST.body, 'center', a);
    }
  }

  // ------------------------------------------------------------------ screens
  const dim = (c, a, y0 = 0) => { c.fillStyle = `rgba(14,5,26,${a})`; c.fillRect(0, y0, W, H - y0); };
  const blink = (t) => 0.55 + 0.45 * Math.sin(t * 5);
  function keys(c, y) {
    if (touch()) { T(c, 'Drag left side to run   \u00b7   Tap right side to jump, tap again to dive', W / 2, y, 8, ST.soft, 'center'); return; }
    T(c, 'Move  A D  or  \u2190 \u2192      Jump / dive  W  or  SPACE  or  \u2191      Mute  M', W / 2, y, 7.6, ST.soft, 'center');
  }
  function title(c, g, t) {
    const im = G.IMG.logo;
    if (im) { const w = 222, h = (w * im.height) / im.width; c.drawImage(im, W / 2 - w / 2, 6 + Math.sin(t * 1.7) * 1.6, w, h); }
    T(c, 'Drum the ground.  Feed the king.  Stay off the menu.', W / 2, 82, 9.2, ST.body, 'center');
    if (touch()) T(c, 'TAP TO PLAY', W / 2, 103, 15, ST.big, 'center', 1, 1 + Math.sin(t * 6) * 0.025); // one screen, one pair of thumbs
    else ['1 PLAYER', '2 PLAYERS'].forEach((s, i) => {
      const on = g.menu === i, x = W / 2 + (i ? 58 : -58);
      T(c, s, x, 103, on ? 15 : 12.5, on ? ST.big : ST.dim, 'center', 1, on ? 1 + Math.sin(t * 6) * 0.025 : 1);
      if (on) { c.fillStyle = '#ffc64a'; c.strokeStyle = PLUM; c.lineWidth = 1.4; const ax = x - 47 + Math.sin(t * 6) * 1.5; c.beginPath(); c.moveTo(ax - 4, 98.5); c.lineTo(ax + 4, 103); c.lineTo(ax - 4, 107.5); c.closePath(); c.stroke(); c.fill(); }
    });
    if (g.hi) T(c, `BEST  ${g.hi.toLocaleString('en-US')}`, W / 2, 119, 8, ST.gold, 'center');
    keys(c, H - 9);
  }
  function stats(c, g, y, a) {
    const s = g.stats, m = Math.floor(s.time / 60), sec = String(Math.floor(s.time % 60)).padStart(2, '0');
    const it = [['EATEN', s.eaten], ['BEST MOUTHFUL', 'x' + s.chain], ['THUNKS', s.thunks], ['TIMES SWALLOWED', s.swallowed], ['TIME', `${m}:${sec}`]];
    it.forEach(([l, v], i) => { const x = W / 2 + (i - 2) * 76, k = a * clamp((g.phaseT - 0.5 - i * 0.12) * 4, 0, 1); T(c, String(v), x, y, 14, ST.white, 'center', k); T(c, l, x, y + 13, 6.6, ST.soft, 'center', k); });
  }
  // both endings: the words up top, the punchline on the drum below
  const curtain = (c, k, a) => { const q = c.createLinearGradient(0, 0, 0, 170); q.addColorStop(0, `rgba(14,5,26,${a * k})`); q.addColorStop(0.62, `rgba(14,5,26,${a * 0.8 * k})`); q.addColorStop(1, 'rgba(14,5,26,0)'); c.fillStyle = q; c.fillRect(0, 0, W, 170); };
  function tally(c, g, k, line, st) {
    T(c, g.score.toLocaleString('en-US'), W / 2, 53, 21, ST.white, 'center', k);
    T(c, line, W / 2, 70, 9.5, st, 'center', k);
    stats(c, g, 89, 1);
  }
  const again = (c, g, t, a, b) => { if (g.phaseT > 0.7) T(c, touch() ? a : b, W / 2, H - 9, 10, ST.gold, 'center', blink(t) * Math.min(1, (g.phaseT - 0.7) * 3)); };
  function over(c, g, t) {
    const k = ease(g.phaseT / 0.5); curtain(c, k, 0.86);
    T(c, 'STILL HUNGRY', W / 2, 26, 28, ST.red, 'center', k, 0.8 + 0.2 * outBack(g.phaseT / 0.4));
    tally(c, g, k, g.newBest ? 'NEW BEST!' : g.endless ? `Endless: ${g.def.name.toLowerCase()}` : `Course ${g.course + 1} of ${G.COURSES.length}: ${g.def.name.toLowerCase()}`, g.newBest ? ST.teal : ST.body);
    again(c, g, t, 'Tap to serve him again', 'JUMP to serve him again     ESC for title');
  }
  function won(c, g, t) {
    const k = ease(g.phaseT / 0.7); curtain(c, k, 0.78);
    T(c, 'THE KING SLEEPS', W / 2, 26, 28, ST.big, 'center', k, 0.8 + 0.2 * outBack(g.phaseT / 0.5));
    tally(c, g, k, `Rank: ${g.rank()}`, ST.gold);
    if (g.newBest) { c.save(); c.translate(W / 2 + 92, 50); c.rotate(-0.12); T(c, 'NEW BEST!', 0, 0, 10, ST.teal, 'center', k, 1 + 0.05 * Math.sin(t * 6)); c.restore(); }
    again(c, g, t, 'Tap for seconds (endless)', 'JUMP for seconds (endless)     ESC for title');
  }
  function snore(c, g, t) {
    if (g.king.state !== 'sleep') return;
    for (let i = 0; i < 3; i++) { const k = (t * 0.42 + i / 3) % 1, m = g.king; T(c, 'Z', m.x + m.dir * m.h * 0.5 + 10 + k * 26 + Math.sin(k * 7) * 4, m.y - m.h * 0.55 - k * 42, 8 + k * 9, ST.ice, 'center', Math.sin(k * Math.PI)); }
  }
  function pause(c) {
    dim(c, 0.74); T(c, 'PAUSED', W / 2, 74, 30, ST.big, 'center');
    const L = touch() ? [['Move', 'drag on the left side'], ['Jump', 'tap the right side'], ['Dive', 'tap again in the air'], ['Bounce', 'hold that tap as you land']] : [['Move', 'A D   or   \u2190 \u2192'], ['Jump', 'W, SPACE   or   \u2191'], ['Dive', 'jump again in the air, or S / \u2193'], ['Bounce', 'hold jump as you land a dive'], ['Brace', 'hold S / \u2193 on the ground']];
    L.forEach(([a, b], i) => { T(c, a, W / 2 - 14, 108 + i * 15, 10, ST.white, 'right'); T(c, b, W / 2 + 2, 108 + i * 15, 9, ST.body, 'left'); });
    T(c, touch() ? 'Tap to keep drumming' : 'ESC or click to resume     M sound     Q quit to title', W / 2, 196, 9, ST.gold, 'center');
  }
  UI.draw = function (c) {
    const g = G.Game, t = g.t;
    if (!G.Art.ready()) { const p = G.Art.progress(); c.fillStyle = '#12081f'; c.fillRect(0, 0, W, H); c.fillStyle = '#33244a'; c.fillRect(W / 2 - 60, H / 2 - 2, 120, 4); c.fillStyle = '#ffc64a'; c.fillRect(W / 2 - 60, H / 2 - 2, 120 * p, 4); return; }
    if (g.state === 'title') return title(c, g, t);
    gifts(c, g, t); if (!g.paused) words(c); snore(c, g, t);
    if (g.state === 'over') return over(c, g, t);
    if (g.state === 'won') return won(c, g, t);
    hud(c, g, t);
    if (g.paused) return pause(c);
    if (UI.banner && g.phase === 'eat') banner(c, UI.banner, t); else coach(c, g);
    if (UI.toast) toast(c, UI.toast, UI.toast.gift ? 50 : UI.toast.y || (UI.banner ? 104 : 60));
  };
})();
