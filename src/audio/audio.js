// Audio control: unlocking, muting, sleeping, and playing the right sound for each game event.
(function () {
  const G = window.G;
  const { Synth, Sounds, Score, Game, Storage } = G;
  const MUTED_KEY = 'thunk_muted';
  const SCHEDULE_EVERY = 25; // ms
  const aimTicks = [0, 0];
  let muted = Storage.get(MUTED_KEY) === '1', timer = null;

  // rising ticks while the king takes aim at you
  const { tone } = Synth.voices('effects');
  function tickAim() {
    Game.players.forEach((p, i) => {
      if (p.aim < 0.05) { aimTicks[i] = 0; return; }
      const n = Math.floor(p.aim * 5);
      if (n <= aimTicks[i] || Game.state !== 'play') return;
      aimTicks[i] = n;
      tone(Synth.context.currentTime, 520 + 170 * n, 0.07, 'square', 0.05 + 0.012 * n);
    });
  }
  function wake() { if (!timer) timer = setInterval(() => { if (!muted) { tickAim(); Score.schedule(); } }, SCHEDULE_EVERY); }

  // identical events in the same instant (five critters landing together) play once
  const lastPlayed = {}, MIN_GAP = { plop: 0.05, land: 0.05, toss: 0.028, iceBreak: 0.08, snuff: 0.08, echo: 0.2, rockHit: 0.06, tooHeavy: 0.4 };
  for (const name of Object.keys(Sounds)) {
    G.on(name, (data) => {
      if (muted || !Synth.running) return;
      if (Game.state === 'title' && name !== 'select') return; // attract mode stays quiet under the tune
      const t = Synth.context.currentTime;
      if (t - lastPlayed[name] < (MIN_GAP[name] || 0.02)) return;
      lastPlayed[name] = t;
      Sounds[name](t, data);
    });
  }
  G.on('gesture', () => { if (!window.QA_MODE && Synth.unlock(muted)) wake(); });

  G.Audio = {
    toggleMute() {
      muted = !muted;
      Storage.set(MUTED_KEY, muted ? '1' : '0');
      Synth.mute(muted);
      return muted;
    },
    // the tab went away, or came back
    suspend() {
      if (!Synth.context) return;
      clearInterval(timer);
      timer = null;
      if (Synth.running) Synth.context.suspend();
    },
    resume() {
      if (!Synth.context) return;
      if (Synth.context.state === 'suspended') Synth.context.resume();
      if (!timer) Score.restart();
      wake();
    },
  };
})();
