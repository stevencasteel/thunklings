// Vector odds and ends drawn in more than one place. Paint = functions that put one thing on screen.
(function () {
  const G = window.G;
  const { TAU } = G.Maths;

  G.Paint = {
    // stops: [offset, colour]
    gradient(c, x0, y0, x1, y1, stops) {
      const g = c.createLinearGradient(x0, y0, x1, y1);
      for (const [offset, color] of stops) g.addColorStop(offset, color);
      return g;
    },
    // leaves the path open for fill and stroke
    starPath(c, x, y, radius, points = 4, inner = 0.34, rotation = 0) {
      c.beginPath();
      for (let i = 0; i < points * 2; i++) {
        const a = rotation - Math.PI / 2 + (i * Math.PI) / points, r = i % 2 ? radius * inner : radius;
        c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      c.closePath();
    },
    // three little stars circling a dazed head
    dizzyStars(c, x, y, t, radius, size) {
      for (let i = 0; i < 3; i++) {
        const a = t * 5 + (i * TAU) / 3, depth = Math.sin(a);
        G.Paint.starPath(c, x + Math.cos(a) * radius, y + depth * radius * 0.28, (2 + depth * 0.4) * size, 5, 0.45, a);
        c.fillStyle = depth > -0.3 ? '#ffe27a' : '#c99a3a';
        c.fill();
      }
    },
  };
})();
