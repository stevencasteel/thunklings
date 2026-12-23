// Text: fonts, styles, and labels that are rendered once (glossy fill, outline, extruded shadow) and then just drawn.
(function () {
  const G = window.G;
  const { Surface, Paint } = G;
  const { clamp } = G.Maths;
  const INK = '#1c0b26';
  const MOST_LABELS = 700;

  // Bundled OFL fonts (assets/fonts). Offline or blocked, the canvas falls back to system fonts.
  const DISPLAY = { stack: '"Lilita One", "Trebuchet MS", "Arial Black", sans-serif', outline: [0.55, 0.085], shadow: [0.35, 0.06] };
  const BODY = { stack: '"Nunito", "Trebuchet MS", "Segoe UI", sans-serif', outline: [0.55, 0.06], shadow: [0.6, 0] };
  const FONT_FILES = [[DISPLAY, 'Lilita One', 'lilita-one', '400'], [BODY, 'Nunito', 'nunito-800', '800'], [BODY, 'Nunito', 'nunito-900', '900']];

  const STYLES = {
    big: { font: DISPLAY, fill: ['#fff3bd', '#ffc64a', '#f28522'], outline: INK, shine: true },
    white: { font: DISPLAY, fill: ['#ffffff', '#efe6ff'], outline: INK },
    dim: { font: DISPLAY, fill: ['#a493c4'], outline: INK },
    teal: { font: DISPLAY, fill: ['#e6fffa', '#6eeadb', '#25b3a6'], outline: INK, shine: true },
    red: { font: DISPLAY, fill: ['#ffe3c4', '#ff7a4c', '#dc2f3c'], outline: '#2b0814', shine: true },
    ice: { font: DISPLAY, fill: ['#ffffff', '#a9ecff'], outline: '#0c2338' },
    green: { font: DISPLAY, fill: ['#f6ffd4', '#b9e86a', '#6fae32'], outline: '#17240c' },
    body: { font: BODY, weight: 800, fill: ['#f4ecff'], outline: INK },
    soft: { font: BODY, weight: 800, fill: ['#c4b4e0'], outline: INK },
    gold: { font: BODY, weight: 900, fill: ['#ffd98a'], outline: INK },
  };

  const labels = Surface.cache(), capHeights = new Map(); // both empty themselves when a font arrives
  const measure = Surface.create(1, 1).getContext('2d');
  for (const [font, family, file, weight] of typeof FontFace === 'undefined' || !document.fonts ? [] : FONT_FILES) {
    const face = new FontFace(family, `url("assets/fonts/${file}.woff2") format("woff2")`, { weight, style: 'normal' });
    document.fonts.add(face);
    face.load().then(() => { font.loaded = true; labels.clear(); capHeights.clear(); }, () => {});
  }
  const cssFont = ({ font, weight }, size) => `${weight || (font.loaded ? 400 : 900)} ${size}px ${font.stack}`;

  // height of the capitals as a share of the font size
  function capHeight(style) {
    if (!capHeights.has(style)) {
      measure.font = cssFont(style, 100);
      capHeights.set(style, clamp((measure.measureText('H').actualBoundingBoxAscent || 70) / 100, 0.6, 0.8));
    }
    return capHeights.get(style);
  }

  function render(str, size, style) {
    const { font, outline } = style, { scale } = Surface, cssText = cssFont(style, size);
    measure.font = cssText;
    const textWidth = measure.measureText(str).width, caps = capHeight(style) * size;
    const line = font.outline[0] + size * font.outline[1], drop = font.shadow[0] + size * font.shadow[1];
    const pad = Math.ceil(line + 1), baseline = pad + size * 1.02;
    const canvas = Surface.create((textWidth + pad * 2) * scale, (size * 1.32 + drop + pad * 2) * scale), c = canvas.getContext('2d');
    c.scale(scale, scale);
    c.font = cssText; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.lineJoin = 'round'; c.miterLimit = 2; c.lineWidth = line * 2;
    c.fillStyle = c.strokeStyle = outline;
    c.strokeText(str, pad, baseline + drop); c.fillText(str, pad, baseline + drop); // the extrusion
    c.strokeText(str, pad, baseline);
    const { fill } = style;
    c.fillStyle = fill.length > 1 ? Paint.gradient(c, 0, baseline - caps, 0, baseline, fill.map((color, i) => [i / (fill.length - 1), color])) : fill[0];
    c.fillText(str, pad, baseline);
    if (style.shine) {
      c.beginPath(); c.rect(0, 0, textWidth + pad * 2, baseline - caps * 0.6); c.clip();
      c.globalAlpha = 0.38; c.fillStyle = '#fff'; c.fillText(str, pad, baseline);
    }
    return { canvas, width: canvas.width / scale, height: canvas.height / scale, textWidth, pad, middle: baseline - caps / 2 };
  }

  // least recently used labels make way for new ones
  function label(str, size, style) {
    const key = `${str}\u0001${size}\u0001${style}`;
    let entry = labels.get(key);
    if (entry) labels.delete(key); else entry = render(str, size, STYLES[style]);
    labels.set(key, entry);
    if (labels.size > MOST_LABELS) labels.delete(labels.keys().next().value);
    return entry;
  }

  G.Text = {
    INK,
    number: (n) => n.toLocaleString('en-US'),
    // y is the vertical centre of the capitals; zoom scales about the anchor. Returns the drawn width.
    draw(c, str, x, y, size, style, { align = 'center', alpha = 1, zoom = 1 } = {}) {
      const { canvas, width, height, textWidth, pad, middle } = label(String(str), size, style), w = textWidth * zoom;
      if (alpha <= 0.004) return w;
      const { scale } = Surface, left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
      const dx = Math.round((left - pad * zoom) * scale) / scale, dy = Math.round((y - middle * zoom) * scale) / scale; // whole device pixels
      const before = c.globalAlpha;
      c.globalAlpha = before * Math.min(alpha, 1);
      c.drawImage(canvas, dx, dy, width * zoom, height * zoom);
      c.globalAlpha = before;
      return w;
    },
  };
})();
