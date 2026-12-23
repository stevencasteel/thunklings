// Gorgemaw: frame, squash, shivers, tint, and the crown that rides along.
(function () {
  const G = window.G;
  const { Sprites, Paint, Game } = G;
  const { TAU, clamp } = G.Maths;
  // where the crown sits on each frame: x and y as fractions of the picture (facing right), and its tilt
  const CROWN_SEATS = { walk1: [0.795, 0.205, 0.16], walk2: [0.775, 0.2, 0.16], walk3: [0.8, 0.205, 0.16], spit: [0.7, 0.066, -0.1], leap: [0.71, 0.135, 0.1] };
  const SHUT_EYES = [[0.745, 0.707, 0.056, 0.064, 0.12], [0.973, 0.65, 0.021, 0.042, 0.1]]; // x, y, radii, tilt

  function frameOf(k) {
    if (k.state === 'sleep') return 'dazed';
    if (k.tongue || k.state === 'burp' || k.spatLeft > 0) return 'spit';
    if (k.meal || k.state === 'leap' || k.state === 'full') return 'leap';
    if (k.state === 'walk') return 'walk' + (1 + (Math.floor(k.anim * 3.4) % 3));
    return 'walk1';
  }
  const tintOf = (k) => (k.frozen > 0 ? 'cold' : k.spiced > 0 ? 'spicy' : k.hangry ? 'rage' : undefined);

  // squash and stretch, and how hard he is shaking
  function pose(k, t) {
    let sx = k.stretchX, sy = k.stretchY, shake = 0;
    if (k.frozen > 0) shake = Math.sin(t * 70) * 0.7; else if (k.spiced > 0) shake = Math.sin(t * 60) * 1.1;
    if (k.state === 'windup') { // coiling
      const w = k.windupProgress;
      sy *= 1 - 0.24 * w; sx *= 1 + 0.17 * w; shake = Math.sin(t * 55) * w * 1.3;
    } else if (k.state === 'full') { // it's coming up
      const w = clamp(k.t / 0.9, 0, 1);
      sx *= 1 + 0.13 * w; sy *= 1 + 0.05 * w; shake = Math.sin(t * 64) * (0.4 + 1.8 * w);
    } else if (k.state === 'burp') { sx *= 1.03; shake = Math.sin(t * 50) * 1.5; }
    else if (k.state === 'sleep') { const b = Math.sin(t * 1.5) * 0.035; sy *= 1 + b; sx *= 1 - b * 0.5; }
    else if (k.meal) { const b = Math.sin(k.meal.t * 26) * 0.045; sx *= 1 + b; sy *= 1 - b; }
    else if (k.state === 'leap') { sy *= k.leapProgress < 0.5 ? 1.1 : 1.04; sx *= 0.94; }
    else { // breathing, and as wide as he is full
      const b = Math.sin(t * (k.hangry ? 6 : 2.4)) * 0.016;
      sy *= 1 + b; sx *= 1 - b; sx *= 0.97 + 0.07 * Game.belly;
    }
    return { sx, sy, shake };
  }

  function shutEyes(c, sprite) {
    for (const [u, v, ru, rv, tilt] of SHUT_EYES) {
      const x = (u - 0.5) * sprite.width, y = (v - 1) * sprite.height, rx = ru * sprite.width, ry = rv * sprite.height;
      c.beginPath(); c.ellipse(x, y, rx, ry, tilt, 0, TAU);
      c.fillStyle = Paint.gradient(c, 0, y - ry, 0, y + ry, [[0, '#5b5a34'], [1, '#77754a']]); c.fill();
      c.beginPath(); c.ellipse(x, y - ry * 0.1, rx * 0.92, ry * 0.5, tilt, Math.PI * 1.04, Math.PI * 1.96);
      c.lineCap = 'round'; c.lineWidth = Math.max(1, sprite.height * 0.016); c.strokeStyle = '#241424'; c.stroke();
    }
  }

  Paint.king = function (c, k, t) {
    const frame = frameOf(k), image = `king/${frame}`, { sx, sy, shake } = pose(k, t);
    const growing = k.shownHeight / k.height; // baked at the settled size, scaled while growing
    c.save();
    c.translate(k.x + shake, k.y + 1.5);
    if (k.state === 'leap') c.rotate((k.leap.toX > k.leap.fromX ? 1 : -1) * (k.leapProgress - 0.5) * 0.24);
    c.scale(k.dir * sx * growing, sy * growing);
    const sprite = Sprites.draw(c, image, k.height * Sprites.ratio(image, 'king/walk1'), tintOf(k));
    if (frame === 'dazed') shutEyes(c, sprite);
    const seat = CROWN_SEATS[frame];
    if (seat) {
      c.translate((seat[0] - 0.5) * sprite.width, (seat[1] - 1) * sprite.height);
      c.rotate(seat[2]);
      Paint.crown(c, k.height * 0.25);
    }
    c.restore();
  };
})();
