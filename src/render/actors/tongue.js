// The tongue: rooted deep in his throat, thick at the root, thin at full stretch, with a fat wet tip.
(function () {
  const G = window.G;
  const { Paint } = G;
  const { TAU } = G.Maths;
  const LINE = '#2a0818', SEGMENT = 3;

  // points along it, sagging a little between catches. Each knows how far along it is.
  function trace(points) {
    const out = [];
    let length = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d / SEGMENT));
      const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2 + d * 0.07;
      for (let j = i === 1 ? 0 : 1; j <= n; j++) {
        const u = j / n, v = 1 - u;
        out.push({ x: v * v * a.x + 2 * v * u * midX + u * u * b.x, y: v * v * a.y + 2 * v * u * midY + u * u * b.y, at: length + d * u });
      }
      length += d;
    }
    return { line: out, length };
  }
  function stroke(c, line, color, dy, widthAt, from = 0) {
    c.lineCap = 'round';
    c.strokeStyle = color;
    for (let i = 1; i < line.length; i++) {
      const p = line[i - 1], q = line[i];
      if (p.at < from) continue;
      c.lineWidth = Math.max(0.4, widthAt(q.at));
      c.beginPath(); c.moveTo(p.x, p.y + dy); c.lineTo(q.x, q.y + dy); c.stroke();
    }
  }
  const disc = (c, color, x, y, r) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };

  Paint.tongue = function (c, king) {
    const { tongue, mouth } = king;
    if (!tongue) return;
    const w = 4.4 + king.level * 0.24, tip = w * 0.86, { x, y } = tongue;
    const root = { x: mouth.x - king.dir * king.height * 0.13, y: mouth.y + king.height * 0.045 };
    const { line, length } = trace([root, ...tongue.path, tongue]);
    const thin = Math.max(0.62, 1 - length / 520);
    const width = (at) => w * (thin + 0.75 * Math.exp(-at / 11) + 0.42 * Math.exp(-(length - at) / 6));

    stroke(c, line, LINE, 0, (at) => width(at) + 2.4);
    disc(c, LINE, x, y, tip + 1.2);
    stroke(c, line, '#b83a58', 0, width);
    disc(c, '#b83a58', x, y, tip);
    stroke(c, line, '#e4607c', -w * 0.1, (at) => width(at) * 0.72);
    disc(c, '#ee718b', x - 0.3, y - tip * 0.16, tip * 0.78);
    stroke(c, line, 'rgba(255,214,218,0.75)', -w * 0.27, (at) => width(at) * 0.17, 9);
    c.fillStyle = 'rgba(255,228,230,0.9)';
    c.beginPath(); c.ellipse(x - tip * 0.3, y - tip * 0.45, tip * 0.3, tip * 0.18, -0.5, 0, TAU); c.fill();

    // it comes out of the dark
    const throat = c.createRadialGradient(root.x, root.y, 0, root.x, root.y, w * 2.1);
    throat.addColorStop(0, 'rgba(60,14,34,0.95)'); throat.addColorStop(0.5, 'rgba(60,14,34,0.6)'); throat.addColorStop(1, 'rgba(60,14,34,0)');
    disc(c, throat, root.x, root.y, w * 2.1);
  };

  // a sticky loop around whatever it caught last
  const LOOP = [[5.4, LINE], [3.4, '#c8435f'], [2, '#ee718b']];
  Paint.tongueLoop = function (c, { tongue }) {
    const e = tongue && tongue.caught[tongue.caught.length - 1];
    if (!e) return;
    const h = e.isThunkling ? 22 : e.height, r = (e.isThunkling ? 17 : e.width) * 0.56;
    c.lineCap = 'round';
    c.beginPath(); c.ellipse(e.x, e.y - h * 0.5 - 1.4, r, h * 0.2, 0.18, Math.PI * 0.08, Math.PI * 0.92);
    for (const [width, color] of LOOP) { c.lineWidth = width; c.strokeStyle = color; c.stroke(); }
  };
})();
