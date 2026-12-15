// Painted sprite layer. Loads assets/ and overrides the procedural Art functions
// whenever the matching image is available; anything missing falls back to procedural art.
(function () {
  const G = window.G;
  const A = G.Art;
  const W = G.W, H = G.H;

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
  // painted plate + dim pre-composited once per display scale (one blit per frame)
  let bgCache = null;
  A.drawBackground = function (c, fallback) {
    if (!IMG.bg) return c.drawImage(fallback, 0, 0, W, H);
    const s = (G.Main && G.Main.scale) || 1;
    if (!bgCache || bgCache.s !== s) {
      const cv = document.createElement('canvas'); cv.width = W * s; cv.height = H * s;
      const g = cv.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(IMG.bg, 0, 0, cv.width, cv.height);
      // push the painted plate back so actors read clearly
      g.fillStyle = 'rgba(12,6,24,0.28)'; g.fillRect(0, 0, cv.width, cv.height);
      bgCache = { s, cv };
    }
    c.drawImage(bgCache.cv, 0, 0, W, H);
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
    // resting ledges are one cached blit; only bumped or frosted ledges are drawn tile by tile
    const busy = p.bumps.length > 0 || p.ice.some((v) => v > 0);
    if (!busy) {
      const s = (G.Main && G.Main.scale) || 1;
      let e = stripCache.get(p);
      if (!e || e.s !== s) {
        const cv = document.createElement('canvas'); cv.width = Math.ceil(p.w * s) + 2; cv.height = Math.ceil(LEDGE_H * s);
        const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high';
        g.scale(s, s); g.translate(-p.x, -(p.y - 3));
        drawLedgeTiles(g, p, false);
        stripCache.set(p, (e = { s, cv }));
      }
      c.drawImage(e.cv, p.x, p.y - 3, e.cv.width / s, e.cv.height / s);
      return;
    }
    drawLedgeTiles(c, p, true);
  };
  const LEDGE_H = 14;
  const stripCache = new WeakMap();
  function drawLedgeTiles(c, p, live) {
    const im = IMG.ledge, dh = LEDGE_H, k = im.height / dh, srcW = im.width;
    for (let i = 0; i < p.tiles; i++) {
      const tx = p.x + i * 8, w = Math.min(8, p.x + p.w - tx);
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
    const animated = has(pre, 'idle1') && has(pre, 'run1');
    let im, f;
    if (animated) {
      let name;
      if (p.dead) name = null;
      else if (!p.onGround) name = p.vy < 0 ? 'jump' : 'fall';
      else if (moving) name = cycle(pre, 'run', 4, p.anim / 8);
      else name = (t + p.idx * 0.7) % 2.6 > 2.45 ? 'idle2' : (t % 1.2 < 0.6 ? 'idle1' : 'idle2');
      im = name && has(pre, name) ? fr(pre, name) : IMG[pre + '_dead'];
      if (!im) return basePlayer(c, p, t);
      f = 21 / fr(pre, 'idle1').height;
      if (p.dead) f = 21 / IMG[pre + '_idle'].height;
    } else {
      let name = 'idle';
      if (p.dead) name = 'dead';
      else if (!p.onGround) name = p.vy < 0 ? 'jump' : 'run';
      else if (moving) name = Math.floor(p.anim / 10) % 2 ? 'run' : 'idle';
      im = IMG[pre + '_' + name] || IMG[pre + '_idle'];
      f = 21 / IMG[pre + '_idle'].height;
    }
    const dw = im.width * f, dh = im.height * f;
    const blink = p.invuln > 0 && !p.dead && Math.floor(t * 18) % 2 === 0;
    c.save();
    c.translate(p.x + p.w / 2, p.y + p.h);
    if (p.dead) { c.translate(0, -p.h / 2); c.rotate(Math.min(Math.PI, p.deathT * 8)); c.translate(0, p.h / 2); }
    if (moving && !animated) c.translate(0, -Math.abs(Math.sin(p.anim * 0.16)) * 1.2);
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
    // pick an animation frame if this creature has frames
    let akey = key, hang = false, framed = false;
    const fast = 1 + 0.28 * ti;
    if (has(key, 'walk1') || has(key, 'fly1') || has(key, 'fx1')) {
      let name = null;
      if (dazed || e.state === 'kicked') name = has(key, 'dazed') ? 'dazed' : null;
      else if (e.type === 'bat') name = e.state === 'perch' && has(key, 'hang') ? 'hang' : cycle(key, 'fly', 4, t * 14 + e.anim);
      else if (e.type === 'sting') name = cycle(key, 'fly', 4, t * 18 + e.anim * 3);
      else name = cycle(key, 'walk', 4, e.anim * 7 * fast * (e.type === 'mini' ? 1.6 : 1));
      if (!name && (dazed || e.state === 'kicked')) name = cycle(key, e.type === 'bat' || e.type === 'sting' ? 'fly' : 'walk', 4, 0);
      if (name) { akey = `${key}_${name}`; framed = true; hang = name === 'hang'; }
    }
    const refFrame = key === 'blob' ? 'walk2' : has(key, 'walk1') ? 'walk1' : 'fly1'; // blob walk1 is the squashed pose
    const refKey = framed ? `${key}_${refFrame}` : key;
    let im = IMG[akey];
    if (white) im = tint(akey, '#ffffff', 0.75);
    else if (TIER_TINT[ti]) im = tint(akey, TIER_TINT[ti][0], TIER_TINT[ti][1]);
    const dh = (SPEC[e.type] || 13) * (framed ? IMG[akey].height / IMG[refKey].height : 1), dw = dh * im.width / im.height;
    const dazedFrame = framed && akey.endsWith('_dazed');
    let shakeX = dazed && e.dazeT < 1.5 ? Math.sin(t * 60) * 0.8 : 0;
    c.save();
    c.translate(e.x + e.w / 2 + shakeX, e.y + e.h);
    if (e.state === 'kicked') { c.translate(0, -dh / 2); c.rotate(e.rot); c.translate(0, dh / 2); }
    if (e.state === 'emerge') c.globalAlpha = Math.min(1, e.t * 2);
    const upside = ((dazed && e.type !== 'bat') || e.state === 'perch') && !dazedFrame && !hang;
    if (upside) { c.translate(0, -dh / 2); c.scale(1, -1); c.translate(0, dh / 2); }
    c.scale(e.dir < 0 ? -1 : 1, 1);
    let sx = 1, sy = 1;
    const walking = e.state === 'walk' || e.state === 'emerge';
    if (walking && e.type !== 'sting') { const ph = e.anim * (e.type === 'mini' ? 16 : 10), amp = framed ? 0.5 : 1; sy = 1 + Math.sin(ph) * 0.06 * amp; sx = 1 - Math.sin(ph) * 0.05 * amp; }
    if (e.type === 'blob' || e.type === 'mini') { c.globalAlpha *= 0.9; if (!dazed) { sx *= 1 + Math.sin(e.anim * 6) * 0.06; sy *= 1 - Math.sin(e.anim * 6) * 0.06; } }
    if (e.type === 'sting' && !dazed) sy *= 1 + Math.sin(t * 40) * 0.04;
    if (e.type === 'bat' && !framed && ['swoop', 'return', 'flyin'].includes(e.state)) sy *= 0.85 + Math.abs(Math.sin(t * 16)) * 0.3;
    c.scale(sx, sy);
    if (hang) c.drawImage(im, -dw / 2, -e.h, dw, dh); // hangs from the ledge underside
    else c.drawImage(im, -dw / 2, -dh + (e.type === 'bat' ? 2 : 1), dw, dh);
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
    const nm = cycle('wisp', 'fx', 4, t * 12 + w.x * 0.1);
    const wim = nm ? fr('wisp', nm) : IMG.wisp;
    const dh = 13 * (nm ? wim.height / fr('wisp', 'fx1').height : 1) + (nm ? 0 : Math.sin(t * 24) * 0.8), dw = dh * wim.width / wim.height;
    c.drawImage(wim, x - dw / 2, y + 5 - dh, dw, dh);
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
  const PHASE_TINT = [null, ['#c8a040', 0.18], ['#e05030', 0.28], ['#ff2040', 0.38]];
  A.boss = function (c, b, t) {
    if (b.dead) return;
    if (!IMG.boss) return baseBoss(c, b, t);
    const dazed = b.state === 'dazed', dying = b.state === 'dying';
    const fl = (b.flash > 0 || b.invuln > 0) && Math.floor(t * 24) % 2 === 0;
    let bkey = 'boss', bframed = false;
    if (has('boss', 'walk1')) {
      let nm;
      if (dazed || dying) nm = 'dazed';
      else if (b.state === 'spit' || b.mouth > 0) nm = 'spit';
      else if (b.state === 'leap' || b.state === 'enter' || !b.onGround) nm = 'leap';
      else nm = cycle('boss', 'walk', 3, b.anim * (b.charging ? 12 : 6));
      if (nm && has('boss', nm)) { bkey = 'boss_' + nm; bframed = true; }
    }
    let im = IMG[bkey];
    const pi = Math.min(3, (b.phase || 1) - 1 + (b.charging ? 1 : 0));
    if (fl) im = tint(bkey, '#ffffff', 0.7);
    else if (dying) im = tint(bkey, '#401030', 0.45);
    else if (PHASE_TINT[pi]) im = tint(bkey, PHASE_TINT[pi][0], PHASE_TINT[pi][1]);
    const dh = 58 * (bframed ? IMG[bkey].height / IMG.boss_walk1.height : 1), dw = dh * im.width / im.height;
    const bossDazedFrame = bframed && bkey === 'boss_dazed';
    const wob = b.wobble > 0 ? Math.sin(t * 60) * 2 : 0;
    c.save();
    c.translate(b.x + b.w / 2 + wob + (dying ? (Math.random() - 0.5) * 4 : 0), b.y + b.h);
    if (dazed && !bossDazedFrame) { c.translate(0, -b.h / 2); c.scale(1, -1); c.translate(0, b.h / 2); }
    c.scale(b.dir < 0 ? -1 : 1, 1);
    const breathe = Math.sin(t * 3) * 0.025;
    const gulp = b.mouth > 0 ? Math.sin(t * 30) * 0.05 : 0;
    const walkBob = b.state === 'walk' && b.onGround && !bframed ? Math.abs(Math.sin(b.anim * 8)) * 1.5 : 0;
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
