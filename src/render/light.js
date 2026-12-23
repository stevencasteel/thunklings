// Soft light: glows, contact shadows and puffs, each drawn from one small gradient sprite.
(function () {
  const G = window.G;
  const { Surface, Drum } = G;
  const SHADOW_FADES_AT = 130; // px above the ground
  const glows = {};

  // a disc that fades from innerRadius to its edge. stops: [offset, alpha]
  function softDisc(size, rgb, stops, innerRadius = 0) {
    const canvas = Surface.create(size, size), c = canvas.getContext('2d'), r = size / 2;
    const gradient = c.createRadialGradient(r, r, innerRadius, r, r, r);
    for (const [offset, alpha] of stops) gradient.addColorStop(offset, `rgba(${rgb},${alpha})`);
    c.fillStyle = gradient;
    c.fillRect(0, 0, size, size);
    return canvas;
  }
  const GLOW = [[0, 1], [0.35, 0.45], [0.7, 0.11], [1, 0]];
  let shadowSprite = null;
  function makeShadow() {
    shadowSprite = Surface.create(64, 32);
    const c = shadowSprite.getContext('2d'), gradient = c.createRadialGradient(32, 16, 0, 32, 16, 16);
    gradient.addColorStop(0, 'rgba(8,2,16,0.75)');
    gradient.addColorStop(1, 'rgba(8,2,16,0)');
    c.setTransform(2, 0, 0, 1, -32, 0);
    c.fillStyle = gradient;
    c.fillRect(0, 0, 64, 32);
    return shadowSprite;
  }

  G.Light = {
    softDisc,
    // added light. rgb is 'r,g,b'
    glow(c, x, y, rx, rgb, alpha, ry = rx) {
      if (alpha <= 0.01) return;
      const before = c.globalAlpha, mode = c.globalCompositeOperation;
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = before * Math.min(1, alpha);
      c.drawImage(glows[rgb] || (glows[rgb] = softDisc(64, rgb, GLOW)), x - rx, y - ry, rx * 2, ry * 2);
      c.globalAlpha = before;
      c.globalCompositeOperation = mode;
    },
    // contact shadow on the skin below (x, y): fades and spreads with height
    shadow(c, x, y, width) {
      const ground = Drum.y(x), height = ground - y;
      if (height > SHADOW_FADES_AT) return;
      const k = 1 - height / SHADOW_FADES_AT, w = width * (0.75 + 0.35 * (1 - k));
      c.globalAlpha = 0.75 * k;
      c.drawImage(shadowSprite || makeShadow(), x - w / 2, ground - 2.6, w, 6);
      c.globalAlpha = 1;
    },
  };
})();
