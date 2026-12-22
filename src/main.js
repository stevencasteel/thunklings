// Boot + fixed-timestep loop. World and UI are drawn straight at display resolution so painted
// sprites stay sharp. In QA mode (?qa=1) the realtime loop is not started: tools/qa drives
// G.Main.tick() and G.Main.render() explicitly.
(function () {
  const G = window.G;
  const W = G.W, H = G.H;
  const disp = document.getElementById('game');
  const dctx = disp.getContext('2d');
  let scale = 1;

  // fill the window (letterboxed to 16:9); the art is painted, so any scale is a good scale
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const css = Math.min(innerWidth / W, innerHeight / H);
    scale = Math.max(1, Math.min(6, css * dpr));
    disp.width = Math.round(W * scale); disp.height = Math.round(H * scale);
    disp.style.width = W * css + 'px'; disp.style.height = H * css + 'px';
  }
  addEventListener('resize', resize);
  resize();

  G.FX.reset();
  G.Game.init();

  const STEP = 1 / 120;
  // one fixed step of everything; effects keep moving through hit-stop so impacts stay alive
  function tick() {
    G.Game.update(STEP);
    if (!G.Game.paused) { G.FX.update(STEP); G.UI.update(STEP); }
  }
  function render() {
    const m = G.FX.camera(), z = scale * m.z;
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.globalAlpha = 1; dctx.globalCompositeOperation = 'source-over';
    dctx.fillStyle = '#0c0518'; dctx.fillRect(0, 0, disp.width, disp.height);
    dctx.imageSmoothingEnabled = true; dctx.imageSmoothingQuality = 'low'; // art is pre-baked at display size
    dctx.setTransform(z, 0, 0, z, Math.round((m.x - m.zx * (m.z - 1)) * scale), Math.round((m.y - m.zy * (m.z - 1)) * scale));
    G.Scene.draw(dctx, G.Game);
    dctx.setTransform(scale, 0, 0, scale, 0, 0);
    dctx.globalAlpha = 1; dctx.globalCompositeOperation = 'source-over';
    G.UI.draw(dctx);
  }
  G.Main = { STEP, tick, render, canvas: disp, get scale() { return scale; }, resize };

  if (window.QA_MODE) { render(); return; }

  // auto-pause when the tab is hidden or the window loses focus mid-wave
  const autoPause = () => { const g = G.Game; if (g.state === 'play' && !g.paused) { g.paused = true; } };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { autoPause(); G.Audio.suspend(); } else G.Audio.resume();
  });
  addEventListener('blur', autoPause);

  // keyboard focus inside embeds (itch iframe): grab it on load and on any click
  try { window.focus(); } catch (e) { /* cross-origin parent */ }
  addEventListener('pointerdown', () => { try { window.focus(); } catch (e) { /* ignore */ } });

  // The loop re-arms itself first, so one bad frame can't freeze the game forever.
  // Repeated identical errors are reported once.
  const seen = new Set();
  let last = performance.now(), acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    try {
      if (!G.Art.ready()) { acc = 0; G.Input.endFrame(); } // nothing moves behind the loading bar
      while (acc >= STEP) { tick(); acc -= STEP; }
      render();
    } catch (err) {
      acc = 0;
      const k = String(err && err.message);
      if (!seen.has(k)) { seen.add(k); console.error('[thunk] frame error:', err); }
    }
  }
  requestAnimationFrame(frame);
})();
