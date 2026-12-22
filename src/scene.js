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
    for (const q of G.PERCHES) {
      const y = q.y + (q.dip || 0), sway = Math.sin(t * 0.9 + q.x) * 0.8, l = q.x - q.w / 2;
      for (const s of [-1, 1]) { // vines up into the dark
        const x = q.x + s * (q.w / 2 - 6), tx = x + s * 9;
        c.lineCap = 'round';
        for (const [w, col] of [[2.6, '#170b20'], [1.3, '#5d7a34']]) { c.beginPath(); c.moveTo(x, y + 1); c.bezierCurveTo(x - s * 2 + sway, y - 45, tx + sway * 2, y - 90, tx, -14); c.lineWidth = w; c.strokeStyle = col; c.stroke(); }
        c.fillStyle = '#7da544';
        for (let i = 1; i < 6; i++) { const k = i / 6, vx = x + (tx - x) * k * k + sway * k, vy = y - 160 * k, d = i % 2 ? 1 : -1; c.beginPath(); c.ellipse(vx + d * 2, vy, 2.4, 1.1, d * 0.6, 0, TAU); c.fill(); }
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
  function dome(c, g, t) {
    const k = g.king;
    if (g.phase !== 'eat' || k.asleep || g.state !== 'play') return;
    const danger = g.players.reduce((m, p) => Math.max(m, p.inReach && p.airborne ? 0.45 + 0.55 * p.lock : p.inReach ? 0.2 : 0), 0);
    dome.a = (dome.a || 0) + ((0.16 + 0.55 * danger) - (dome.a || 0)) * 0.12;
    const m = k.mouth, r = k.reach;
    dome.x = dome.x === undefined || Math.abs(dome.x - m.x) > 120 ? m.x : dome.x + (m.x - dome.x) * 0.1; dome.r = dome.r ? dome.r + (r - dome.r) * 0.1 : r;
    c.save(); c.beginPath(); c.rect(-20, -20, W + 40, S.y + 18); c.clip();
    c.setLineDash([2.2, 5.4]); c.lineDashOffset = -t * 5; c.lineCap = 'round'; c.lineWidth = 1.3;
    c.strokeStyle = k.hangry || danger > 0.7 ? `rgba(255,96,72,${dome.a + 0.12})` : `rgba(255,226,196,${dome.a})`;
    c.beginPath(); c.arc(dome.x, m.y, dome.r, Math.PI * 0.93, Math.PI * 2.07); c.stroke(); c.restore();
  }
  function kingShadow(c, k) {
    if (k.leap) { // where he is about to land
      const l = k.leap, f = k.state === 'leap' ? 1 : G.clamp(k.t / l.wind, 0, 1), w = k.halfW * (1.7 - 0.55 * (k.state === 'leap' ? k.t / l.dur : 0));
      const y = G.Drum.y(l.x1);
      c.save(); c.globalAlpha = 0.35 + 0.5 * f; c.lineWidth = 1.5; c.strokeStyle = '#ff5a44'; c.fillStyle = 'rgba(255,60,40,0.24)';
      c.beginPath(); c.ellipse(l.x1, y - 0.5, w, 4.5, 0, 0, TAU); c.fill(); c.stroke();
      const b = (k.anim * 2.4) % 1; c.globalAlpha *= 1 - b; c.beginPath(); c.ellipse(l.x1, y - 0.5, w * (0.4 + 0.6 * b), 4.5 * (0.4 + 0.6 * b), 0, 0, TAU); c.stroke(); c.restore();
    }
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
      const y = G.Drum.y(r.x), k = r.state === 'warn' ? r.t / r.warn : 1;
      c.save(); c.globalAlpha = 0.35 + 0.5 * k; c.strokeStyle = '#ff5a44'; c.lineWidth = 1.4; c.beginPath(); c.ellipse(r.x, y - 0.5, 15 - 5 * k, 3.4 - k, 0, 0, TAU); c.stroke(); c.restore();
    }
  }

  let mood = 0, lastT = 0;
  G.on('reset', () => { mood = 0; lastT = G.Game.t; });
  G.Scene = {
    get mood() { return mood; },
    draw(c, g) {
      const A = G.Art, FX = G.FX, t = g.t, dt = Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
      if (!A.ready()) return;
      A.warm();
      const want = g.king.hangry || g.phase === 'lost' ? 1 : 0; mood += (want - mood) * Math.min(1, dt * 3.5);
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
      dome(c, g, t);
      // heads in the ground go behind the skin
      for (const p of g.players) if (p.state === 'stuck') A.player(c, p, t);
      skin(c, g, t);
      for (const p of g.players) preview(c, p);
      kingShadow(c, g.king);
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
      for (const e of g.critters) if (!(e.state === 'hang' || e.state === 'walk' || e.state === 'dazed' || e.state === 'enter')) A.critter(c, e, t);
      for (const p of g.players) if (p.state !== 'stuck' && !(p.state === 'caught' && g.king.meal)) { A.player(c, p, t); A.lockOn(c, p, t); }
      craving(c, g, t);
      FX.front(c, t);
    },
  };
})();
