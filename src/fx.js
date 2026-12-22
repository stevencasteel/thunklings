// Particles, light and camera. Everything here reacts to G.emit events; game rules never call it.
// The ground itself is the big effect, so these stay small, physical and few.
(function () {
  const G = window.G;
  const W = G.W, H = G.H, TAU = Math.PI * 2, clamp = G.clamp;
  let R = G.rng(9);
  const rnd = (a, b) => a + (b - a) * R();
  const TEAM = (p) => (p && p.isPlayer ? G.Art.TEAM_RGB[p.idx] : '196,176,255');
  const STONE = ['#8f8160', '#6f6449', '#a99a72', '#8a7c5c', '#6f6449', '#5f7f34'], SLIME = ['#b8e07a', '#8cc24e', '#dff5a8'];
  const MAX = 420;

  const FX = (G.FX = { parts: [], rings: [], lights: [], puffs: [], motes: [], trauma: 0, kick: 0, kickV: 0, zoom: 0, zx: W / 2, zy: H / 2, flash: 0, flashRGB: '255,240,214' });
  FX.reset = () => { FX.parts = []; FX.rings = []; FX.lights = []; FX.puffs = []; FX.trauma = FX.kick = FX.kickV = FX.zoom = FX.flash = 0; R = G.rng(9); if (!FX.motes.length) for (let i = 0; i < 26; i++) FX.motes.push({ x: rnd(0, W), y: rnd(10, 200), s: rnd(2, 7), p: rnd(0, 6), r: rnd(1.6, 3.6), c: i % 3 ? '94,240,212' : '240,138,216' }); };
  FX.stats = () => ({ particles: FX.parts.length, rings: FX.rings.length, lights: FX.lights.length });

  const add = (o) => { if (FX.parts.length < MAX) FX.parts.push(Object.assign({ t: 0, life: 0.6, vx: 0, vy: 0, g: 0, drag: 0, r: 0, vr: 0 }, o)); };
  const dust = (x, y, n, sp = 40, size = 4) => { for (let i = 0; i < n; i++) add({ k: 'dust', x: x + rnd(-4, 4), y: y + rnd(-2, 1), vx: rnd(-sp, sp), vy: rnd(-sp * 0.55, 0), drag: 3.6, s: rnd(size * 0.6, size * 1.3), life: rnd(0.32, 0.7) }); };
  const chips = (x, y, n, sp = 120, cols = STONE) => { for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + rnd(-1.05, 1.05), v = rnd(sp * 0.4, sp); add({ k: 'chip', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 460, s: rnd(0.8, 2.1), r: rnd(0, 6), vr: rnd(-12, 12), c: cols[(R() * cols.length) | 0], life: rnd(0.55, 1) }); } };
  const sparks = (x, y, n, sp, rgb, up = false) => { for (let i = 0; i < n; i++) { const a = up ? -Math.PI / 2 + rnd(-0.9, 0.9) : rnd(0, TAU), v = rnd(sp * 0.5, sp); add({ k: 'spark', x: x + Math.cos(a) * 8, y: y + Math.sin(a) * 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 5, c: rgb, life: rnd(0.16, 0.34) }); } };
  const stars = (x, y, n, sp, col = '#fff1b8') => { for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(sp * 0.4, sp), o = rnd(6, 13); add({ k: 'star', x: x + Math.cos(a) * o, y: y + Math.sin(a) * o, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3, s: rnd(2, 4), vr: rnd(-4, 4), c: col, life: rnd(0.35, 0.75) }); } };
  const ring = (x, y, r0, r1, rgb, life = 0.34, w = 2, flat = 1) => FX.rings.push({ x, y, r0, r1, rgb, life, w, flat, t: 0 });
  const light = (x, y, r, rgb, a = 0.7, life = 0.28) => FX.lights.push({ x, y, r, rgb, a, life, t: 0 });
  const shake = (v) => (FX.trauma = Math.min(1, Math.max(FX.trauma, v)));
  const punch = (z, x, y) => { FX.zoom = Math.max(FX.zoom, z); FX.zx = x; FX.zy = y; };
  const flash = (a, rgb = '255,240,214') => { FX.flash = Math.max(FX.flash, a); FX.flashRGB = rgb; };
  Object.assign(FX, { dust, chips, sparks, stars, ring, light });

  // ------------------------------------------------------------------ what happens when
  const on = (names, fn) => names.split(' ').forEach((n) => G.on(n, fn));
  on('reset', () => FX.reset());
  on('thunk', (d) => {
    const k = clamp(d.a / 18, 0, 1), y = G.Drum.y(d.x);
    if (d.aftershock) { dust(d.x, y, 4, 40); return; }
    dust(d.x, y, 4 + 7 * k, 46 + 50 * k, 3.4 + 2 * k); chips(d.x, y - 2, 3 + 9 * k, 100 + 110 * k);
    light(d.x, y - 2, 24 + 34 * k, d.kind === 'king' ? '255,90,60' : TEAM(d.owner), 0.5 + 0.4 * k);
    FX.kickV += 60 + 150 * k; shake(0.16 + 0.34 * k + (d.kind === 'king' ? 0.3 : 0));
  });
  on('clap', (d) => { const y = G.Drum.y(d.x); chips(d.x, y - 4, 12, 260); dust(d.x, y, 8, 40, 5); sparks(d.x, y - 6, 12, 260, '255,240,200', true); light(d.x, y - 8, 52, '255,236,190', 0.8, 0.3); shake(0.42); });
  on('toss', (d) => dust(d.critter.x, d.critter.y, 2, 26, 3));
  on('plop', (d) => dust(d.critter.x, d.critter.y, 3, 34, 3));
  on('split', (d) => { const e = d.critter; for (let i = 0; i < 9; i++) add({ k: 'drop', x: e.x, y: e.y - 8, vx: rnd(-110, 110), vy: rnd(-150, -20), g: 420, s: rnd(1.2, 2.6), c: ['#ff9ad0', '#e8609f', '#ffd4ea'][i % 3], life: rnd(0.4, 0.7) }); });
  on('snag', (d) => { sparks(d.x, d.y, 5, 150, '255,240,220'); light(d.x, d.y, 20, '255,214,190', 0.6, 0.16); });
  on('snagPlayer', (d) => { stars(d.player.x, d.player.y - 11, 6, 120); shake(0.5); punch(0.05, d.player.x, d.player.y); });
  on('gulp', (d) => {
    const m = d.king.mouth, n = d.n;
    for (let i = 0; i < 4 + n * 3; i++) add({ k: 'chip', x: m.x, y: m.y, vx: d.king.dir * rnd(10, 120), vy: rnd(-120, 10), g: 420, s: rnd(0.8, 1.9), r: rnd(0, 6), vr: rnd(-9, 9), c: ['#d8c06a', '#a7b84a', '#e8dcb0'][i % 3], life: rnd(0.4, 0.8) });
    if (n >= 3) { stars(m.x, m.y, 3 + n * 2, 150); light(m.x, m.y, 40 + n * 7, '255,214,130', 0.7, 0.4); shake(0.2 + 0.05 * n); punch(0.02 + 0.012 * Math.min(n, 7), d.king.x, d.king.y - 30); }
  });
  on('spat', (d) => { const m = d.king.mouth; for (let i = 0; i < 20; i++) add({ k: 'drop', x: m.x, y: m.y, vx: d.king.dir * rnd(40, 260), vy: rnd(-150, 30), g: 460, s: rnd(1.2, 3.2), c: SLIME[i % 3], life: rnd(0.5, 1) }); shake(0.45); });
  on('snuff', (d) => { FX.puffs.push({ x: d.critter.x, y: d.critter.y, t: 0 }); dust(d.critter.x, d.critter.y - 6, 4, 30); });
  on('spicy', (d) => { const m = d.king.mouth; for (let i = 0; i < 26; i++) add({ k: 'fire', x: m.x, y: m.y, vx: d.king.dir * rnd(40, 200), vy: rnd(-60, 20), drag: 2, s: rnd(3, 7), life: rnd(0.3, 0.7) }); light(m.x, m.y, 60, '255,130,40', 0.8, 0.5); shake(0.5); });
  on('brainfreeze', (d) => { const k = d.king; for (let i = 0; i < 14; i++) add({ k: 'star', x: k.x + rnd(-k.halfW, k.halfW), y: k.y - rnd(4, k.h), vx: rnd(-14, 14), vy: rnd(-24, 4), s: rnd(1.6, 3.4), vr: rnd(-3, 3), c: '#d8f6ff', life: rnd(0.6, 1.3) }); });
  on('thaw', (d) => chips(d.king.x, d.king.y - d.king.h * 0.5, 16, 200, ['#cdf3ff', '#8fdcf4', '#ffffff']));
  on('iceBreak', (d) => chips(d.x, G.Drum.y(d.x) - 3, Math.min(14, 4 + d.n), 170, ['#cdf3ff', '#8fdcf4', '#ffffff']));
  on('iceStop', (d) => sparks(d.x, G.Drum.y(d.x) - 3, 5, 80, '200,242,255', true));
  on('jump rebound', (d) => { const p = d.player; if (!p.perch) dust(p.x, G.Drum.y(p.x), d.boost ? 7 : 3, d.boost ? 60 : 36, 3); });
  on('land', (d) => { if (d.k > 0.35) dust(d.player.x, d.player.y, 2 + 5 * d.k, 40, 3); });
  on('bop', (d) => { stars(d.player.x, d.player.y - 6, 5, 110); shake(0.3); });
  on('kingBounce', (d) => { dust(d.player.x, d.player.y, 5, 50, 3); ring(d.player.x, d.player.y, 4, 24, '220,240,170', 0.26, 2, 0.35); });
  on('kingWindup', (d) => dust(d.king.x, d.king.y, 6, 60, 4));
  on('kingLand', (d) => { const k = d.king; dust(k.x - k.halfW * 0.8, S(k.x - k.halfW), 8, 80, 6); dust(k.x + k.halfW * 0.8, S(k.x + k.halfW), 8, 80, 6); shake(d.hot ? 0.75 : 0.4); });
  const S = (x) => G.Drum.y(clamp(x, G.SKIN.x0, G.SKIN.x1));
  on('rockHit', (d) => { chips(d.x, d.y - 4, 14, 210, ['#a99cc0', '#77698f', '#55486c']); dust(d.x, d.y, 7, 60, 5); shake(0.35); });
  on('hangry', (d) => { flash(0.35, '255,60,30'); shake(0.9); punch(0.07, d.king.x, d.king.y - 30); });
  on('full', (d) => { shake(0.3); punch(0.06, d.king.x, d.king.y - 40); });
  on('burp', (d) => {
    const m = d.king.mouth; shake(1); flash(0.16, '190,236,120');
    for (let i = 0; i < 64; i++) add({ k: 'dust', x: m.x, y: m.y, vx: d.king.dir * rnd(60, 620), vy: rnd(-250, 90) * (0.4 + R()), drag: 2.4, s: rnd(5, 15), life: rnd(0.7, 1.5), c: 'gas' });
  });
  on('grow', (d) => { stars(d.king.x, d.king.y - d.king.h * 0.6, 16, 170); light(d.king.x, d.king.y - d.king.h * 0.5, 90, '255,226,150', 0.7, 0.6); });
  on('gift', (d) => { stars(d.offer.px, d.offer.py, 14, 170, '#dffcff'); ring(d.offer.px, d.offer.py, 12, 40, '190,250,255', 0.35, 2); });
  on('sleep', (d) => { shake(0.9); dust(d.king.x, d.king.y, 18, 130, 7); FX.kickV += 220; });
  on('breakFree bubblePop', (d) => { stars(d.player.x, d.player.y - 11, 8, 140, '#dffcff'); shake(0.25); });

  // ------------------------------------------------------------------ update (presentation time)
  FX.update = function (dt) {
    for (const q of FX.parts) {
      q.t += dt; q.vy += q.g * dt; const f = Math.exp(-q.drag * dt); q.vx *= f; q.vy *= f; q.x += q.vx * dt; q.y += q.vy * dt; q.r += q.vr * dt;
      if (q.k === 'chip' && q.vy > 0) { const y = G.Drum.y(q.x); if (q.y > y && q.y < y + 8) { q.y = y; q.vy *= -0.38; q.vx *= 0.6; q.vr *= 0.5; } }
    }
    FX.parts = FX.parts.filter((q) => q.t < q.life);
    for (const l of [FX.rings, FX.lights, FX.puffs]) for (const q of l) q.t += dt;
    FX.rings = FX.rings.filter((q) => q.t < q.life); FX.lights = FX.lights.filter((q) => q.t < q.life); FX.puffs = FX.puffs.filter((q) => q.t < 0.6);
    for (const m of FX.motes) { m.y -= m.s * dt; m.x += Math.sin(G.Game.t * 0.6 + m.p) * 4 * dt; if (m.y < 6) { m.y = 200; m.x = R() * W; } }
    FX.trauma = Math.max(0, FX.trauma - dt * 1.7); FX.zoom = Math.max(0, FX.zoom - dt * (0.05 + FX.zoom * 2.2)); FX.flash = Math.max(0, FX.flash - dt * 1.4);
    FX.kickV += (-FX.kick * 420 - FX.kickV * 24) * dt; FX.kick += FX.kickV * dt;
    if (G.Scene.mood > 0.3 && R() < dt * 16) add({ k: 'ember', x: rnd(0, W), y: G.SKIN.y + 20, vx: rnd(-10, 10), vy: rnd(-70, -30), s: rnd(1.4, 3), life: rnd(1.2, 2.6) });
  };
  // { x, y: offset in logical px, z: zoom, zx, zy: zoom centre }
  FX.camera = function () {
    const t = G.Game.t * 31, a = FX.trauma * FX.trauma * 5.5;
    return { x: a * (Math.sin(t) + Math.sin(t * 1.7 + 1)) * 0.5, y: clamp(FX.kick, -4, 4) + a * (Math.sin(t * 1.3 + 2) + Math.sin(t * 2.1)) * 0.5, z: 1 + FX.zoom, zx: FX.zx, zy: FX.zy };
  };

  // ------------------------------------------------------------------ drawing
  let dustCv = null, gasCv = null;
  function soft(col) { const cv = G.Art.canvas(32, 32), g = cv.getContext('2d'), r = g.createRadialGradient(16, 16, 2, 16, 16, 16); r.addColorStop(0, `rgba(${col},0.8)`); r.addColorStop(0.6, `rgba(${col},0.4)`); r.addColorStop(1, `rgba(${col},0)`); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return cv; }
  FX.back = function (c, t) { for (const m of FX.motes) G.Art.glow(c, m.x, m.y, m.r * 1.6, m.c, 0.3 + 0.25 * Math.sin(t * 1.7 + m.p)); };
  // impact light goes behind the actors, so it silhouettes them instead of washing them out
  FX.mid = function (c) { for (const l of FX.lights) { const k = 1 - l.t / l.life; G.Art.glow(c, l.x, l.y, l.r * (1.25 - 0.25 * k), l.rgb, l.a * k * k); } };
  // a lopsided four-cornered splinter, so broken stone never reads as confetti
  const SHARD = [-1.25, 0.1, -0.2, -0.85, 1.1, -0.35, 0.45, 0.8];
  function shard(c, q) {
    const s = q.s, a = Math.cos(q.r) * s, b = Math.sin(q.r) * s; c.beginPath();
    for (let i = 0; i < 8; i += 2) c.lineTo(q.x + SHARD[i] * a - SHARD[i + 1] * b, q.y + SHARD[i] * b + SHARD[i + 1] * a);
    c.fill();
  }
  FX.front = function (c) {
    if (!dustCv) { dustCv = soft('206,194,214'); gasCv = soft('190,224,120'); }
    for (const q of FX.parts) {
      const k = q.t / q.life;
      if (q.k === 'dust') { const s = q.s * (0.7 + 1.1 * k); c.globalAlpha = (1 - k) * 0.72; c.drawImage(q.c === 'gas' ? gasCv : dustCv, q.x - s, q.y - s, s * 2, s * 2); }
      else if (q.k === 'chip') { c.globalAlpha = Math.min(1, (1 - k) * 3); c.fillStyle = q.c; shard(c, q); }
      else if (q.k === 'drop') { c.globalAlpha = Math.min(1, (1 - k) * 3); c.fillStyle = q.c; c.beginPath(); c.arc(q.x, q.y, q.s, 0, TAU); c.fill(); }
      else if (q.k === 'spark') { c.globalAlpha = 1 - k; c.strokeStyle = `rgb(${q.c})`; c.lineWidth = 1.2; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * 0.035, q.y - q.vy * 0.035); c.stroke(); }
      else if (q.k === 'star') { c.globalAlpha = Math.min(1, (1 - k) * 2); c.fillStyle = q.c; G.Art.starPath(c, q.x, q.y, q.s * (1 - k * 0.6), 4, 0.32, q.r); c.fill(); }
      else if (q.k === 'fire') { c.globalAlpha = 1; G.Art.glow(c, q.x, q.y, q.s * (1.6 - k), k < 0.4 ? '255,220,120' : '255,110,40', 1 - k); }
      else if (q.k === 'ember') { c.globalAlpha = 1; G.Art.glow(c, q.x, q.y, q.s, '255,120,60', Math.sin(k * Math.PI) * 0.9); }
    }
    c.globalAlpha = 1;
    for (const p of FX.puffs) G.Art.puff(c, p.x, p.y, p.t / 0.6);
    for (const r of FX.rings) if (r.t > 0) {
      const k = r.t / r.life, e = 1 - (1 - k) * (1 - k);
      c.strokeStyle = `rgba(${r.rgb},${0.8 * (1 - k)})`; c.lineWidth = r.w * (1 - k * 0.7); c.beginPath(); c.ellipse(r.x, r.y, r.r0 + (r.r1 - r.r0) * e, (r.r0 + (r.r1 - r.r0) * e) * r.flat, 0, 0, TAU); c.stroke();
    }
    if (FX.flash > 0.01) { c.fillStyle = `rgba(${FX.flashRGB},${FX.flash})`; c.fillRect(-12, -12, W + 24, H + 24); }
  };
})();
