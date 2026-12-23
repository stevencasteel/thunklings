// The instruments. Everything you hear is synthesised: oscillators, filtered noise and a little cave echo.
(function () {
  const G = window.G;
  const { createRandom } = G.Maths;
  const VOLUME = 0.6;
  const SILENCE = 0.0006; // exponential ramps can't reach zero
  const buses = {};
  let context = null, master = null, noiseBuffer = null, random = Math.random;

  const hertz = (note) => 440 * Math.pow(2, (note - 69) / 12);

  function gain(value, to) {
    const node = context.createGain();
    node.gain.value = value;
    if (to) node.connect(to);
    return node;
  }
  // buses -> limiter -> master, with a delay loop that puts a little cave around everything
  function connect(muted) {
    master = gain(muted ? 0 : VOLUME, context.destination);
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10; limiter.knee.value = 8; limiter.ratio.value = 9; limiter.attack.value = 0.003; limiter.release.value = 0.16;
    limiter.connect(master);
    buses.effects = gain(0.85, limiter);
    buses.music = gain(0.36, limiter);
    const delay = context.createDelay(0.5), damping = context.createBiquadFilter(), feedback = gain(0.32, delay), echo = gain(0.2, limiter);
    delay.delayTime.value = 0.19;
    damping.type = 'lowpass'; damping.frequency.value = 1700;
    buses.effects.connect(delay); buses.music.connect(delay);
    delay.connect(damping); damping.connect(feedback); damping.connect(echo);
  }
  function makeNoise() {
    noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = noiseBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = random() * 2 - 1;
  }

  // voices that play into one bus. t is always the start time in seconds, notes are MIDI numbers.
  function voices(bus) {
    function tone(t, freq, length, type, volume, toFreq = null, attack = 0.002) {
      const osc = context.createOscillator(), env = context.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (toFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(18, toFreq), t + length);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(volume, t + attack);
      env.gain.exponentialRampToValueAtTime(SILENCE, t + length);
      osc.connect(env); env.connect(buses[bus]);
      osc.start(t); osc.stop(t + length + 0.03);
      return osc;
    }
    function noise(t, length, volume, filter, freq, toFreq = null, q = 0.8) {
      const source = context.createBufferSource(), band = context.createBiquadFilter(), env = context.createGain();
      source.buffer = noiseBuffer;
      band.type = filter; band.Q.value = q;
      band.frequency.setValueAtTime(freq, t);
      if (toFreq) band.frequency.exponentialRampToValueAtTime(toFreq, t + length);
      env.gain.setValueAtTime(volume, t);
      env.gain.exponentialRampToValueAtTime(SILENCE, t + length);
      source.connect(band); band.connect(env); env.connect(buses[bus]);
      source.start(t, random() * 0.6); source.stop(t + length + 0.03);
    }
    function tom(t, freq, volume, length = 0.32) {
      tone(t, freq * 1.7, length, 'sine', volume, freq * 0.72);
      noise(t, 0.03, volume * 0.35, 'bandpass', freq * 9);
    }
    function mallet(t, note, volume, length = 0.42) {
      const f = hertz(note);
      tone(t, f, length, 'sine', volume);
      tone(t, f * 3.93, 0.09, 'sine', volume * 0.3);
    }
    const arpeggio = (t, notes, gap, volume, length = 0.3) => notes.forEach((note, i) => mallet(t + i * gap, note, volume, length));
    return { tone, noise, tom, mallet, arpeggio };
  }

  G.Synth = {
    voices, hertz,
    get context() { return context; },
    get running() { return !!context && context.state === 'running'; },
    bus: (name) => buses[name],
    random: () => random(),
    // Browsers only allow this after a user gesture. Returns true the first time, when everything is set up.
    unlock(muted) {
      if (context) {
        if (context.state !== 'running' && context.state !== 'closed' && !document.hidden) context.resume();
        return false;
      }
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      random = createRandom(77);
      connect(muted);
      makeNoise();
      return true;
    },
    mute(muted) { if (master) master.gain.value = muted ? 0 : VOLUME; },
  };
})();
