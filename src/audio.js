// Procedural audio: synthesized SFX + a generative chiptune loop. No asset files.
(function () {
  const G = window.G;
  let ctx = null, master, sfxBus, musBus, noiseBuf;
  let muted = G.store.get('thunk_muted') === '1';
  let musicMood = null, nextNote = 0, step = 0, timer = null;

  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function init() {
    if (ctx) { if (ctx.state !== 'running' && ctx.state !== 'closed' && !document.hidden) ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ctx.destination);
    // a gentle limiter on the effects bus so stacked impacts (knockout, quake) can't clip
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 10; lim.attack.value = 0.003; lim.release.value = 0.18;
    lim.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(lim);
    musBus = ctx.createGain(); musBus.gain.value = 0.2; musBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    timer = setInterval(schedule, 25);
  }

  function toneAt(t, f, dur, type = 'square', vol = 0.2, f2 = null, bus = sfxBus) {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function tone(f, dur, type, vol, f2, delay = 0) { if (ctx) toneAt(ctx.currentTime + delay, f, dur, type, vol, f2); }

  function noiseAt(t, dur, vol = 0.2, freq = 1200, ftype = 'lowpass', bus = sfxBus, f2 = null) {
    if (!ctx) return;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = ftype; f.frequency.setValueAtTime(freq, t);
    if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  function noise(dur, vol, freq, ftype, f2, delay = 0) { if (ctx) noiseAt(ctx.currentTime + delay, dur, vol, freq, ftype, sfxBus, f2); }

  // a voice that swells IN over `dur` (rising pitch + opening filter), then cuts off: wind-ups
  function swellAt(t, f, f2, dur, type, vol, cut0 = 250, cut1 = 1800) {
    const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(cut0, t); lp.frequency.exponentialRampToValueAtTime(cut1, t + dur);
    g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.92);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur + 0.1);
    o.connect(lp); lp.connect(g); g.connect(sfxBus);
    o.start(t); o.stop(t + dur + 0.12);
  }
  // rate-limit a sound so a volley of identical events (several stalactites at once) plays
  // as one hit instead of stacking into a wall of noise
  const lastAt = Object.create(null);
  function gate(k, gap) {
    const t = ctx.currentTime;
    if (lastAt[k] !== undefined && t - lastAt[k] < gap && t >= lastAt[k]) return false;
    lastAt[k] = t;
    return true;
  }
  // a few notes of a tune: [[time, midi, len], ...]
  function seq(t0, notes, type, vol) { for (const [t, m, len] of notes) toneAt(t0 + t, midi(m), len, type, vol); }

  const sfx = {
    jump()   { tone(260, 0.13, 'square', 0.09, 620); },
    bump()   { noise(0.1, 0.35, 900, 'lowpass', 200); tone(120, 0.12, 'triangle', 0.35, 55); },
    bonk()   { tone(520, 0.06, 'square', 0.12, 260); tone(780, 0.08, 'triangle', 0.1, 390, 0.03); },
    // every chain link rises in pitch and adds a sparkle note on top
    kick(n = 1) {
      const k = Math.min(n - 1, 8), b = 330 * Math.pow(1.19, k);
      noise(0.05, 0.22, 2600, 'bandpass');
      tone(b, 0.09, 'square', 0.14, b * 2); tone(b * 1.5, 0.12, 'square', 0.1, b * 3, 0.05);
      if (n >= 2) { const up = [0, 4, 7, 12, 16]; for (let i = 0; i < Math.min(n, 5); i++) tone(midi(76 + Math.min(12, k * 2) + up[i]), 0.12, 'triangle', 0.07, null, 0.06 + i * 0.035); }
    },
    coin()   { tone(1318, 0.06, 'square', 0.08); tone(1760, 0.14, 'square', 0.08, null, 0.06); },
    gem()    { [0, 4, 7, 12].forEach((s, i) => tone(midi(76 + s), 0.12, 'triangle', 0.15, null, i * 0.05)); },
    hurt()   { tone(440, 0.4, 'sawtooth', 0.16, 70); noise(0.3, 0.2, 2000, 'lowpass', 200); },
    shield() { tone(900, 0.2, 'sine', 0.2, 300); noise(0.15, 0.15, 3000, 'highpass'); },
    quake()  {
      noise(0.05, 0.45, 5000, 'highpass');                 // crack
      tone(150, 0.55, 'sine', 0.55, 32);                   // sub thump
      tone(72, 0.8, 'sawtooth', 0.24, 28);                 // body
      noise(0.9, 0.5, 420, 'lowpass', 40);                 // rumble
      noise(0.45, 0.16, 1500, 'bandpass', 300, 0.12);      // stones settling
    },
    stomp()  { noise(0.45, 0.5, 400, 'lowpass', 50); tone(60, 0.4, 'square', 0.25, 30); },
    wake()   { tone(200, 0.15, 'square', 0.08, 400); },
    angry()  { tone(300, 0.08, 'sawtooth', 0.12, 500); tone(300, 0.08, 'sawtooth', 0.12, 500, 0.09); },
    shatter(){ noise(0.25, 0.3, 4000, 'highpass'); tone(1800, 0.15, 'triangle', 0.1, 900); },
    snuff()  { noise(0.25, 0.25, 1500, 'bandpass', 300); },
    splat()  { tone(180, 0.2, 'sine', 0.3, 60); noise(0.12, 0.2, 600); },
    burrow() { noise(0.2, 0.12, 500, 'lowpass', 150); },
    swoop()  { noise(0.35, 0.12, 800, 'bandpass', 2400); },
    select() { tone(660, 0.05, 'square', 0.08); },
    buy()    { [0, 7, 12].forEach((s, i) => tone(midi(72 + s), 0.1, 'square', 0.1, null, i * 0.06)); },
    deny()   { tone(150, 0.15, 'square', 0.12, 110); },
    oneUp()  { [0, 4, 7, 12, 16].forEach((s, i) => tone(midi(72 + s), 0.1, 'square', 0.1, null, i * 0.07)); },
    waveStart() { [0, 3, 7, 10, 12].forEach((s, i) => tone(midi(64 + s), 0.12, 'square', 0.09, null, i * 0.08)); },
    clear()  { [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => tone(midi(67 + s), 0.14, 'square', 0.1, null, i * 0.09)); },
    roar()   { tone(90, 0.9, 'sawtooth', 0.3, 45); noise(0.9, 0.35, 700, 'bandpass', 150); },
    bossHit(){ tone(200, 0.5, 'square', 0.25, 40); noise(0.4, 0.4, 1200, 'lowpass', 100); },
    bossDie(){ for (let i = 0; i < 8; i++) { noise(0.4, 0.22, 800 - i * 60, 'lowpass', 60, 0.3 + i * 0.18); tone(120 - i * 8, 0.3, 'sawtooth', 0.1, 40, 0.3 + i * 0.18); } },
    // rising growl while the boss crouches for a leap; ends right as it jumps
    growl(dur = 0.45) {
      if (!ctx) return;
      const t = ctx.currentTime;
      swellAt(t, 46, 98, dur, 'sawtooth', 0.18);
      swellAt(t, 47.5, 104, dur, 'sawtooth', 0.12);
      swellAt(t, 92, 190, dur, 'square', 0.05, 200, 900);
      noiseAt(t + dur * 0.55, dur * 0.5, 0.12, 300, 'lowpass', sfxBus, 900);
    },
    // the jump itself: a heavy push-off thump under a rising air whoosh
    leap()   {
      noise(0.08, 0.3, 500, 'lowpass', 120);
      tone(70, 0.24, 'sine', 0.38, 150);
      noise(0.5, 0.36, 260, 'bandpass', 2200);
      noise(0.42, 0.14, 900, 'highpass', 4000, 0.04);
      tone(150, 0.26, 'square', 0.08, 300);
    },
    // a stalactite cracks loose: a sharp stone crack over a low ceiling rumble
    dropWarn() {
      if (!gate('dropWarn', 0.09)) return;
      noise(0.04, 0.32, 4200, 'highpass');
      tone(1250, 0.05, 'triangle', 0.07, 640);
      noise(0.55, 0.26, 320, 'lowpass', 70, 0.02);
      tone(52, 0.5, 'sine', 0.2, 34, 0.02);
    },
    // ...and drops: a short falling whistle
    dropFall() {
      if (!gate('dropFall', 0.08)) return;
      tone(1500, 0.36, 'sine', 0.05, 420);
      noise(0.3, 0.07, 1800, 'bandpass', 600);
    },
    // ...and bursts: crystal tinkle over a stony crunch
    dropShatter() {
      if (!gate('dropShatter', 0.07)) return;
      noise(0.22, 0.28, 3600, 'highpass', 1200);
      noise(0.2, 0.22, 700, 'lowpass', 120);
      tone(90, 0.16, 'sine', 0.22, 45);
      for (let i = 0; i < 3; i++) tone(1900 + Math.random() * 1400, 0.09, 'triangle', 0.05, null, 0.02 + i * 0.035);
    },
    enrage() { tone(110, 0.55, 'sawtooth', 0.16, 230, 0.35); tone(165, 0.55, 'sawtooth', 0.1, 345, 0.38); noise(0.45, 0.16, 400, 'bandpass', 1800, 0.35); },
    // the killing blow: a huge thump, then a two-hit brass stab that resolves to major
    knockout() {
      if (!ctx) return;
      const t = ctx.currentTime;
      noiseAt(t, 0.07, 0.6, 5000, 'highpass');
      toneAt(t, 130, 1.1, 'sine', 0.6, 28);
      noiseAt(t, 0.9, 0.4, 1800, 'lowpass', sfxBus, 60);
      for (const m of [45, 52, 57, 60, 64]) toneAt(t + 0.1, midi(m), 0.3, 'sawtooth', 0.05);
      for (const m of [45, 52, 57, 61, 64, 69]) toneAt(t + 0.42, midi(m), 1.3, 'sawtooth', 0.05);
      toneAt(t + 0.42, midi(33), 1.3, 'triangle', 0.3);
      toneAt(t + 0.42, midi(81), 1.5, 'triangle', 0.09);
      noiseAt(t + 0.42, 1.2, 0.1, 7000, 'highpass');
    },
    // death-throe ruptures, getting lower and louder as k goes 0 -> 1
    bossPop(k = 0) { noise(0.2, 0.22 + 0.16 * k, 1500 - 700 * k, 'lowpass', 120); tone(170 - 70 * k, 0.16, 'square', 0.08, 50); },
    explode() {
      noise(0.08, 0.55, 6000, 'highpass');
      tone(95, 1.4, 'sine', 0.6, 24); tone(55, 1.2, 'sawtooth', 0.18, 24);
      noise(1.6, 0.5, 1300, 'lowpass', 50);
      for (const d of [0.18, 0.36, 0.55]) noise(0.3, 0.2, 900, 'lowpass', 100, d);
    },
    // victory: a three-voice fanfare with drums and a cymbal, far bigger than the wave-clear jingle
    fanfare(delay = 0) {
      if (!ctx) return;
      const t = ctx.currentTime + delay;
      seq(t, [[0, 72, 0.12], [0.12, 76, 0.12], [0.24, 79, 0.12], [0.36, 84, 0.5], [0.86, 81, 0.15], [0.99, 83, 0.15], [1.12, 84, 0.32], [1.46, 79, 0.15], [1.6, 84, 0.15], [1.74, 88, 1.3]], 'square', 0.1);
      seq(t, [[0.36, 76, 0.5], [0.86, 77, 0.15], [0.99, 79, 0.15], [1.12, 79, 0.32], [1.46, 76, 0.15], [1.6, 79, 0.15], [1.74, 84, 1.3]], 'triangle', 0.12);
      seq(t, [[0, 48, 0.34], [0.36, 48, 0.48], [0.86, 53, 0.25], [1.12, 55, 0.32], [1.46, 55, 0.27], [1.74, 48, 1.4], [1.74, 36, 1.4]], 'triangle', 0.22);
      for (const d of [0.36, 1.12, 1.74]) { noiseAt(t + d, 0.14, 0.3, 600, 'lowpass'); toneAt(t + d, 110, 0.14, 'sine', 0.3, 45); }
      noiseAt(t + 1.74, 1.4, 0.13, 6500, 'highpass');
    },
    gameOver() { [12, 7, 3, 0].forEach((s, i) => tone(midi(60 + s), 0.3, 'triangle', 0.18, null, i * 0.25)); },
    pause()  { tone(880, 0.06, 'square', 0.07); tone(660, 0.06, 'square', 0.07, null, 0.06); },
  };

  // ---------- generative music ----------
  const MOODS = {
    title:  { tempo: 96,  roots: [45, 41, 48, 43], qual: [0, 1, 1, 1], arp: 'triangle', bass: 'triangle', hat: false },
    play:   { tempo: 124, roots: [45, 41, 48, 43], qual: [0, 1, 1, 1], arp: 'square', bass: 'triangle', hat: true },
    bonus:  { tempo: 140, roots: [48, 53, 55, 48], qual: [1, 1, 1, 1], arp: 'square', bass: 'square', hat: true },
    boss:   { tempo: 146, roots: [45, 46, 45, 44], qual: [0, 0, 0, 2], arp: 'sawtooth', bass: 'sawtooth', hat: true },
    shop:   { tempo: 104, roots: [48, 45, 41, 43], qual: [1, 0, 1, 1], arp: 'triangle', bass: 'triangle', hat: false },
    victory: { tempo: 112, roots: [48, 53, 55, 48], qual: [1, 1, 1, 1], arp: 'triangle', bass: 'triangle', hat: true },
  };
  const CHORD = [[0, 3, 7, 12], [0, 4, 7, 12], [0, 3, 6, 9]];
  const ARP_PAT = [0, 1, 2, 3, 2, 1, 2, 3];

  function schedule() {
    if (!ctx || !musicMood || muted) return;
    const m = MOODS[musicMood];
    const tempo = m.tempo + (G.Game ? G.Game.musicBoost || 0 : 0);
    const stepDur = 60 / tempo / 4;
    if (nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.05;
    while (nextNote < ctx.currentTime + 0.12) {
      const s = step % 16, bar = Math.floor(step / 16) % 4;
      const root = m.roots[bar], ch = CHORD[m.qual[bar]];
      if (s === 0 || s === 8) toneAt(nextNote, midi(root - 12), stepDur * 3.5, m.bass, 0.32, null, musBus);
      if (s === 6 || s === 14) toneAt(nextNote, midi(root), stepDur * 1.5, m.bass, 0.22, null, musBus);
      if (s % 2 === 0) {
        const n = root + 12 + ch[ARP_PAT[(s / 2 + bar) % 8]];
        toneAt(nextNote, midi(n), stepDur * 1.6, m.arp, 0.07, null, musBus);
      }
      if (m.hat && s % 2 === 1) noiseAt(nextNote, 0.03, s % 4 === 3 ? 0.06 : 0.03, 7000, 'highpass', musBus);
      if (m.hat && (s === 4 || s === 12)) noiseAt(nextNote, 0.09, 0.12, 1800, 'bandpass', musBus);
      // little lead motif on bar 3
      if (bar === 3 && (s === 0 || s === 3 || s === 6 || s === 10)) {
        toneAt(nextNote, midi(root + 24 + ch[[2, 1, 0, 3][(s / 3) | 0] || 0]), stepDur * 2, 'square', 0.05, null, musBus);
      }
      nextNote += stepDur;
      step++;
    }
  }

  G.Audio = {
    init,
    // guarded wrappers (no audio context yet / muted / unknown name are all silent no-ops)
    sfx: (() => {
      const wrap = {};
      return new Proxy(sfx, { get: (o, k) => wrap[k] || (wrap[k] = (...a) => { if (ctx && !muted && o[k]) o[k](...a); }) });
    })(),
    music(mood) { if (mood !== musicMood) { musicMood = mood; step = 0; } },
    // stop the scheduler + silence output while the page is hidden; resume on return
    suspend() { if (!ctx) return; if (timer) { clearInterval(timer); timer = null; } if (ctx.state === 'running') ctx.suspend(); },
    resume() { if (!ctx) return; if (ctx.state === 'suspended') ctx.resume(); if (!timer) { nextNote = 0; timer = setInterval(schedule, 25); } },
    toggleMute() {
      muted = !muted;
      G.store.set('thunk_muted', muted ? '1' : '0');
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() { return muted; },
  };
})();
