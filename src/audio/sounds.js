// The sound effects: one entry per game event, named after it. Each gets the start time and the event's data.
// Thunks are tuned: where you land on the drum picks the note, always in key.
(function () {
  const G = window.G;
  const { Synth, GROUND } = G;
  const { tone, noise, tom, mallet, arpeggio } = Synth.voices('effects');
  const PENTATONIC = [0, 3, 5, 7, 10]; // A minor
  const pentatonic = (step, root = 57) => root + 12 * Math.floor(step / 5) + PENTATONIC[((step % 5) + 5) % 5];

  // ---------------------------------------------------------------- sounds that need their own wiring
  function envelope(t, points) {
    const node = Synth.context.createGain();
    node.gain.setValueAtTime(0.001, t);
    for (const [at, value] of points) node.gain.linearRampToValueAtTime(value, t + at);
    node.connect(Synth.bus('effects'));
    return node;
  }
  function filter(type, q, t, freq, points) {
    const node = Synth.context.createBiquadFilter();
    node.type = type;
    node.Q.value = q;
    node.frequency.setValueAtTime(freq, t);
    for (const [at, value] of points) node.frequency.linearRampToValueAtTime(value, t + at);
    return node;
  }
  function roar(t, length, volume, pitch = 1) {
    const osc = Synth.context.createOscillator();
    osc.type = 'sawtooth';
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      osc.frequency.linearRampToValueAtTime((78 + 60 * Math.sin(u * Math.PI)) * pitch + (Synth.random() - 0.5) * 34, t + u * length);
    }
    osc.connect(filter('bandpass', 1.1, t, 420, [[length * 0.4, 1150 * pitch], [length, 330]])).connect(envelope(t, [[0.08, volume], [length, 0.001]]));
    osc.start(t); osc.stop(t + length + 0.05);
    noise(t, length, volume * 0.5, 'bandpass', 700, 260);
  }
  function belch(t) { // the best sound in the game
    const high = Synth.context.createOscillator(), low = Synth.context.createOscillator();
    high.type = 'sawtooth';
    low.type = 'square';
    for (let i = 0; i <= 26; i++) {
      const u = i / 26, pitch = 104 - 38 * u + (Synth.random() - 0.5) * 26 + Math.sin(u * 30) * 7;
      high.frequency.linearRampToValueAtTime(pitch, t + u * 1.25);
      low.frequency.linearRampToValueAtTime(pitch * 0.5, t + u * 1.25);
    }
    const throat = filter('lowpass', 5, t, 320, [[0.25, 980], [1.25, 300]]);
    throat.connect(envelope(t, [[0.05, 0.32], [0.9, 0.32], [1.3, 0.001]]));
    for (const osc of [high, low]) { osc.connect(throat); osc.start(t); osc.stop(t + 1.35); }
    noise(t, 1.1, 0.14, 'bandpass', 420, 200);
  }
  function boing(t) { // a tone with a wobble on its pitch
    const note = tone(t, 150, 0.42, 'sine', 0.42, 330), wobble = Synth.context.createOscillator(), depth = Synth.context.createGain();
    wobble.frequency.value = 23;
    depth.gain.value = 34;
    wobble.connect(depth);
    depth.connect(note.frequency);
    wobble.start(t); wobble.stop(t + 0.42);
  }
  function shatter(t) {
    noise(t, 0.16, 0.24, 'highpass', 3400);
    arpeggio(t, [91, 98, 95], 0.03, 0.09, 0.25);
  }
  let tosses = 0, lastToss = 0; // a crowd going up climbs in pitch

  G.Sounds = {
    // ---------------------------------------------------------------- thunklings
    thunk(t, { x, power, kind, aftershock }) {
      if (aftershock) { tom(t, 90, 0.35); return; }
      const k = Math.min(1, power / 18), deep = kind === 'king' ? 44 : kind === 'rock' ? 74 : 96 - 34 * k;
      tone(t, deep * 2.3, 0.26 + 0.3 * k, 'sine', 0.42 + 0.26 * k, deep * 0.6);
      noise(t, 0.05 + 0.05 * k, 0.22 + 0.14 * k, 'lowpass', 2600, 300);
      if (kind !== 'thunk') return;
      const note = pentatonic(Math.round(((x - GROUND.left) / (GROUND.right - GROUND.left)) * 9));
      mallet(t, note, 0.26 + 0.14 * k, 0.6);
      if (k > 0.75) mallet(t + 0.05, note + 12, 0.16, 0.5);
    },
    clap(t) {
      noise(t, 0.09, 0.5, 'bandpass', 1500, null, 0.6);
      noise(t + 0.02, 0.12, 0.35, 'bandpass', 2300);
      arpeggio(t, [76, 81, 88], 0.03, 0.2);
    },
    echo(t) { tom(t, 150, 0.14, 0.14); },
    jump(t, { boosted }) { tone(t, boosted ? 330 : 260, 0.13, 'triangle', 0.16, boosted ? 880 : 560); },
    rebound(t) { tone(t, 300, 0.2, 'triangle', 0.2, 900); },
    diveStart(t) { tone(t, 900, 0.16, 'sine', 0.08, 260); noise(t, 0.16, 0.08, 'bandpass', 2600, 700); },
    land(t, { impact }) { if (impact > 0.4) tone(t, 130, 0.09, 'sine', 0.2 * impact, 70); },
    bop(t) { tone(t, 170, 0.24, 'triangle', 0.32, 620); noise(t, 0.05, 0.2, 'lowpass', 1200); },
    whiff(t) { arpeggio(t, [81, 86], 0.06, 0.14); },
    grab(t) { tone(t, 500, 0.3, 'square', 0.08, 900); },
    breakFree(t) { arpeggio(t, [76, 83], 0.05, 0.2); },
    bubblePop(t) { tone(t, 700, 0.09, 'sine', 0.3, 1500); noise(t, 0.05, 0.16, 'highpass', 3000); },

    // ---------------------------------------------------------------- critters and hazards
    toss(t) {
      tosses = t - lastToss < 0.3 ? tosses + 1 : 0;
      lastToss = t;
      const pitch = Math.pow(1.12, tosses);
      tone(t, 240 * pitch, 0.15, 'sine', 0.13, 560 * pitch);
    },
    plop(t) { tone(t, 210, 0.08, 'sine', 0.13, 90); },
    split(t) {
      tone(t, 420, 0.12, 'sine', 0.2, 120);
      tone(t + 0.05, 620, 0.12, 'sine', 0.16, 200);
      noise(t, 0.09, 0.12, 'lowpass', 900);
    },
    tooHeavy(t) { tone(t, 95, 0.12, 'square', 0.08, 80); },
    snuff(t) { noise(t, 0.34, 0.24, 'highpass', 5200, 900); },
    stingAim(t) { for (let i = 0; i < 5; i++) tone(t + i * 0.09, 210 + i * 26, 0.08, 'sawtooth', 0.06); },
    swoop(t) { tone(t, 1300, 0.34, 'sine', 0.09, 420); noise(t, 0.32, 0.14, 'bandpass', 900, 2600); },
    iceBreak: shatter,
    iceStop(t) { mallet(t, 96, 0.08, 0.2); },
    rockHit(t) { noise(t, 0.3, 0.4, 'lowpass', 1500, 180); },

    // ---------------------------------------------------------------- the king
    lash(t, { hunting }) { noise(t, 0.13, 0.24, 'bandpass', 700, 3400, 1.6); tone(t, 180, 0.1, 'sawtooth', hunting ? 0.12 : 0.06, 420); },
    snag(t, { count }) { noise(t, 0.03, 0.22, 'highpass', 2400); mallet(t, pentatonic(4 + count, 60), 0.26, 0.3); },
    snagPlayer(t) {
      tone(t, 520, 0.42, 'sawtooth', 0.12, 1250);
      tone(t, 526, 0.42, 'square', 0.05, 1300);
      noise(t, 0.04, 0.3, 'highpass', 2000);
    },
    swallowPlayer(t) { tone(t, 240, 0.28, 'sine', 0.5, 55); },
    gulp(t, { count, craved, calmed }) {
      tone(t, 250, 0.11, 'sine', 0.42, 95);
      tone(t + 0.09, 190, 0.16, 'sine', 0.42, 62);
      if (count >= 2) arpeggio(t + 0.12, Array.from({ length: Math.min(count, 8) }, (_, i) => pentatonic(5 + i, 60)), 0.055, 0.22);
      if (craved) arpeggio(t + 0.1, [84, 88, 91], 0.05, 0.14);
      if (calmed) arpeggio(t + 0.3, [72, 76, 79, 84], 0.09, 0.2, 0.6);
    },
    spat(t) {
      for (let i = 0; i < 7; i++) tone(t + i * 0.035, 88 - i * 4, 0.04, 'sawtooth', 0.26, 60);
      noise(t, 0.3, 0.28, 'bandpass', 900, 260);
      tone(t + 0.02, 180, 0.3, 'sine', 0.3, 420);
    },
    kingBounce: boing,
    kingWindup(t, { leap: { windup } }) {
      tone(t, 52, windup, 'sawtooth', 0.24, 118, windup * 0.85);
      tone(t, 78, windup, 'square', 0.06, 175, windup * 0.85);
    },
    kingLeap(t) { noise(t, 0.42, 0.24, 'bandpass', 300, 1900); },
    kingLand(t) { tone(t, 92, 0.6, 'sine', 0.75, 27); noise(t, 0.4, 0.4, 'lowpass', 520, 60); },
    hangry(t) { roar(t, 1.15, 0.5); },
    spicy(t) { roar(t, 0.7, 0.36, 1.5); noise(t, 0.6, 0.26, 'bandpass', 900, 3000); },
    brainFreeze(t) { arpeggio(t, [96, 93, 89, 86, 81], 0.06, 0.15, 0.7); noise(t, 0.4, 0.08, 'highpass', 5000); },
    thaw: shatter,
    craving(t) { arpeggio(t, [79, 84], 0.09, 0.12); },

    // ---------------------------------------------------------------- the meal
    course(t, { finale }) {
      if (finale) roar(t + 0.3, 1.2, 0.4);
      for (let i = 0; i < 6; i++) tom(t + i * 0.07, 90 + i * 14, 0.16 + i * 0.05, 0.16);
      arpeggio(t + 0.44, [69, 76, 81], 0.05, 0.24, 0.7);
    },
    full(t) { tone(t, 60, 0.95, 'sawtooth', 0.22, 190, 0.8); noise(t, 0.9, 0.1, 'lowpass', 200, 1400); },
    burp: belch,
    grow(t) { arpeggio(t, [57, 64, 69, 76, 81], 0.06, 0.2, 0.7); },
    giftsOffered(t) {
      [84, 88, 91].forEach((note, i) => { tone(t + i * 0.14, 300, 0.1, 'sine', 0.2, 900); mallet(t + i * 0.14, note, 0.12, 0.6); });
    },
    giftTaken(t) { arpeggio(t, [76, 81, 84, 88, 93], 0.055, 0.24, 0.6); },
    sleep(t) {
      tone(t, 82, 0.9, 'sine', 0.8, 24);
      noise(t, 0.6, 0.4, 'lowpass', 460, 50);
      tone(t + 0.8, 190, 1.2, 'triangle', 0.14, 70, 0.4);
    },
    over(t) { arpeggio(t, [69, 67, 64, 60, 57], 0.17, 0.28, 0.8); },
    won(t) { arpeggio(t, [69, 72, 76, 81, 84, 88], 0.1, 0.22, 1); },
    select(t) { mallet(t, 81, 0.18, 0.16); },
    pause(t) { mallet(t, 69, 0.16, 0.2); },
  };
})();
