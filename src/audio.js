// Everything you hear is synthesised here: a drum-circle score (toms, shaker, marimba, a written
// tune) and the effects. Thunks are tuned: where you land on the drum picks the note, always in key.
(function () {
  const G = window.G;
  let ctx = null, master, fx, mus, noiseBuf, timer = null;
  let muted = G.store.get('thunk_muted') === '1', mood = null, next = 0, step = 0;
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const PENTA = [0, 3, 5, 7, 10]; // A minor pentatonic
  const penta = (i, root = 57) => root + 12 * Math.floor(i / 5) + PENTA[((i % 5) + 5) % 5];
  let R = Math.random;

  function init() {
    if (window.QA_MODE) return;
    if (ctx) { if (ctx.state !== 'running' && ctx.state !== 'closed' && !document.hidden) ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC(); R = G.rng(77);
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(ctx.destination);
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 8; lim.ratio.value = 9; lim.attack.value = 0.003; lim.release.value = 0.16; lim.connect(master);
    fx = ctx.createGain(); fx.gain.value = 0.85; fx.connect(lim);
    mus = ctx.createGain(); mus.gain.value = 0.36; mus.connect(lim);
    // a little cave around everything
    const d = ctx.createDelay(0.5), fb = ctx.createGain(), lp = ctx.createBiquadFilter(), wet = ctx.createGain();
    d.delayTime.value = 0.19; fb.gain.value = 0.32; lp.type = 'lowpass'; lp.frequency.value = 1700; wet.gain.value = 0.2;
    fx.connect(d); mus.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(wet); wet.connect(lim);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const n = noiseBuf.getChannelData(0); for (let i = 0; i < n.length; i++) n[i] = R() * 2 - 1;
    timer = setInterval(schedule, 25);
  }

  // ------------------------------------------------------------------ voices
  function tone(t, f, dur, type, vol, f2, out = fx, att = 0.002) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(18, f2), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.03); return o;
  }
  function noise(t, dur, vol, type, f, f2, out = fx, q = 0.8) {
    const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t);
    if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0006, t + dur); s.connect(b); b.connect(g); g.connect(out); s.start(t, R() * 0.6); s.stop(t + dur + 0.03);
  }
  const tom = (t, f, vol, out = mus, dur = 0.32) => { tone(t, f * 1.7, dur, 'sine', vol, f * 0.72, out); noise(t, 0.03, vol * 0.35, 'bandpass', f * 9, null, out); };
  const mallet = (t, m, vol, out = mus, dur = 0.42) => { const f = midi(m); tone(t, f, dur, 'sine', vol, null, out); tone(t, f * 3.93, 0.09, 'sine', vol * 0.3, null, out); };
  const bass = (t, m, vol, dur) => { const f = midi(m); tone(t, f, dur, 'triangle', vol, null, mus, 0.006); tone(t, f * 2, dur * 0.4, 'sine', vol * 0.25, null, mus); };
  const shaker = (t, vol) => noise(t, 0.045, vol, 'highpass', 6200, null, mus);
  const block = (t, vol, f = 900) => tone(t, f, 0.05, 'triangle', vol, f * 0.8, mus);

  // ------------------------------------------------------------------ the score
  // eight bars, eighth notes, 0 = rest
  const TUNE = [69, 72, 74, 76, 0, 74, 72, 69, 67, 69, 0, 0, 72, 69, 0, 0, 69, 72, 0, 77, 76, 0, 72, 0, 74, 0, 71, 0, 74, 76, 74, 0,
    76, 79, 81, 0, 79, 76, 74, 72, 74, 76, 0, 72, 69, 0, 0, 0, 72, 72, 69, 72, 77, 0, 76, 72, 74, 0, 76, 0, 79, 0, 0, 0];
  const ROOTS = [45, 45, 41, 43], CH = { 45: [57, 60, 64, 67], 41: [53, 57, 60, 65], 43: [55, 59, 62, 67], 46: [58, 62, 65, 70] };
  const TEMPO = { title: 104, play: 116, feast: 132, rage: 150, calm: 100, lull: 66 };

  function schedule() {
    if (!ctx || muted) return;
    lockTicks();
    if (!mood) return;
    const g = G.Game, k = g.king; let m = mood;
    if (g.state === 'play') { if (k.hangry) m = 'rage'; else if (g.phase === 'gift' || g.phase === 'next') m = 'calm'; }
    if (g.state === 'won') m = 'lull';
    if (g.paused) return;
    const sd = 60 / TEMPO[m] / 4;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ctx.currentTime + 0.12) { beat(m, next + (step % 2 ? sd * 0.16 : 0), sd, g); next += sd; step++; }
  }
  function beat(m, t, sd, g) {
    const s = step % 16, bar = Math.floor(step / 16) % 8, root = m === 'rage' ? [45, 45, 46, 44][bar % 4] : ROOTS[bar % 4], ch = CH[root] || CH[46];
    const hungry = g.state === 'play' && g.belly < G.KING.hungry, late = g.course >= 4;
    if (m === 'lull') { // music box
      if (s % 4 === 0) { const n = TUNE[(bar * 8 + s / 2) % 64]; if (n) mallet(t, n + 12, 0.16, mus, 1.1); }
      if (s === 0) bass(t, root, 0.3, sd * 14); if (s === 8) mallet(t, ch[1] + 12, 0.07, mus, 0.9);
      return;
    }
    if (m === 'rage') {
      if (s % 4 === 0 || s === 6 || s === 11 || s === 14) tom(t, s % 8 === 0 ? 62 : 86, 0.62);
      if (s % 2 === 0) bass(t, root - 12 + (s % 8 === 6 ? 1 : 0), 0.42, sd * 1.5);
      if (s === 4 || s === 12) noise(t, 0.12, 0.3, 'bandpass', 1900, null, mus); shaker(t, s % 2 ? 0.08 : 0.13);
      if (s % 8 === 3 || s % 8 === 6) mallet(t, ch[(s + bar) % 4] + 12, 0.16); return;
    }
    const soft = m === 'calm' || m === 'title';
    // drum circle
    if (s === 0 || s === 10 || (!soft && s === 6)) tom(t, 66, soft ? 0.4 : 0.55);
    if (s === 4 || s === 12) tom(t, 118, soft ? 0.2 : 0.3, mus, 0.2);
    if (!soft && (s === 14 || (late && s === 3))) tom(t, 150, 0.2, mus, 0.16);
    if (bar % 4 === 3 && s >= 12 && !soft) tom(t, 170 - (s - 12) * 26, 0.3, mus, 0.2);
    shaker(t, (s % 4 === 2 ? 0.09 : 0.035) * (soft ? 0.7 : 1));
    if (!soft && (s === 3 || s === 8 || s === 11)) block(t, 0.07, 940); if (m === 'feast' && (s === 6 || s === 14)) block(t, 0.09, 1250);
    if (s === 0 || s === 7 || s === 10) bass(t, root, 0.36, sd * (s ? 2.4 : 4.5));
    // marimba ostinato
    const P = [0, -1, 2, 1, -1, 3, 2, -1, 1, -1, 2, 0, -1, 3, 1, -1][s];
    if (P >= 0) mallet(t, ch[P] + (hungry && s % 4 === 3 ? 1 : 0), soft ? 0.085 : 0.11);
    // the tune comes and goes so it never wears out
    const pass = Math.floor(step / 128) % 3, sing = m === 'title' || m === 'feast' ? pass !== 2 : m === 'play' && pass === 1;
    if (sing && s % 2 === 0) { const n = TUNE[bar * 8 + s / 2]; if (n) { mallet(t, n + 12, 0.15, mus, 0.5); tone(t, midi(n), 0.2, 'triangle', 0.05, null, mus, 0.01); } }
  }

  // rising ticks while the king takes aim at you
  const ticks = [0, 0];
  function lockTicks() {
    G.Game.players.forEach((p, i) => {
      if (p.lock < 0.05) { ticks[i] = 0; return; }
      const n = Math.floor(p.lock * 5); if (n > ticks[i] && G.Game.state === 'play') { ticks[i] = n; tone(ctx.currentTime, 520 + 170 * n, 0.07, 'square', 0.05 + 0.012 * n); }
    });
  }

  // ------------------------------------------------------------------ effects
  let tossN = 0, tossT = 0;
  const arp = (t, notes, gap, vol, dur = 0.3) => notes.forEach((n, i) => mallet(t + i * gap, n, vol, fx, dur));
  const S = {
    thunk(t, d) {
      if (d.aftershock) { tom(t, 90, 0.35, fx); return; }
      const k = Math.min(1, d.a / 18), deep = d.kind === 'king' ? 44 : d.kind === 'rock' ? 74 : 96 - 34 * k;
      tone(t, deep * 2.3, 0.26 + 0.3 * k, 'sine', 0.42 + 0.26 * k, deep * 0.6); noise(t, 0.05 + 0.05 * k, 0.22 + 0.14 * k, 'lowpass', 2600, 300);
      if (d.kind === 'thunk') { const n = penta(Math.round(((d.x - G.SKIN.x0) / (G.SKIN.x1 - G.SKIN.x0)) * 9)); mallet(t, n, 0.26 + 0.14 * k, fx, 0.6); if (k > 0.75) mallet(t + 0.05, n + 12, 0.16, fx, 0.5); }
    },
    clap(t) { noise(t, 0.09, 0.5, 'bandpass', 1500, null, fx, 0.6); noise(t + 0.02, 0.12, 0.35, 'bandpass', 2300); arp(t, [76, 81, 88], 0.03, 0.2); },
    echo(t) { tom(t, 150, 0.14, fx, 0.14); },
    toss(t) { tossN = t - tossT < 0.3 ? tossN + 1 : 0; tossT = t; tone(t, 240 * Math.pow(1.12, tossN), 0.15, 'sine', 0.13, 560 * Math.pow(1.12, tossN)); },
    plop(t) { tone(t, 210, 0.08, 'sine', 0.13, 90); },
    split(t) { tone(t, 420, 0.12, 'sine', 0.2, 120); tone(t + 0.05, 620, 0.12, 'sine', 0.16, 200); noise(t, 0.09, 0.12, 'lowpass', 900); },
    jump(t, d) { tone(t, d.boost ? 330 : 260, 0.13, 'triangle', 0.16, d.boost ? 880 : 560); },
    rebound(t) { tone(t, 300, 0.2, 'triangle', 0.2, 900); },
    slamStart(t) { tone(t, 900, 0.16, 'sine', 0.08, 260); noise(t, 0.16, 0.08, 'bandpass', 2600, 700); },
    land(t, d) { if (d.k > 0.4) tone(t, 130, 0.09, 'sine', 0.2 * d.k, 70); },
    lash(t, d) { noise(t, 0.13, 0.24, 'bandpass', 700, 3400, fx, 1.6); tone(t, 180, 0.1, 'sawtooth', d.prey ? 0.12 : 0.06, 420); },
    snag(t, d) { noise(t, 0.03, 0.22, 'highpass', 2400); mallet(t, penta(4 + d.n, 60), 0.26, fx, 0.3); },
    snagPlayer(t) { tone(t, 520, 0.42, 'sawtooth', 0.12, 1250); tone(t, 526, 0.42, 'square', 0.05, 1300); noise(t, 0.04, 0.3, 'highpass', 2000); },
    swallowPlayer(t) { tone(t, 240, 0.28, 'sine', 0.5, 55); },
    gulp(t, d) { tone(t, 250, 0.11, 'sine', 0.42, 95); tone(t + 0.09, 190, 0.16, 'sine', 0.42, 62); if (d.n >= 2) arp(t + 0.12, Array.from({ length: Math.min(d.n, 8) }, (_, i) => penta(5 + i, 60)), 0.055, 0.22); if (d.craved) arp(t + 0.1, [84, 88, 91], 0.05, 0.14); if (d.calmed) arp(t + 0.3, [72, 76, 79, 84], 0.09, 0.2, 0.6); },
    spat(t) { for (let i = 0; i < 7; i++) tone(t + i * 0.035, 88 - i * 4, 0.04, 'sawtooth', 0.26, 60); noise(t, 0.3, 0.28, 'bandpass', 900, 260); tone(t + 0.02, 180, 0.3, 'sine', 0.3, 420); },
    bop(t) { tone(t, 170, 0.24, 'triangle', 0.32, 620); noise(t, 0.05, 0.2, 'lowpass', 1200); },
    whiff(t) { arp(t, [81, 86], 0.06, 0.14); },
    kingBounce(t) { const o = tone(t, 150, 0.42, 'sine', 0.42, 330), l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 23; lg.gain.value = 34; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + 0.42); },
    tooHeavy(t) { tone(t, 95, 0.12, 'square', 0.08, 80); },
    hangry(t) { roar(t, 1.15, 0.5); },
    kingWindup(t, d) { const u = d.leap.wind; tone(t, 52, u, 'sawtooth', 0.24, 118, fx, u * 0.85); tone(t, 78, u, 'square', 0.06, 175, fx, u * 0.85); },
    kingLeap(t) { noise(t, 0.42, 0.24, 'bandpass', 300, 1900); },
    kingLand(t) { tone(t, 92, 0.6, 'sine', 0.75, 27); noise(t, 0.4, 0.4, 'lowpass', 520, 60); },
    spicy(t) { roar(t, 0.7, 0.36, 1.5); noise(t, 0.6, 0.26, 'bandpass', 900, 3000); },
    brainfreeze(t) { [96, 93, 89, 86, 81].forEach((n, i) => mallet(t + i * 0.06, n, 0.15, fx, 0.7)); noise(t, 0.4, 0.08, 'highpass', 5000); },
    thaw(t) { S.iceBreak(t); }, iceBreak(t) { noise(t, 0.16, 0.24, 'highpass', 3400); [91, 98, 95].forEach((n, i) => mallet(t + i * 0.03, n, 0.09, fx, 0.25)); }, iceStop(t) { mallet(t, 96, 0.08, fx, 0.2); },
    snuff(t) { noise(t, 0.34, 0.24, 'highpass', 5200, 900); },
    stingAim(t) { for (let i = 0; i < 5; i++) tone(t + i * 0.09, 210 + i * 26, 0.08, 'sawtooth', 0.06); },
    swoop(t) { tone(t, 1300, 0.34, 'sine', 0.09, 420); noise(t, 0.32, 0.14, 'bandpass', 900, 2600); }, grab(t) { tone(t, 500, 0.3, 'square', 0.08, 900); }, breakFree(t) { arp(t, [76, 83], 0.05, 0.2); },
    rockHit(t) { noise(t, 0.3, 0.4, 'lowpass', 1500, 180); }, bubblePop(t) { tone(t, 700, 0.09, 'sine', 0.3, 1500); noise(t, 0.05, 0.16, 'highpass', 3000); },
    craving(t) { arp(t, [79, 84], 0.09, 0.12); },
    course(t, d) { if (d.def.finale) { roar(t + 0.3, 1.2, 0.4); } for (let i = 0; i < 6; i++) tom(t + i * 0.07, 90 + i * 14, 0.16 + i * 0.05, fx, 0.16); arp(t + 0.44, [69, 76, 81], 0.05, 0.24, 0.7); },
    full(t) { tone(t, 60, 0.95, 'sawtooth', 0.22, 190, fx, 0.8); noise(t, 0.9, 0.1, 'lowpass', 200, 1400); },
    burp(t) { // the best sound in the game
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o2.type = 'square';
      for (let i = 0; i <= 26; i++) { const u = i / 26, p = 104 - 38 * u + (R() - 0.5) * 26 + Math.sin(u * 30) * 7; o.frequency.linearRampToValueAtTime(p, t + u * 1.25); o2.frequency.linearRampToValueAtTime(p * 0.5, t + u * 1.25); }
      f.type = 'lowpass'; f.Q.value = 5; f.frequency.setValueAtTime(320, t); f.frequency.linearRampToValueAtTime(980, t + 0.25); f.frequency.linearRampToValueAtTime(300, t + 1.25);
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.32, t + 0.05); g.gain.setValueAtTime(0.32, t + 0.9); g.gain.linearRampToValueAtTime(0.001, t + 1.3);
      o.connect(f); o2.connect(f); f.connect(g); g.connect(fx); for (const q of [o, o2]) { q.start(t); q.stop(t + 1.35); } noise(t, 1.1, 0.14, 'bandpass', 420, 200);
    },
    grow(t) { arp(t, [57, 64, 69, 76, 81], 0.06, 0.2, 0.7); }, gifts(t) { [72, 76, 79].forEach((n, i) => { tone(t + i * 0.14, 300, 0.1, 'sine', 0.2, 900); mallet(t + i * 0.14, n + 12, 0.12, fx, 0.6); }); },
    gift(t) { arp(t, [76, 81, 84, 88, 93], 0.055, 0.24, 0.6); }, sleep(t) { tone(t, 82, 0.9, 'sine', 0.8, 24); noise(t, 0.6, 0.4, 'lowpass', 460, 50); tone(t + 0.8, 190, 1.2, 'triangle', 0.14, 70, fx, 0.4); },
    over(t) { arp(t, [69, 67, 64, 60, 57], 0.17, 0.28, 0.8); }, won(t) { arp(t, [69, 72, 76, 81, 84, 88], 0.1, 0.22, 1); }, select(t) { mallet(t, 81, 0.18, fx, 0.16); }, pause(t) { mallet(t, 69, 0.16, fx, 0.2); },
  };
  function roar(t, dur, vol, up = 1) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; for (let i = 0; i <= 14; i++) { const u = i / 14; o.frequency.linearRampToValueAtTime((78 + 60 * Math.sin(u * Math.PI)) * up + (R() - 0.5) * 34, t + u * dur); } f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(420, t); f.frequency.linearRampToValueAtTime(1150 * up, t + dur * 0.4); f.frequency.linearRampToValueAtTime(330, t + dur); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(vol, t + 0.08); g.gain.linearRampToValueAtTime(0.001, t + dur); o.connect(f); f.connect(g); g.connect(fx); o.start(t); o.stop(t + dur + 0.05); noise(t, dur, vol * 0.5, 'bandpass', 700, 260); }

  // identical events in the same instant (five critters landing together) play once
  const last = {}, GAP = { plop: 0.05, land: 0.05, toss: 0.028, thunk: 0.02, iceBreak: 0.08, snuff: 0.08, echo: 0.2, rockHit: 0.06, tooHeavy: 0.4 };
  for (const name of Object.keys(S)) G.on(name, (d) => {
    if (!ctx || muted || ctx.state !== 'running') return;
    if (G.Game.state === 'title' && name !== 'select' && name !== 'reset') return; // attract mode stays quiet under the tune
    const t = ctx.currentTime; if (last[name] !== undefined && t - last[name] < (GAP[name] || 0.02)) return; last[name] = t;
    S[name](t, d);
  });

  G.Audio = {
    init,
    music(m) { if (m !== mood) { mood = m; if (m) step = 0; } },
    suspend() { if (!ctx) return; if (timer) { clearInterval(timer); timer = null; } if (ctx.state === 'running') ctx.suspend(); },
    resume() { if (!ctx) return; if (ctx.state === 'suspended') ctx.resume(); if (!timer) { next = 0; timer = setInterval(schedule, 25); } },
    toggleMute() { muted = !muted; G.store.set('thunk_muted', muted ? '1' : '0'); if (master) master.gain.value = muted ? 0 : 0.6; return muted; },
    get muted() { return muted; },
    // tools/qa renders sounds offline through this
    _bench(offline) { const keep = [ctx, master, fx, mus, noiseBuf]; ctx = offline; R = G.rng(5); fx = ctx.createGain(); fx.connect(ctx.destination); mus = ctx.createGain(); mus.gain.value = 0.36; mus.connect(ctx.destination); noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const n = noiseBuf.getChannelData(0); for (let i = 0; i < n.length; i++) n[i] = R() * 2 - 1; return { S, beat, setStep: (v) => { step = v; }, TEMPO, restore: () => { [ctx, master, fx, mus, noiseBuf] = keep; } }; },
  };
})();
