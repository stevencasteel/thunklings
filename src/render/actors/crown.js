// The crown: stubby, gold, and drawn in vectors so it stays crisp on any head.
(function () {
  const G = window.G;
  const { Paint } = G;
  const { TAU } = G.Maths;
  const LINE = '#2b1210', SETTING = '#6e2c14';
  const OUTLINE = [[-0.5, 0], [-0.58, 0.82], [-0.27, 0.42], [0, 1], [0.27, 0.42], [0.58, 0.82], [0.5, 0]];
  const FAR_RIM = [[-0.5, 0.4], [-0.3, 0.78], [-0.13, 0.5], [0.13, 0.5], [0.3, 0.78], [0.5, 0.4]]; // seen through the gaps
  const BAND = [[-0.36, 'rgba(110,48,16,0.75)', 0.035], [-0.33, 'rgba(255,240,170,0.8)', 0.025]];
  const JEWELS = [[0, -0.1, 0.085, '#e8374f'], [-0.3, -0.13, 0.055, '#36c2b0'], [0.3, -0.13, 0.055, '#36c2b0']];

  function outline(c, w, h) {
    c.beginPath();
    for (const [x, y] of OUTLINE) c.lineTo(x * w, -y * h);
    c.quadraticCurveTo(0, h * 0.24, -w / 2, 0);
    c.closePath();
  }

  // origin at the centre of its base
  Paint.crown = function (c, w) {
    const h = w * 0.62;
    c.lineJoin = 'round';
    c.beginPath();
    for (const [x, y] of FAR_RIM) c.lineTo(x * w, -y * h);
    c.closePath();
    c.lineWidth = w * 0.09; c.strokeStyle = LINE; c.stroke();
    c.fillStyle = '#9c5a1c'; c.fill();

    outline(c, w, h);
    c.lineWidth = w * 0.115; c.strokeStyle = LINE; c.stroke();
    c.fillStyle = Paint.gradient(c, 0, -h, 0, h * 0.1, [[0, '#ffe07a'], [0.5, '#f2ad34'], [1, '#b8641a']]);
    c.fill();

    c.save();
    outline(c, w, h);
    c.clip();
    c.fillStyle = Paint.gradient(c, -w * 0.5, 0, w * 0.55, 0, [[0, 'rgba(255,246,196,0.55)'], [0.35, 'rgba(255,246,196,0)'], [0.6, 'rgba(110,40,20,0)'], [1, 'rgba(110,40,20,0.55)']]);
    c.fillRect(-w, -h, w * 2, h * 1.3);
    for (const [y, color, width] of BAND) {
      c.beginPath(); c.moveTo(-w * 0.6, h * y); c.quadraticCurveTo(0, h * (y + 0.24), w * 0.6, h * y);
      c.lineWidth = w * width; c.strokeStyle = color; c.stroke();
    }
    c.restore();

    for (const [x, y, r, color] of JEWELS) {
      c.beginPath(); c.ellipse(x * w, y * h, r * w, r * w * 1.1, 0, 0, TAU);
      c.fillStyle = color; c.fill();
      c.lineWidth = w * 0.03; c.strokeStyle = SETTING; c.stroke();
      c.beginPath(); c.arc((x - r * 0.3) * w, y * h - r * w * 0.35, r * w * 0.32, 0, TAU);
      c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
    }
  };
})();
