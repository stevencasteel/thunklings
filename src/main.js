// Boot + fixed-timestep loop. World and UI are drawn straight at display resolution
// (whole-number scale) so painted sprites stay sharp. In QA mode (?qa=1) the realtime loop
// is not started: tools/qa drives G.Main.render() and G.Game.update() explicitly.
(function () {
  const G = window.G;
  const W = G.W, H = G.H;
  const disp = document.getElementById('game');
  const dctx = disp.getContext('2d');
  let scale = 1;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const fit = Math.min((innerWidth * dpr) / W, (innerHeight * dpr) / H);
    scale = Math.max(1, Math.floor(fit));
    disp.width = W * scale; disp.height = H * scale;
    // windows smaller than 480x270 device px: keep the 1x canvas but shrink it to fit
    const css = fit < 1 ? fit / dpr : scale / dpr;
    disp.style.width = W * css + 'px';
    disp.style.height = H * css + 'px';
  }
  addEventListener('resize', resize);
  resize();

  G.Game.init();

  const STEP = 1 / 120;
  function render() {
    const [sx, sy] = G.FX.shakeOffset(G.Game);
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.globalAlpha = 1; dctx.globalCompositeOperation = 'source-over';
    dctx.fillStyle = '#000'; dctx.fillRect(0, 0, disp.width, disp.height);
    dctx.setTransform(scale, 0, 0, scale, sx * scale, sy * scale);
    dctx.imageSmoothingEnabled = true; dctx.imageSmoothingQuality = 'high';
    G.Game.drawWorld(dctx);
    dctx.setTransform(scale, 0, 0, scale, 0, 0);
    dctx.globalAlpha = 1; dctx.globalCompositeOperation = 'source-over';
    G.Game.drawUI(dctx);
  }
  G.Main = { STEP, render, canvas: disp, get scale() { return scale; }, resize };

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
      while (acc >= STEP) { G.Game.update(STEP); acc -= STEP; }
      render();
    } catch (err) {
      acc = 0;
      const k = String(err && err.message);
      if (!seen.has(k)) { seen.add(k); console.error('[thunk] frame error:', err); }
    }
  }
  requestAnimationFrame(frame);
})();
