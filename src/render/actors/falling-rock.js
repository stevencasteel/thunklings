// A dripstone: lumpy sides, a few long flutes, light from the left. Three shapes, drawn once each.
(function () {
  const G = window.G;
  const { Surface, Paint } = G;
  const { createRandom } = G.Maths;
  const WIDTH = 30, HEIGHT = 62, SHAPES = 3, KNOBS = 9;
  const LIGHT = '214,204,244', DARK = '18,8,34';

  function smooth(c, points) {
    for (let i = 1; i < points.length; i++) {
      const [px, py] = points[i - 1], [x, y] = points[i];
      c.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
    }
  }
  const bake = Surface.bakeOnce((shape) => Surface.paint(WIDTH, HEIGHT, (c) => {
    const random = createRandom(shape * 91 + 7), left = [], right = [];
    const bulge = (u) => 11.5 * Math.pow(1 - u, 0.72) * (1 + 0.09 * Math.sin(u * 17 + shape * 2)) + 1.1;
    for (let i = 0; i <= KNOBS; i++) {
      const u = i / KNOBS, wobble = () => (random() - 0.5) * 1.6 * (1 - u);
      left.push([-bulge(u) + wobble(), u * 57]);
      right.push([bulge(u) + wobble(), u * 57]);
    }
    const upwards = right.slice().reverse();
    const outline = () => {
      c.beginPath(); c.moveTo(...left[0]);
      smooth(c, left);
      c.quadraticCurveTo(-0.6, 58.6, 0.6, 58.6);
      smooth(c, upwards);
      c.lineTo(right[0][0], 0); c.closePath();
    };
    c.translate(WIDTH / 2, 1);
    c.lineJoin = c.lineCap = 'round';
    outline();
    c.lineWidth = 2.2; c.strokeStyle = '#150a1e'; c.stroke();
    c.fillStyle = Paint.gradient(c, 0, 0, 0, 58, [[0, '#2f2749'], [0.5, '#5d5280'], [1, '#968ab6']]);
    c.fill();
    outline();
    c.clip();
    c.fillStyle = Paint.gradient(c, -11, 0, 11, 0, [[0, `rgba(${LIGHT},0.34)`], [0.35, `rgba(${LIGHT},0.06)`], [0.55, `rgba(${DARK},0.1)`], [1, `rgba(${DARK},0.6)`]]);
    c.fillRect(-15, 0, 30, 60);
    for (let i = 0; i < 4; i++) {
      const x = -6 + i * 4 + (random() - 0.5) * 2, top = random() * 10, bottom = 24 + random() * 22;
      for (const [dx, color, width] of [[0, `rgba(${DARK},0.42)`, 1.2], [-0.9, `rgba(${LIGHT},0.26)`, 0.7]]) {
        c.beginPath(); c.moveTo(x + dx, top); c.quadraticCurveTo(x * 0.9 + dx + 1, (top + bottom) / 2, x * 0.42 + dx, bottom);
        c.lineWidth = width; c.strokeStyle = color; c.stroke();
      }
    }
  }));

  Paint.fallingRock = function (c, r, t) {
    const rattle = r.state === 'warn' ? Math.sin(t * 60) * 1.2 * (r.t / r.warnTime) : 0;
    c.drawImage(bake(r.seed % SHAPES), r.x - 15 + rattle, r.y - 44, WIDTH, HEIGHT);
  };
})();
