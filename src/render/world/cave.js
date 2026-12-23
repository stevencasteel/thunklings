// The cave behind everything. Three versions of one painting: calm, raging, and only its lights, which ring with every thunk.
(function () {
  const G = window.G;
  const { Surface, Images, Drum, Paint, Game } = G;
  const OVERSCAN = 10; // so camera shake never shows an edge
  const LIT_PART = 0.52; // only the ceiling crystals ring

  const plate = Surface.bakeOnce((version) => {
    const { scale } = Surface;
    const canvas = Surface.create((G.W + 2 * OVERSCAN) * scale, (G.H + 2 * OVERSCAN) * scale), c = canvas.getContext('2d'), { width: w, height: h } = canvas;
    c.imageSmoothingQuality = 'high';
    c.drawImage(Images.get('world/cave'), 0, 0, w, h);
    if (version === 'lights') { // multiplied by itself until only the crystals and mushrooms survive
      c.globalCompositeOperation = 'multiply';
      c.drawImage(canvas, 0, 0); c.drawImage(canvas, 0, 0);
      return canvas;
    }
    const wash = (mode, alpha, fill) => { c.globalCompositeOperation = mode; c.globalAlpha = alpha; c.fillStyle = fill; c.fillRect(0, 0, w, h); };
    if (version === 'rage') { wash('saturation', 0.8, '#7a7a7a'); wash('color', 0.85, '#a01a2a'); wash('screen', 0.42, '#6a0d18'); }
    else { c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.16; c.drawImage(plate('lights'), 0, 0); }
    wash('source-over', 1, Paint.gradient(c, 0, 0, 0, h, [[0, 'rgba(12,5,26,0.42)'], [0.4, 'rgba(12,5,26,0.24)'], [0.74, 'rgba(12,5,26,0.42)'], [1, 'rgba(8,3,18,0.86)']]));
    const vignette = c.createRadialGradient(w / 2, h * 0.52, h * 0.34, w / 2, h * 0.52, h * 0.98);
    vignette.addColorStop(0, 'rgba(6,2,14,0)'); vignette.addColorStop(1, 'rgba(6,2,14,0.62)');
    wash('source-over', 1, vignette);
    return canvas;
  });

  // Plates go down in device pixels, unscaled whenever the camera isn't zooming.
  function lay(c, version, alpha, mode = 'source-over', part = 1) {
    if (alpha <= 0.02) return;
    const camera = c.getTransform(), zoom = camera.a / Surface.scale;
    const x = Math.round(camera.e - OVERSCAN * camera.a), y = Math.round(camera.f - OVERSCAN * camera.a);
    const image = plate(version), w = image.width, h = Math.floor(image.height * part);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = Math.min(1, alpha);
    c.globalCompositeOperation = mode;
    c.drawImage(image, 0, 0, w, h, x, y, w * zoom, h * zoom);
    c.setTransform(camera);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }

  const Cave = (G.Cave = {
    rage: 0, // 0 calm .. 1 red
    draw(c, dt) {
      const wanted = Game.king.hangry || Game.phase === 'lost' || Game.state === 'over' ? 1 : 0;
      Cave.rage += (wanted - Cave.rage) * Math.min(1, dt * 3.5);
      const hidden = Cave.rage >= 0.97; // the red plate covers the calm one
      if (!hidden) lay(c, 'calm', 1);
      lay(c, 'rage', hidden ? 1 : Cave.rage);
      lay(c, 'lights', 0.8 * Math.min(1, Drum.energy * 1.1), 'lighter', LIT_PART);
    },
  });
  Paint.cave = Cave.draw;
  G.on('reset', () => { Cave.rage = 0; });
})();
