// Painted sprite layer. Loads assets/ and overrides the procedural Art functions
// whenever the matching image is available; anything missing falls back to procedural art.
(function () {
  const G = window.G;
  const A = G.Art;
  const W = G.W, H = G.H;

  const S = 'assets/sprites/';
  const LIST = {
    bg: 'assets/bg.jpg', ledge: 'assets/ledge.png', floor: 'assets/floor.png', logo: 'assets/logo.png',
    p1_idle: S + 'p1_idle.png', p1_run: S + 'p1_run.png', p1_jump: S + 'p1_jump.png', p1_dead: S + 'p1_dead.png',
    p2_idle: S + 'p2_idle.png', p2_run: S + 'p2_run.png', p2_jump: S + 'p2_jump.png', p2_dead: S + 'p2_dead.png',
    grub: S + 'grub.png', quill: S + 'quill.png', sting: S + 'sting.png', mole: S + 'mole.png',
    rime: S + 'rime.png', bat: S + 'bat.png', blob: S + 'blob.png', wisp: S + 'wisp.png',
    boss: S + 'boss.png', log: S + 'log.png', quake: S + 'quake.png', coin: S + 'coin.png', bubble: S + 'bubble.png',
    gem_shield: S + 'gem_shield.png', gem_swift: S + 'gem_swift.png', gem_mega: S + 'gem_mega.png', gem_quake: S + 'gem_quake.png',
  };
  const IMG = (G.IMG = {});
  for (const [k, src] of Object.entries(LIST)) {
    const im = new Image();
    im.onload = () => { IMG[k] = im; };
    im.onerror = () => console.warn('[thunk] missing asset, using procedural art:', src);
    im.src = src;
  }

  // Colour-overlay variants (no pixel readback, so it also works from file://)
  const cache = {};
  function tint(key, col, a) {
    const id = key + col + a;
    if (cache[id]) return cache[id];
    const im = IMG[key];
    const cv = document.createElement('canvas');
    cv.width = im.width; cv.height = im.height;
    const c = cv.getContext('2d');
    c.drawImage(im, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    c.globalAlpha = a; c.fillStyle = col; c.fillRect(0, 0, cv.width, cv.height);
    return (cache[id] = cv);
  }
  const TIER_TINT = [null, ['#ffd84a', 0.22], ['#ff8a2a', 0.36], ['#ff2a3a', 0.45]];

  // drawn height in logical px
  const SPEC = { grub: 13, quill: 16, sting: 15, mole: 15, rime: 14, bat: 13, blob: 17, mini: 10 };

  // ------------------------------------------------------------- background
  A.drawBackground = function (c, fallback) {
    if (!IMG.bg) return c.drawImage(fallback, 0, 0, W, H);
    c.drawImage(IMG.bg, 0, 0, W, H);
    // push the painted plate back so actors read clearly
    c.fillStyle = 'rgba(12,6,24,0.28)'; c.fillRect(0, 0, W, H);
  };

  // ------------------------------------------------------------- ledges & floor
  const basePlatform = A.platform;
  A.platform = function (c, p, t, charges) {
    if (p.hidden) return;
    if (p.isQuake) return A.quakeStone(c, p, t, charges);
    if (p.isFloor) {
      if (!IMG.floor) return basePlatform(c, p, t, charges);
      const im = IMG.floor, dh = H - p.y + 4, k = im.height / dh, dw = im.width / k;
      for (let x = 0; x < W; x += dw) c.drawImage(im, x, p.y - 4, dw + 0.5, dh);
      return;
    }
    if (!IMG.ledge) return basePlatform(c, p, t, charges);
    const im = IMG.ledge, dh = 14, k = im.height / dh, srcW = im.width;
    for (let i = 0; i < p.tiles; i++) {
      const tx = p.x + i * 8, w = Math.min(8, p.x + p.w - tx);
      const off = p.offsetAt(tx + 4);
      const sx = ((tx * k) % srcW + srcW) % srcW;
      const sw = Math.min(w * k, srcW - sx);
      c.drawImage(im, sx, 0, sw, im.height, tx, p.y - 3 + off, sw / k + 0.35, dh);
      if (sw < w * k - 0.5) { // wrapped past the end of the strip: finish from its start
        const rest = w * k - sw;
        c.drawImage(im, 0, 0, rest, im.height, tx + sw / k, p.y - 3 + off, rest / k + 0.35, dh);
      }
      if (p.ice[i] > 0) {
        const a = Math.min(1, p.ice[i] / 2);
        c.fillStyle = `rgba(170,235,255,${0.8 * a})`; c.fillRect(tx, p.y - 2 + off, w, 4);
        c.fillStyle = `rgba(255,255,255,${0.9 * a})`; c.fillRect(tx + ((i * 3) % 5), p.y - 2 + off, 2, 1);
      }
    }
  };

  const baseQuake = A.quakeStone;
  A.quakeStone = function (c, p, t, charges) {
    if (!IMG.quake) return baseQuake(c, p, t, charges);
    const off = p.offsetAt(0);
    c.drawImage(IMG.quake, p.x - 1, p.y + off - 1, p.w + 2, p.h + 2);
    const col = charges >= 3 ? '255,179,71' : charges === 2 ? '255,209,102' : '255,107,90';
    c.save(); c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(p.x + p.w / 2, p.y + p.h / 2 + off, 0, p.x + p.w / 2, p.y + p.h / 2 + off, 14);
    g.addColorStop(0, `rgba(${col},${0.35 + Math.sin(t * 4) * 0.15})`); g.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = g; c.fillRect(p.x - 10, p.y - 10 + off, p.w + 20, p.h + 20);
    c.restore();
    for (let i = 0; i < 3; i++) { c.fillStyle = i < charges ? `rgb(${col})` : '#2b2640'; c.fillRect(p.x + 2 + i * 5.5, p.y - 3 + off, 4, 1.5); }
  };

  const baseBurrow = A.burrow;
  A.burrow = function (c, x, y, flip) {
    if (!IMG.log) return baseBurrow(c, x, y, flip);
    const dw = 36, dh = dw * IMG.log.height / IMG.log.width;
    c.save(); c.translate(x, y); if (flip) c.scale(-1, 1);
    c.drawImage(IMG.log, -6, -dh + 1, dw, dh);
    c.restore();
  };

  // ------------------------------------------------------------- players
  const basePlayer = A.player;
  A.player = function (c, p, t) {
    if (p.out) return;
    const pre = p.idx ? 'p2' : 'p1';
    if (!IMG[pre + '_idle']) return basePlayer(c, p, t);
    const moving = p.onGround && Math.abs(p.vx) > 12;
    let fr = 'idle';
    if (p.dead) fr = 'dead';
    else if (!p.onGround) fr = p.vy < 0 ? 'jump' : 'run';
    else if (moving) fr = Math.floor(p.anim / 10) % 2 ? 'run' : 'idle';
    const im = IMG[pre + '_' + fr] || IMG[pre + '_idle'];
    const f = 21 / IMG[pre + '_idle'].height;
    const dw = im.width * f, dh = im.height * f;
    const blink = p.invuln > 0 && !p.dead && Math.floor(t * 18) % 2 === 0;
    c.save();
    c.translate(p.x + p.w / 2, p.y + p.h);
    if (p.dead) { c.translate(0, -p.h / 2); c.rotate(Math.min(Math.PI, p.deathT * 8)); c.translate(0, p.h / 2); }
    if (moving) c.translate(0, -Math.abs(Math.sin(p.anim * 0.16)) * 1.2);
    c.scale(p.facing * p.sx, p.sy);
    if (blink) c.globalAlpha = 0.35;
    c.drawImage(im, -dw / 2, -dh + 1, dw, dh);
    c.restore();
    if (p.shield && !p.dead) {
      c.save(); c.globalAlpha = 0.45 + Math.sin(t * 6) * 0.1;
      const r = 14;
      if (IMG.bubble) c.drawImage(IMG.bubble, p.x + p.w / 2 - r, p.y + p.h / 2 - r - 1, r * 2, r * 2);
      c.restore();
    }
    if (p.megaT > 0 && !p.dead) { c.save(); c.globalAlpha = 0.5 + Math.sin(t * 12) * 0.3; c.fillStyle = '#c77dff'; c.fillRect(p.x - 1, p.y - 5, p.w + 2, 2); c.restore(); }
    if (p.swiftT > 0 && !p.dead && Math.abs(p.vx) > 40) { c.save(); c.globalAlpha = 0.35; c.fillStyle = '#e8f4ff'; c.fillRect(p.x - Math.sign(p.vx) * 7, p.y + 6, p.w, 1.5); c.fillRect(p.x - Math.sign(p.vx) * 11, p.y + 11, p.w, 1.5); c.restore(); }
    if (p.stunT > 0 && !p.dead) A.stars(c, p.x + p.w / 2, p.y - 6, t);
  };

  // ------------------------------------------------------------- enemies
  const baseEnemy = A.enemy;
  A.enemy = function (c, e, t) {
    const key = e.type === 'mini' ? 'blob' : e.type;
    if (!IMG[key] || (e.type === 'mole' && e.state === 'under')) return baseEnemy(c, e, t);
    const dazed = e.state === 'dazed';
    const ti = Math.min(3, (e.tier || 0) + (e.angry ? 1 : 0) + (e.frenzy ? 1 : 0));
    const white = (e.flash > 0 && Math.floor(t * 30) % 2 === 0) || (dazed && e.dazeT < 1.5 && Math.floor(t * 12) % 2 === 0);
    let im = IMG[key];
    if (white) im = tint(key, '#ffffff', 0.75);
    else if (TIER_TINT[ti]) im = tint(key, TIER_TINT[ti][0], TIER_TINT[ti][1]);
    const dh = SPEC[e.type] || 13, dw = dh * im.width / im.height;
    let shakeX = dazed && e.dazeT < 1.5 ? Math.sin(t * 60) * 0.8 : 0;
    c.save();
    c.translate(e.x + e.w / 2 + shakeX, e.y + e.h);
    if (e.state === 'kicked') { c.translate(0, -dh / 2); c.rotate(e.rot); c.translate(0, dh / 2); }
    if (e.state === 'emerge') c.globalAlpha = Math.min(1, e.t * 2);
    const upside = (dazed && e.type !== 'bat') || e.state === 'perch';
    if (upside) { c.translate(0, -dh / 2); c.scale(1, -1); c.translate(0, dh / 2); }
    c.scale(e.dir < 0 ? -1 : 1, 1);
    let sx = 1, sy = 1;
    const walking = e.state === 'walk' || e.state === 'emerge';
    if (walking && e.type !== 'sting') { const ph = e.anim * (e.type === 'mini' ? 16 : 10); sy = 1 + Math.sin(ph) * 0.06; sx = 1 - Math.sin(ph) * 0.05; }
    if (e.type === 'blob' || e.type === 'mini') { c.globalAlpha *= 0.9; if (!dazed) { sx *= 1 + Math.sin(e.anim * 6) * 0.06; sy *= 1 - Math.sin(e.anim * 6) * 0.06; } }
    if (e.type === 'sting' && !dazed) sy *= 1 + Math.sin(t * 40) * 0.04;
    if (e.type === 'bat' && ['swoop', 'return', 'flyin'].includes(e.state)) sy *= 0.85 + Math.abs(Math.sin(t * 16)) * 0.3;
    c.scale(sx, sy);
    c.drawImage(im, -dw / 2, -dh + (e.type === 'bat' ? 2 : 1), dw, dh);
    c.restore();
    if (dazed) A.stars(c, e.x + e.w / 2, e.y - 4, t);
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
    const x = w.x + 5, y = w.y + 5, r = 5 + Math.sin(t * 20) * 0.8;
    c.save(); c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(x, y, 0, x, y, r * 2.6);
    g.addColorStop(0, 'rgba(255,170,60,0.55)'); g.addColorStop(1, 'rgba(255,60,20,0)');
    c.fillStyle = g; c.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
    c.restore();
    const dh = 13 + Math.sin(t * 24) * 0.8, dw = dh * IMG.wisp.width / IMG.wisp.height;
    c.drawImage(IMG.wisp, x - dw / 2, y - dh * 0.62, dw, dh);
  };

  // ------------------------------------------------------------- boss
  const baseBoss = A.boss;
  const PHASE_TINT = [null, ['#c8a040', 0.18], ['#e05030', 0.28], ['#ff2040', 0.38]];
  A.boss = function (c, b, t) {
    if (b.dead) return;
    if (!IMG.boss) return baseBoss(c, b, t);
    const dazed = b.state === 'dazed', dying = b.state === 'dying';
    const fl = (b.flash > 0 || b.invuln > 0) && Math.floor(t * 24) % 2 === 0;
    let im = IMG.boss;
    const pi = Math.min(3, (b.phase || 1) - 1 + (b.charging ? 1 : 0));
    if (fl) im = tint('boss', '#ffffff', 0.7);
    else if (dying) im = tint('boss', '#401030', 0.45);
    else if (PHASE_TINT[pi]) im = tint('boss', PHASE_TINT[pi][0], PHASE_TINT[pi][1]);
    const dh = 58, dw = dh * im.width / im.height;
    const wob = b.wobble > 0 ? Math.sin(t * 60) * 2 : 0;
    c.save();
    c.translate(b.x + b.w / 2 + wob + (dying ? (Math.random() - 0.5) * 4 : 0), b.y + b.h);
    if (dazed) { c.translate(0, -b.h / 2); c.scale(1, -1); c.translate(0, b.h / 2); }
    c.scale(b.dir < 0 ? -1 : 1, 1);
    const breathe = Math.sin(t * 3) * 0.025;
    const gulp = b.mouth > 0 ? Math.sin(t * 30) * 0.05 : 0;
    const walkBob = b.state === 'walk' && b.onGround ? Math.abs(Math.sin(b.anim * 8)) * 1.5 : 0;
    c.translate(0, -walkBob);
    c.scale(1 - breathe + gulp, 1 + breathe - gulp);
    c.drawImage(im, -dw / 2, -dh + 2, dw, dh);
    if (b.crack > 0) {
      c.strokeStyle = 'rgba(255,220,120,0.9)'; c.lineWidth = 1.2;
      for (let i = 0; i < b.crack && i < 4; i++) {
        c.beginPath(); const sx = -16 + i * 10; c.moveTo(sx, -40); c.lineTo(sx + 3, -33); c.lineTo(sx - 2, -27); c.lineTo(sx + 2, -20); c.stroke();
      }
    }
    c.restore();
    if (dazed) A.stars(c, b.x + b.w / 2, b.y - 6, t);
  };
  A.bossPreview = function (c, t) {
    A.boss(c, { x: -30, y: -40, w: 60, h: 40, dir: 1, state: 'walk', onGround: true, anim: t, phase: 1, crack: 0, wobble: 0, mouth: Math.sin(t * 2) > 0.5 ? 1 : 0, flash: 0, invuln: 0 }, t);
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
      c.drawImage(IMG.coin, x - 4.5 * sx, y - 4.5, 9 * sx, 9);
      return;
    }
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.35;
    c.fillStyle = A.gemColor[k.kind]; c.beginPath(); c.arc(x, y, 7 + Math.sin(t * 6), 0, 7); c.fill(); c.restore();
    const im = IMG[key], dh = 11, dw = dh * im.width / im.height;
    c.drawImage(im, x - dw / 2, y - dh / 2 + Math.sin(t * 4) * 0.8, dw, dh);
  };
})();
