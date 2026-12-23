// The score: a drum circle (toms, shaker, marimba, bass) and a written tune that comes and goes.
(function () {
  const G = window.G;
  const { Synth, Game } = G;
  const { tone, noise, tom, mallet } = Synth.voices('music');
  const LOOKAHEAD = 0.12, SWING = 0.16; // seconds scheduled ahead; how late the off-beats fall, in sixteenths

  // eight bars of eighth notes, 0 = rest
  const TUNE = [69, 72, 74, 76, 0, 74, 72, 69, 67, 69, 0, 0, 72, 69, 0, 0, 69, 72, 0, 77, 76, 0, 72, 0, 74, 0, 71, 0, 74, 76, 74, 0,
    76, 79, 81, 0, 79, 76, 74, 72, 74, 76, 0, 72, 69, 0, 0, 0, 72, 72, 69, 72, 77, 0, 76, 72, 74, 0, 76, 0, 79, 0, 0, 0];
  const CHORDS = { 45: [57, 60, 64, 67], 41: [53, 57, 60, 65], 43: [55, 59, 62, 67], 46: [58, 62, 65, 70] };
  const ROOTS = [45, 45, 41, 43], RAGE_ROOTS = [45, 45, 46, 44];
  const MARIMBA = [0, -1, 2, 1, -1, 3, 2, -1, 1, -1, 2, 0, -1, 3, 1, -1]; // which chord note on each sixteenth, -1 = rest
  const TEMPO = { title: 104, play: 116, feast: 132, rage: 150, calm: 100, lull: 66 };

  let mood = null, step = 0, nextAt = 0;

  function bass(t, note, volume, length) {
    const f = Synth.hertz(note);
    tone(t, f, length, 'triangle', volume, null, 0.006);
    tone(t, f * 2, length * 0.4, 'sine', volume * 0.25);
  }
  const shaker = (t, volume) => noise(t, 0.045, volume, 'highpass', 6200);
  const block = (t, volume, freq) => tone(t, freq, 0.05, 'triangle', volume, freq * 0.8);

  function musicBox(t, { s, bar, root, chord, sixteenth }) {
    if (s % 4 === 0) { const note = TUNE[bar * 8 + s / 2]; if (note) mallet(t, note + 12, 0.16, 1.1); }
    if (s === 0) bass(t, root, 0.3, sixteenth * 14);
    if (s === 8) mallet(t, chord[1] + 12, 0.07, 0.9);
  }
  function warDrums(t, { s, bar, root, chord, sixteenth }) {
    if (s % 4 === 0 || s === 6 || s === 11 || s === 14) tom(t, s % 8 === 0 ? 62 : 86, 0.62);
    if (s % 2 === 0) bass(t, root - 12 + (s % 8 === 6 ? 1 : 0), 0.42, sixteenth * 1.5);
    if (s === 4 || s === 12) noise(t, 0.12, 0.3, 'bandpass', 1900);
    shaker(t, s % 2 ? 0.08 : 0.13);
    if (s % 8 === 3 || s % 8 === 6) mallet(t, chord[(s + bar) % 4] + 12, 0.16);
  }
  function drumCircle(t, now, { s, bar, root, chord, sixteenth }) {
    const soft = now === 'calm' || now === 'title';
    const hungry = Game.state === 'play' && Game.belly < G.KING.hungry;
    if (s === 0 || s === 10 || (!soft && s === 6)) tom(t, 66, soft ? 0.4 : 0.55);
    if (s === 4 || s === 12) tom(t, 118, soft ? 0.2 : 0.3, 0.2);
    if (!soft && (s === 14 || (s === 3 && Game.course >= 4))) tom(t, 150, 0.2, 0.16);
    if (!soft && s >= 12 && bar % 4 === 3) tom(t, 170 - (s - 12) * 26, 0.3, 0.2);
    shaker(t, (s % 4 === 2 ? 0.09 : 0.035) * (soft ? 0.7 : 1));
    if (!soft && (s === 3 || s === 8 || s === 11)) block(t, 0.07, 940);
    if (now === 'feast' && (s === 6 || s === 14)) block(t, 0.09, 1250);
    if (s === 0 || s === 7 || s === 10) bass(t, root, 0.36, sixteenth * (s ? 2.4 : 4.5));
    if (MARIMBA[s] >= 0) mallet(t, chord[MARIMBA[s]] + (hungry && s % 4 === 3 ? 1 : 0), soft ? 0.085 : 0.11);
    // the tune comes and goes so it never wears out
    const pass = Math.floor(step / 128) % 3;
    const singing = now === 'title' || now === 'feast' ? pass !== 2 : now === 'play' && pass === 1;
    const note = singing && s % 2 === 0 && TUNE[bar * 8 + s / 2];
    if (note) { mallet(t, note + 12, 0.15, 0.5); tone(t, Synth.hertz(note), 0.2, 'triangle', 0.05, null, 0.01); }
  }
  function playStep(t, now, sixteenth) {
    const bar = Math.floor(step / 16) % 8, root = (now === 'rage' ? RAGE_ROOTS : ROOTS)[bar % 4];
    const at = { s: step % 16, bar, root, chord: CHORDS[root] || CHORDS[46], sixteenth };
    if (now === 'lull') musicBox(t, at); else if (now === 'rage') warDrums(t, at); else drumCircle(t, now, at);
  }

  // the mood that was asked for, bent by what is happening right now
  function currentMood() {
    if (Game.state === 'won') return 'lull';
    if (Game.state !== 'play') return mood;
    if (Game.king.hangry && mood) return 'rage';
    return Game.phase === 'gift' || Game.phase === 'next' ? 'calm' : mood;
  }

  G.Score = {
    set mood(m) { if (m !== mood) { mood = m; if (m) step = 0; } },
    restart() { nextAt = 0; },
    // called often; keeps a little music scheduled ahead of the clock
    schedule() {
      const now = currentMood(), clock = Synth.context.currentTime;
      if (!now || G.Session.paused) return;
      const sixteenth = 60 / TEMPO[now] / 4;
      if (nextAt < clock) nextAt = clock + 0.05;
      for (; nextAt < clock + LOOKAHEAD; nextAt += sixteenth, step++) playStep(nextAt + (step % 2 ? sixteenth * SWING : 0), now, sixteenth);
    },
  };

  G.on('title', () => { G.Score.mood = 'title'; });
  G.on('course', ({ finale }) => { G.Score.mood = finale ? 'feast' : 'play'; });
  G.on('full over', () => { G.Score.mood = null; });
})();
