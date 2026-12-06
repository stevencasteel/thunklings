// Boot + fixed-timestep loop. World renders at 480x270 then scales up crisp; UI renders at full res.
(function () {
  const G = window.G;
  const W = G.W, H = G.H;
  const disp = document.getElementById('game');
  const dctx = disp.getContext('2d');
  const low = document.createElement('canvas');
  low.width = W; low.height = H;
  const lctx = low.getContext('2d');
  let scale = 1;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    scale = Math.max(1, Math.floor(Math.min((innerWidth * dpr) / W, (innerHeight * dpr) / H)));
    disp.width = W * scale; disp.height = H * scale;
    disp.style.width = (W * scale) / dpr + 'px';
    disp.style.height = (H * scale) / dpr + 'px';
  }
  addEventListener('resize', resize);
  resize();

  G.Game.init();

  const STEP = 1 / 120;
  let last = performance.now(), acc = 0;
  function frame(now) {
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (acc >= STEP) { G.Game.update(STEP); acc -= STEP; }
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    G.Game.drawWorld(lctx);
    const sh = G.Game.shake;
    const sx = sh > 0 ? Math.round((Math.random() - 0.5) * sh * 14) : 0;
    const sy = sh > 0 ? Math.round((Math.random() - 0.5) * sh * 14) : 0;
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.imageSmoothingEnabled = false;
    dctx.fillStyle = '#000'; dctx.fillRect(0, 0, disp.width, disp.height);
    dctx.drawImage(low, sx * scale, sy * scale, W * scale, H * scale);
    dctx.setTransform(scale, 0, 0, scale, 0, 0);
    G.Game.drawUI(dctx);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
