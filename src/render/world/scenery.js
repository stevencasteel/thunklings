// The furniture: two mossy perches on their vines, and the hollow logs the critters walk out of.
(function () {
  const G = window.G;
  const { Surface, Images, Sprites, Drum, Perches, Paint, Game, GROUND } = G;
  const { TAU } = G.Maths;
  const VINE = '93,122,52', RIM = '23,11,32', LEAF = '#7da544';
  const MOSS = 3.6; // how far the moss rises above the standing line
  const TITLE_FADE = [112, 138]; // on the title the vines fade out before they reach the words
  const LOG_WIDTH = 68;

  const perchArt = Surface.bakeOnce((width) => Surface.paint(width + 8, 25, (c) => {
    const image = Images.get('world/ledge'), h = 17;
    c.translate(4, 3);
    c.beginPath();
    if (c.roundRect) c.roundRect(0, 1.5, width, h - 1, [3, 3, 7, 7]); else c.rect(0, 1.5, width, h);
    c.rect(-2, -3, width + 4, 7);
    c.clip();
    c.drawImage(image, -31, 0, (h * image.width) / image.height, h);
  }));

  const vineColor = (c, rgb, fades) => (fades ? Paint.gradient(c, 0, TITLE_FADE[0], 0, TITLE_FADE[1], [[0, `rgba(${rgb},0)`], [1, `rgba(${rgb},1)`]]) : `rgb(${rgb})`);
  function vine(c, x, y, side, sway, strokes, highestLeaf) {
    const topX = x + side * 9;
    c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y + 1); c.bezierCurveTo(x - side * 2 + sway, y - 45, topX + sway * 2, y - 90, topX, -14);
    for (const [width, color] of strokes) { c.lineWidth = width; c.strokeStyle = color; c.stroke(); }
    c.fillStyle = LEAF;
    for (let i = 1; i < 6; i++) {
      const k = i / 6, leafY = y - 160 * k, leafSide = i % 2 ? 1 : -1;
      if (leafY < highestLeaf) break;
      c.beginPath(); c.ellipse(x + (topX - x) * k * k + sway * k + leafSide * 2, leafY, 2.4, 1.1, leafSide * 0.6, 0, TAU); c.fill();
    }
  }

  Paint.perches = function (c, t) {
    const fades = Game.state === 'title', highestLeaf = fades ? TITLE_FADE[0] : -20;
    const strokes = [[2.6, vineColor(c, RIM, fades)], [1.3, vineColor(c, VINE, fades)]];
    for (const perch of Perches) {
      const sway = Math.sin(t * 0.9 + perch.x) * 0.8;
      for (const side of [-1, 1]) vine(c, perch.x + side * (perch.width / 2 - 6), perch.y, side, sway, strokes, highestLeaf);
      c.drawImage(perchArt(perch.width), perch.x - perch.width / 2 - 4, perch.y - MOSS - 3, perch.width + 8, 25);
    }
  };

  Paint.logs = function (c) {
    const image = Images.get('world/log'), h = (LOG_WIDTH * image.height) / image.width, { canvas } = Sprites.get('world/log', h);
    for (const [x, edge, facing] of [[-20, GROUND.left, 1], [G.W + 20, GROUND.right, -1]]) {
      c.save();
      c.translate(x, Drum.y(edge + facing * 6) + 13);
      c.scale(facing, 1);
      c.drawImage(canvas, 0, -h - 1, LOG_WIDTH + 2, h + 2);
      c.restore();
    }
  };
})();
