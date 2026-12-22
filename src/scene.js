// The world layer: cave, drum skin, perches, logs and the draw order of everything on them.
(function () {
  const G = window.G;
  const W = G.W, H = G.H, S = G.SKIN, TAU = Math.PI * 2, M = 10; // M: overscan so shake never shows an edge
  const sc = () => (G.Main && G.Main.scale) || 1;
  const C = {}; let cs = 0;
  const cached = (k, fn) => { if (cs !== sc()) { for (const q in C) delete C[q]; cs = sc(); } return C[k] || (C[k] = fn(cs)); };

  // ------------------------------------------------------------------ cave
  function plate(kind) {
    return cached('bg-' + kind, (s) => {
      const im = G.IMG.bg, cv = G.Art.canvas((W + 2 * M) * s, (H + 2 * M) * s), g = cv.getContext('2d'), w = cv.width, h = cv.height;
      g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h);
      const fill = (op, a, f) => { g.globalCompositeOperation = op; g.globalAlpha = a; g.fillStyle = f; g.fillRect(0, 0, w, h); };
      if (kind === 'lit') { // only the crystals and mushrooms survive: the light the drum wakes up
        g.globalCompositeOperation = 'multiply'; g.drawImage(cv, 0, 0); g.drawImage(cv, 0, 0); return cv;
      }
      if (kind === 'rage') { fill('saturation', 0.8, '#7a7a7a'); fill('color', 0.85, '#a01a2a'); fill('screen', 0.42, '#6a0d18'); }
      else { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.16; g.drawImage(plate('lit'), 0, 0); }
      let q = g.createLinearGradient(0, 0, 0, h);
      q.addColorStop(0, 'rgba(12,5,26,0.42)'); q.addColorStop(0.4, 'rgba(12,5,26,0.24)'); q.addColorStop(0.74, 'rgba(12,5,26,0.42)'); q.addColorStop(1, 'rgba(8,3,18,0.86)');
      fill('source-over', 1, q);
      q = g.createRadialGradient(w / 2, h * 0.52, h * 0.34, w / 2, h * 0.52, h * 0.98); q.addColorStop(0, 'rgba(6,2,14,0)'); q.addColorStop(1, 'rgba(6,2,14,0.62)');
      fill('source-over', 1, q);
      return cv;
    });
  }

  // ------------------------------------------------------------------ the skin
  const TH = 31, TOP = 6.5; // drawn thickness of the painted strip, and where its grass line sits
  const strip = () => cached('strip', (s) => { const im = G.IMG.ledge, w = (TH * im.width) / im.height, cv = G.Art.canvas(w * s, TH * s), g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, cv.width, cv.height); return cv; });
  const STEP = 3, XA = -12, XB = W + 12, N = Math.ceil((XB - XA) / STEP); // drawn right under the logs and off both edges
  const ys = new Float32Array(N + 1);
  const TONE = { thunk0: '255,190,84', thunk1: '84,240,224', king: '255,64,48', rock: '196,176,255' };
  const tone = (p) => (p.kind === 'thunk' ? TONE['thunk' + ((p.owner && p.owner.idx) || 0)] : TONE[p.kind]);

  function skin(c, g, t) {
    const D = G.Drum, st = strip(), s = sc(), sw = Math.floor(st.width / s);
    for (let i = 0; i <= N; i++) ys[i] = D.y(XA + i * STEP);
    // the hollow below: dark, and lit from inside by every passing wave
    c.beginPath(); c.moveTo(XA, H + M);
    for (let i = 0; i <= N; i++) c.lineTo(XA + i * STEP, ys[i] + 14);
    c.lineTo(XB, H + M); c.closePath(); c.fillStyle = 'rgba(9,3,20,0.7)'; c.fill();
    for (const p of D.pulses) G.Art.glow(c, p.x, D.y(p.x) + 24, 30 + p.a * 2, tone(p), Math.min(0.6, p.a * 0.042), 15 + p.a * 0.7);
    // painted stone, bent column by column with a skew so it flexes instead of stepping. Flat
    // stretches go down as one long piece.
    const base = c.getTransform(), q = c.imageSmoothingQuality; c.imageSmoothingQuality = 'low';
    for (let i = 0; i < N; ) {
      const k = (ys[i + 1] - ys[i]) / STEP; let n = 1;
      if (Math.abs(k) < 0.004) while (i + n < N && n < 40 && Math.abs(ys[i + n + 1] - ys[i]) < 0.05) n++;
      let x = XA + i * STEP, left = n * STEP;
      while (left > 0.01) {
        const u = ((x % sw) + sw) % sw, w = Math.min(left, sw - u);
        c.transform(1, k, 0, 1, x, ys[i] - TOP + (x - XA - i * STEP) * k);
        c.drawImage(st, u * s, 0, Math.min(st.width - u * s, (w + 0.6) * s), st.height, 0, 0, w + 0.6, TH);
        c.setTransform(base); x += w; left -= w;
      }
      i += n;
    }
    c.imageSmoothingQuality = q;
    // frost
    for (let i = 0; i < D.N; i++) if (D.ice[i] > 0) {
      const x = S.x0 + i * D.NODE, y = D.y(x + 2), a = Math.min(1, D.ice[i]);
      c.fillStyle = `rgba(186,238,255,${0.85 * a})`; c.fillRect(x - 0.2, y - 1.6, D.NODE + 0.4, 4.2);
      c.fillStyle = `rgba(255,255,255,${0.95 * a})`; c.fillRect(x, y - 1.8, D.NODE, 1.1);
      if (i % 2) { c.fillStyle = `rgba(186,238,255,${0.8 * a})`; c.beginPath(); c.moveTo(x, y + 2.4); c.lineTo(x + 3, y + 2.4); c.lineTo(x + 1.5, y + 5 + ((i * 7) % 5)); c.fill(); }
    }
    // the crest itself: a bright lip riding the grass, coloured by whoever made it (red = the king)
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const p of D.pulses) {
      const a = Math.min(1, p.a / 11), r = p.w * 0.72;
      for (const [w, al] of [[3.6, 0.3 * a], [1.3, 0.95 * a]]) {
        c.beginPath();
        for (let x = Math.max(S.x0, p.x - r); x <= Math.min(S.x1, p.x + r); x += 2) c.lineTo(x, D.y(x) - 1.2);
        c.strokeStyle = `rgba(${tone(p)},${al})`; c.lineWidth = w; c.stroke();
      }
    }
  }
  // before you dive: the ground lights up exactly as far as the wave would still toss a grub
  function preview(c, p) {
    if (!p.airborne || p.state === 'tumble' || p.state === 'grabbed' || G.Game.state !== 'play') return;
    const D = G.Drum, a = p.ampFrom(p.state === 'slam' ? p.slamY : p.y), reach = Math.log(a / G.WAVE.toss) * (90 + a * 9);
    if (reach < 6) return;
    const x0 = Math.max(S.x0, p.x - reach), x1 = Math.min(S.x1, p.x + reach), rgb = G.Art.TEAM_RGB[p.idx];
    const q = c.createLinearGradient(p.x - reach, 0, p.x + reach, 0), al = p.state === 'slam' ? 0.85 : 0.5;
    q.addColorStop(0, `rgba(${rgb},0)`); q.addColorStop(0.5, `rgba(${rgb},${al})`); q.addColorStop(1, `rgba(${rgb},0)`);
    c.strokeStyle = q; c.lineWidth = 1.6; c.beginPath();
    for (let x = x0; x <= x1; x += 4) c.lineTo(x, D.y(x) - 1);
    c.stroke();
    c.globalAlpha = al; c.fillStyle = `rgb(${rgb})`; const y = D.y(p.x) - 4; c.beginPath(); c.moveTo(p.x - 3, y - 3); c.lineTo(p.x + 3, y - 3); c.lineTo(p.x, y); c.fill(); c.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ perches and logs
  function perchArt(w) {
    return cached('perch' + w, (s) => {
      const im = G.IMG.ledge, h = 17, cv = G.Art.canvas((w + 8) * s, (h + 8) * s), g = cv.getContext('2d'); g.scale(s, s); g.translate(4, 3); g.imageSmoothingQuality = 'high';
      const iw = (h * im.width) / im.height;
      g.save(); g.beginPath(); g.roundRect ? g.roundRect(0, 1.5, w, h - 1, [3, 3, 7, 7]) : g.rect(0, 1.5, w, h); g.rect(-2, -3, w + 4, 7); g.clip(); g.drawImage(im, -31, 0, iw, h); g.restore();
      return cv;
    });
  }
  const PT = 3.6;
  function perches(c, t) {
    let vine = '#5d7a34', rim = '#170b20', y0 = -20;
    if (G.Game.state === 'title') { // on the title they fade out before they reach the words
      y0 = 112; const f = (rgb) => { const q = c.createLinearGradient(0, 112, 0, 138); q.addColorStop(0, `rgba(${rgb},0)`); q.addColorStop(1, `rgba(${rgb},1)`); return q; };
      vine = f('93,122,52'); rim = f('23,11,32');
    }
    for (const q of G.PERCHES) {
      const y = q.y + (q.dip || 0), sway = Math.sin(t * 0.9 + q.x) * 0.8, l = q.x - q.w / 2;
      for (const s of [-1, 1]) { // vines up into the dark
        const x = q.x + s * (q.w / 2 - 6), tx = x + s * 9;
        c.lineCap = 'round';
        for (const [w, col] of [[2.6, rim], [1.3, vine]]) { c.beginPath(); c.moveTo(x, y + 1); c.bezierCurveTo(x - s * 2 + sway, y - 45, tx + sway * 2, y - 90, tx, -14); c.lineWidth = w; c.strokeStyle = col; c.stroke(); }
        c.fillStyle = '#7da544';
        for (let i = 1; i < 6; i++) { const k = i / 6, vx = x + (tx - x) * k * k + sway * k, vy = y - 160 * k, d = i % 2 ? 1 : -1; if (vy < y0) break; c.beginPath(); c.ellipse(vx + d * 2, vy, 2.4, 1.1, d * 0.6, 0, TAU); c.fill(); }
      }
      c.drawImage(perchArt(q.w), l - 4, y - PT - 3, q.w + 8, 25);
    }
  }
  function logs(c) {
    const im = G.IMG.log, w = 68, h = (w * im.height) / im.width, D = G.Drum;
    for (const s of [1, -1]) {
      const x = s > 0 ? S.x0 : S.x1, y = D.y(x + s * 6);
      c.save(); c.translate(s > 0 ? -20 : W + 20, y + 13); c.scale(s, 1); c.drawImage(G.Art.baked('log', h).cv, 0, -h - 1, w + 2, h + 2); c.restore();
    }
  }

  // ------------------------------------------------------------------ the king's reach
  // Quiet until something leaves the ground, then the whole dome lights up: that is dinner range.
  function dome(c, g, t, dt) {
    const k = g.king;
    if (g.phase !== 'eat' || k.asleep || g.state !== 'play') return;
    const danger = g.players.reduce((m, p) => Math.max(m, p.inReach && p.airborne ? 0.4 + 0.6 * p.lock : 0), 0);
    const food = g.critters.some((e) => e.state === 'air' && !e.dead), teach = g.hint && g.course === 0 ? 0.5 : 0;
    dome.a = (dome.a || 0) + (Math.max(0.24, danger, food ? 0.85 : 0, teach) - (dome.a || 0)) * Math.min(1, dt * 9);
    const m = k.mouth, r = k.reach;
    dome.x = dome.x === undefined || Math.abs(dome.x - m.x) > 120 ? m.x : dome.x + (m.x - dome.x) * 0.1; dome.r = dome.r ? dome.r + (r - dome.r) * 0.1 : r;
    const rgb = k.hangry || danger > 0.7 ? '255,96,72' : '255,220,170';
    c.save(); c.beginPath(); c.rect(-20, -20, W + 40, S.y + 24); c.clip();
    c.beginPath(); c.arc(dome.x, m.y, dome.r, 0, TAU);
    const q = c.createRadialGradient(dome.x, m.y, dome.r * 0.45, dome.x, m.y, dome.r); q.addColorStop(0, `rgba(${rgb},0)`); q.addColorStop(1, `rgba(${rgb},${0.13 * dome.a})`); c.fillStyle = q; c.fill();
    c.setLineDash([3.4, 5]); c.lineDashOffset = -t * 6; c.lineCap = 'round'; c.lineWidth = 1.3 + 0.5 * dome.a; c.strokeStyle = `rgba(${rgb},${0.12 + 0.62 * dome.a})`; c.stroke(); c.restore();
  }
  // danger on the ground is always the same mark: a red lip on the stone, exactly as wide as the trouble
  function mark(c, x, w, k, t) {
    const x0 = Math.max(S.x0, x - w), x1 = Math.min(S.x1, x + w), y = G.Drum.y(x), b = Math.abs(Math.sin(t * 9));
    c.save(); c.lineCap = 'round';
    for (const [lw, a] of [[4.6, 0.3], [1.8, 0.95]]) { c.beginPath(); for (let q = x0; q <= x1; q += 3) c.lineTo(q, G.Drum.y(q) - 1); c.lineWidth = lw; c.strokeStyle = `rgba(255,70,52,${a * (0.35 + 0.65 * k)})`; c.stroke(); }
    c.globalAlpha = 0.4 + 0.6 * k; c.fillStyle = '#ff4634'; c.strokeStyle = '#2a0818'; c.lineWidth = 1.2; c.lineJoin = 'round';
    const h = 4 + Math.min(4, w * 0.06); c.beginPath(); c.moveTo(x - h, y - 7 - h - b * 3); c.lineTo(x + h, y - 7 - h - b * 3); c.lineTo(x, y - 6 - b * 3); c.closePath(); c.stroke(); c.fill(); c.restore();
  }
  function kingShadow(c, k, t) {
    if (!k.leap) return; // where he is about to land
    const l = k.leap, f = k.state === 'leap' ? k.t / l.dur : 0;
    if (k.state === 'leap') { const y = G.Drum.y(l.x1); c.save(); c.globalAlpha = 0.25 + 0.5 * f; c.fillStyle = '#12040e'; c.beginPath(); c.ellipse(l.x1, y + 0.5, k.halfW * (0.5 + 0.7 * f), 3.4, 0, 0, TAU); c.fill(); c.restore(); }
    mark(c, l.x1, k.halfW + 4, k.state === 'leap' ? 1 : G.clamp(k.t / l.wind, 0, 1), t);
  }
  function craving(c, g, t) {
    const k = g.king; if (!k.craving || g.phase !== 'eat' || k.state === 'leap') return;
    const x = k.x - k.dir * k.h * 0.1, y = k.y - k.h * 1.18 - 15 + Math.sin(t * 2.2) * 1.2;
    c.fillStyle = 'rgba(255,248,236,0.94)'; c.strokeStyle = '#22112c'; c.lineWidth = 1.4;
    for (const [dx, dy, r] of [[k.dir * 7, 18, 1.7], [k.dir * 4, 14.5, 2.5]]) { c.beginPath(); c.arc(x + dx, y + dy, r, 0, TAU); c.fill(); c.stroke(); }
    c.beginPath(); c.arc(x, y, 12, 0, TAU); c.fill(); c.stroke();
    G.Art.icon(c, k.craving, x, y + 6.5, 13);
  }

  // ------------------------------------------------------------------ warnings
  function tells(c, g, t) {
    for (const e of g.critters) {
      if (!e.aim || e.dead) continue;
      const y0 = e.y - (e.type === 'bat' ? 0 : 6), k = e.aim.k === undefined ? Math.min(1, e.t / 0.5) : e.aim.k;
      c.save(); c.globalAlpha = 0.25 + 0.65 * k; c.setLineDash([3, 4]); c.lineDashOffset = -t * 40; c.lineWidth = 1.3; c.strokeStyle = '#ff5a44'; c.beginPath(); c.moveTo(e.x, y0); c.lineTo(e.aim.x, e.aim.y); c.stroke(); c.restore();
    }
    for (const r of g.rocks) {
      mark(c, r.x, 13, r.state === 'warn' ? r.t / r.warn : 1, t);
    }
  }

  // the last heart: only the hat comes back out, and the first critter to wander past walks off with it
  function lastHat(c, p, t) {
    if (t - p.outT > 1.6 && !(p.thief && !p.thief.dead)) p.thief = G.Game.critters.find((e) => !e.dead && e.state === 'walk' && ['grub', 'mole', 'quill'].includes(e.type) && Math.abs(e.x - p.hatX) < 9);
    const e = p.thief;
    if (e && !e.dead) { G.Art.hat(c, p.idx, e.x + e.dir * 2, e.y - e.h * 0.92, 15, Math.sin(t * 7) * 0.07); return; }
    const u = t - p.outT, k = G.clamp(u / 0.75, 0, 1), x1 = G.clamp(p.x + p.outDir * 62, 62, W - 62), x = p.x + (x1 - p.x) * k;
    const y1 = G.Drum.y(x) + 1, y = p.y + (y1 - p.y) * k * k - Math.sin(Math.PI * k) * 34, settle = Math.max(0, u - 0.75);
    p.hatX = x; G.Art.shadow(c, x, y, 24); G.Art.hat(c, p.idx, x, y, 21, (1 - k) * -9 * p.outDir + 0.32 * Math.sin(settle * 13) * Math.exp(-settle * 3.2));
  }

  let mood = 0, lastT = 0;
  G.on('reset', () => { mood = 0; lastT = G.Game.t; });
  G.Scene = {
    get mood() { return mood; },
    draw(c, g) {
      const A = G.Art, FX = G.FX, t = g.t, dt = Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
      if (!A.ready()) return;
      A.warm();
      const want = g.king.hangry || g.phase === 'lost' || g.state === 'over' ? 1 : 0; mood += (want - mood) * Math.min(1, dt * 3.5);
      // plates go down in device pixels, unscaled whenever the camera isn't zooming
      const m = c.getTransform(), k = m.a / sc(), ox = Math.round(m.e - M * m.a), oy = Math.round(m.f - M * m.a);
      const bg = (kind, a, op, frac = 1) => {
        if (a <= 0.02) return;
        const p = plate(kind), h = Math.floor(p.height * frac);
        c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = Math.min(1, a); c.globalCompositeOperation = op || 'source-over';
        if (k === 1) c.drawImage(p, 0, 0, p.width, h, ox, oy, p.width, h); else c.drawImage(p, 0, 0, p.width, h, ox, oy, p.width * k, h * k);
        c.setTransform(m); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      };
      if (mood < 0.97) bg('calm', 1); if (mood > 0.02) bg('rage', mood >= 0.97 ? 1 : mood);
      bg('lit', 0.8 * Math.min(1, G.Drum.energy * 1.1), 'lighter', 0.52); // the ceiling crystals ring with every thunk
      FX.back(c, t);
      perches(c, t);
      dome(c, g, t, dt);
      // heads in the ground go behind the skin
      for (const p of g.players) if (p.state === 'stuck') A.player(c, p, t);
      skin(c, g, t);
      for (const p of g.players) preview(c, p);
      kingShadow(c, g.king, t);
      A.shadow(c, g.king.x, g.king.y, g.king.shownH * 1.35);
      for (const e of g.critters) if (e.state !== 'hang' && e.state !== 'enter') A.shadow(c, e.x, e.y, e.w * 1.25);
      for (const p of g.players) if (!p.out && p.state !== 'stuck' && !p.perch) A.shadow(c, p.x, p.y, 17);
      tells(c, g, t);
      FX.mid(c, t);
      for (const e of g.critters) if (e.state === 'hang' || e.state === 'walk' || e.state === 'dazed' || e.state === 'enter') {
        if (e.state === 'enter') { c.save(); c.beginPath(); c.rect(39, 0, W - 78, H); c.clip(); A.critter(c, e, t); c.restore(); } else A.critter(c, e, t);
      }
      A.king(c, g.king, t);
      logs(c);
      for (const r of g.rocks) A.rock(c, r, t);
      A.tongue(c, g.king);
      for (const e of g.critters) if (!(e.state === 'hang' || e.state === 'walk' || e.state === 'dazed' || e.state === 'enter')) {
        if (e.state === 'air' && g.phase === 'eat' && g.king.inReach(e)) { e.seen = true; A.glow(c, e.x, e.y - e.h / 2, 17, '255,214,140', 0.55); }
        A.critter(c, e, t);
      }
      for (const p of g.players) if (p.state !== 'stuck' && !(p.state === 'caught' && g.king.meal)) { A.player(c, p, t); A.lockOn(c, p, t); }
      A.wrap(c, g.king);
      for (const p of g.players) if (p.out) lastHat(c, p, t);
      craving(c, g, t);
      FX.front(c, t);
    },
  };
})();
