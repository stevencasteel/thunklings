// The drum skin: painted stone that bends, lit from below by every passing wave.
(function () {
  const G = window.G;
  const { Surface, Images, Light, Drum, Paint, GROUND } = G;
  const THICKNESS = 31, GRASS_LINE = 6.5; // of the painted strip, and where its grass sits
  const STEP = 3, LEFT = -12, RIGHT = G.W + 12, COLUMNS = Math.ceil((RIGHT - LEFT) / STEP); // drawn right under the logs and off both edges
  const LONGEST_RUN = 40;
  const WAVE_RGB = { king: '255,64,48', rock: '196,176,255' }, THUNK_RGB = ['255,190,84', '84,240,224'];
  const rgbOf = (wave) => (wave.kind === 'thunk' ? THUNK_RGB[wave.owner ? wave.owner.index : 0] : WAVE_RGB[wave.kind]);
  const heights = new Float32Array(COLUMNS + 1); // the skin's shape this frame

  const strip = Surface.bakeOnce(() => {
    const image = Images.get('world/ledge'), { scale } = Surface;
    const canvas = Surface.create(((THICKNESS * image.width) / image.height) * scale, THICKNESS * scale), c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  });

  // the hollow below: dark, and lit from inside
  function hollow(c) {
    c.beginPath(); c.moveTo(LEFT, G.H + 10);
    for (let i = 0; i <= COLUMNS; i++) c.lineTo(LEFT + i * STEP, heights[i] + 14);
    c.lineTo(RIGHT, G.H + 10); c.closePath();
    c.fillStyle = 'rgba(9,3,20,0.7)'; c.fill();
    for (const w of Drum.waves) Light.glow(c, w.x, Drum.y(w.x) + 24, 30 + w.power * 2, rgbOf(w), Math.min(0.6, w.power * 0.042), 15 + w.power * 0.7);
  }
  // Bent column by column with a skew, so it flexes instead of stepping. Flat stretches go down as one long piece.
  function stone(c) {
    const image = strip('stone'), { scale } = Surface, tile = Math.floor(image.width / scale);
    const camera = c.getTransform(), { a: zoom, e: panX, f: panY } = camera;
    for (let i = 0; i < COLUMNS; ) {
      const slope = (heights[i + 1] - heights[i]) / STEP, startX = LEFT + i * STEP;
      let run = 1;
      if (Math.abs(slope) < 0.004) while (i + run < COLUMNS && run < LONGEST_RUN && Math.abs(heights[i + run + 1] - heights[i]) < 0.05) run++;
      for (let x = startX, left = run * STEP; left > 0.01; ) {
        const u = ((x % tile) + tile) % tile, w = Math.min(left, tile - u);
        const y = heights[i] - GRASS_LINE + (x - startX) * slope;
        c.setTransform(zoom, zoom * slope, 0, zoom, panX + zoom * x, panY + zoom * y); // camera, then place and skew, in one go
        c.drawImage(image, u * scale, 0, Math.min(image.width - u * scale, (w + 0.6) * scale), image.height, 0, 0, w + 0.6, THICKNESS);
        x += w;
        left -= w;
      }
      i += run;
    }
    c.setTransform(camera);
  }
  function frost(c) {
    const size = Drum.FROST_CELL;
    for (let i = 0; i < Drum.FROST_CELLS; i++) {
      if (Drum.frost[i] <= 0) continue;
      const x = GROUND.left + i * size, y = Drum.y(x + 2), a = Math.min(1, Drum.frost[i]);
      c.fillStyle = `rgba(186,238,255,${0.85 * a})`; c.fillRect(x - 0.2, y - 1.6, size + 0.4, 4.2);
      c.fillStyle = `rgba(255,255,255,${0.95 * a})`; c.fillRect(x, y - 1.8, size, 1.1);
      if (!(i % 2)) continue;
      c.fillStyle = `rgba(186,238,255,${0.8 * a})`; // an icicle
      c.beginPath(); c.moveTo(x, y + 2.4); c.lineTo(x + 3, y + 2.4); c.lineTo(x + 1.5, y + 5 + ((i * 7) % 5)); c.fill();
    }
  }
  // a bright lip riding the grass, coloured by whoever made the wave (red = the king)
  function crests(c) {
    c.lineCap = c.lineJoin = 'round';
    for (const w of Drum.waves) {
      const strength = Math.min(1, w.power / 11), r = w.width * 0.72, rgb = rgbOf(w), end = Math.min(GROUND.right, w.x + r);
      c.beginPath();
      for (let x = Math.max(GROUND.left, w.x - r); x <= end; x += 2) c.lineTo(x, Drum.y(x) - 1.2);
      c.strokeStyle = `rgba(${rgb},${0.3 * strength})`; c.lineWidth = 3.6; c.stroke();
      c.strokeStyle = `rgba(${rgb},${0.95 * strength})`; c.lineWidth = 1.3; c.stroke();
    }
  }

  Paint.drumSkin = function (c) {
    for (let i = 0; i <= COLUMNS; i++) heights[i] = Drum.y(LEFT + i * STEP);
    hollow(c);
    stone(c);
    frost(c);
    crests(c);
  };
})();
