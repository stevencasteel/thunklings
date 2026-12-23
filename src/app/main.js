// Boot, and the loop: a fixed 120 Hz step, drawn straight at display resolution so painted art stays sharp.
// With ?qa=1 the loop never starts; tools/qa drives G.Main.tick() and G.Main.render() itself.
(function () {
  const G = window.G;
  const { Surface, Session, Effects, Camera, Scene, UI, Images, Input, Game } = G;
  const STEP = 1 / 120, LONGEST_FRAME = 0.1, MIN_SCALE = 1, MAX_SCALE = 6;
  const canvas = document.getElementById('game'), c = canvas.getContext('2d', { alpha: false });

  // fill the window, letterboxed to 16:9; the art is painted, so any scale is a good scale
  function resize() {
    const cssScale = Math.min(innerWidth / G.W, innerHeight / G.H);
    Surface.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, cssScale * (window.devicePixelRatio || 1)));
    canvas.width = Math.round(G.W * Surface.scale);
    canvas.height = Math.round(G.H * Surface.scale);
    canvas.style.width = G.W * cssScale + 'px';
    canvas.style.height = G.H * cssScale + 'px';
  }

  // one fixed step of everything
  function tick() {
    Session.update(STEP);
    if (Session.paused) return;
    Effects.update(STEP);
    UI.update(STEP);
  }
  function render() {
    const { scale } = Surface;
    // no clearing: the cave (or the loading screen) always covers every pixel
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.imageSmoothingQuality = 'low'; // art is already baked at display size
    Camera.aim(c, scale);
    Scene.draw(c);
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    UI.draw(c);
  }

  addEventListener('resize', resize);
  resize();
  Game.toTitle();
  G.Main = { STEP, tick, render, canvas };
  if (window.QA_MODE) { render(); return; }

  // pause when the tab is hidden or the window loses focus mid-wave
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { Session.autoPause(); G.Audio.suspend(); } else G.Audio.resume();
  });
  addEventListener('blur', () => Session.autoPause());

  // keyboard focus inside embeds (itch iframe): grab it on load and on any click
  const takeFocus = () => { try { window.focus(); } catch (e) { /* cross-origin parent */ } };
  takeFocus();
  addEventListener('pointerdown', takeFocus);

  // The loop re-arms itself first, so one bad frame can't freeze the game for ever. Each error is reported once.
  const reported = new Set();
  let last = performance.now(), owed = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    owed += Math.min(LONGEST_FRAME, (now - last) / 1000);
    last = now;
    try {
      if (!Images.ready) { owed = 0; Input.endFrame(); } // nothing moves behind the loading bar
      for (; owed >= STEP; owed -= STEP) tick();
      render();
    } catch (err) {
      const message = String(err && err.message);
      owed = 0;
      if (!reported.has(message)) { reported.add(message); console.error('[thunk] frame error:', err); }
    }
  }
  requestAnimationFrame(frame);
})();
