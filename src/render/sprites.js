// Sprites: an image baked at its drawn size with an optional tint, a dark keyline and a soft light from above.
(function () {
  const G = window.G;
  const { Surface, Images } = G;
  const { TAU } = G.Maths;
  const KEYLINE = '#150a1e', TOP_LIGHT = '#fff2dc', KEYLINE_STEPS = 12;

  // recolours the paint but keeps its shading, then lifts it with light
  const TINTS = {
    cold: { color: '#4cc4ff', strength: 0.85, lift: 0.2 },
    rage: { color: '#e0281c', strength: 0.62, lift: 0 },
    spicy: { color: '#ff6a1a', strength: 0.8, lift: 0.1 },
    jelly: { color: '#ff5fb0', strength: 0.72, lift: 0.08 },
    loaf: { color: '#f0a04a', strength: 0.5, lift: 0.13 },
  };

  // reusable work canvases: cleared, never shrunk
  const scratch = [];
  function clean(slot, w, h) {
    const canvas = scratch[slot] || (scratch[slot] = Surface.create(1, 1));
    if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); }
    const c = canvas.getContext('2d');
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.imageSmoothingQuality = 'high';
    c.clearRect(0, 0, canvas.width, canvas.height);
    return c;
  }
  function silhouette(slot, source, w, h, color) {
    const c = clean(slot, w, h);
    c.drawImage(source, 0, 0, w, h, 0, 0, w, h);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    return scratch[slot];
  }
  function applyTint(c, image, w, h, { color, strength, lift }) {
    const wash = (mode, alpha, fill) => { c.globalCompositeOperation = mode; c.globalAlpha = alpha; c.fillStyle = fill; c.fillRect(0, 0, w, h); };
    wash('color', strength, color);
    if (lift) wash('screen', lift, '#ffffff');
    c.globalCompositeOperation = 'destination-in'; c.globalAlpha = 1;
    c.drawImage(image, 0, 0, w, h);
  }

  function bake(name, height, tint) {
    const { scale } = Surface, image = Images.get(name);
    const w = Math.max(1, Math.round(((height * image.width) / image.height) * scale)), h = Math.max(1, Math.round(height * scale));
    const line = Math.max(1, 0.75 * scale), pad = Math.ceil(line) + 2;
    const body = clean(0, w, h);
    body.drawImage(image, 0, 0, w, h);
    if (tint) applyTint(body, image, w, h, TINTS[tint]);

    const canvas = Surface.create(w + pad * 2, h + pad * 2), c = canvas.getContext('2d');
    const dark = silhouette(1, scratch[0], w, h, KEYLINE);
    for (let i = 0; i < KEYLINE_STEPS; i++) {
      const a = (i / KEYLINE_STEPS) * TAU;
      c.drawImage(dark, 0, 0, w, h, pad + Math.cos(a) * line, pad + Math.sin(a) * line, w, h);
    }
    c.drawImage(scratch[0], 0, 0, w, h, pad, pad, w, h);

    const light = silhouette(2, scratch[0], w, h, TOP_LIGHT), l = light.getContext('2d');
    l.globalCompositeOperation = 'destination-out';
    l.drawImage(scratch[0], 0, 0, w, h, 0.3 * scale, 0.8 * scale, w, h);
    c.globalCompositeOperation = 'source-atop'; c.globalAlpha = 0.34;
    c.drawImage(light, 0, 0, w, h, pad, pad, w, h);

    // sizes in logical px: width/height of the picture, fullWidth/fullHeight including the keyline
    return { canvas, pad: pad / scale, width: w / scale, height: h / scale, fullWidth: canvas.width / scale, fullHeight: canvas.height / scale };
  }

  const TINT_IDS = Object.fromEntries(Object.keys(TINTS).map((name, i) => [name, i + 1]));
  const baked = Surface.cache(); // image name -> Map(size and tint -> sprite)
  function get(name, height, tint) {
    let sizes = baked.get(name);
    if (!sizes) baked.set(name, (sizes = new Map()));
    const id = Math.round(height * 4) * 8 + (tint ? TINT_IDS[tint] : 0);
    let sprite = sizes.get(id);
    if (!sprite) sizes.set(id, (sprite = bake(name, height, tint)));
    return sprite;
  }

  G.Sprites = {
    get,
    // draw with the feet at the origin, horizontally centred
    draw(c, name, height, tint) {
      const s = get(name, height, tint);
      c.drawImage(s.canvas, -s.width * 0.5 - s.pad, -s.height - s.pad, s.fullWidth, s.fullHeight);
      return s;
    },
    // how tall one frame is next to another from the same sheet
    ratio: (name, reference) => Images.get(name).height / Images.get(reference).height,
  };
})();
