// Small pictures: hearts, gifts and the king's face.
(function () {
  const G = window.G;
  const { Images, Paint, Text } = G;
  const { TAU } = G.Maths;
  const { INK } = Text;
  const GLINT = 'rgba(255,255,255,0.85)';
  // [x, y, size] of the square around his face on each frame, as fractions of the picture's width and height
  const FACES = {
    calm: { image: 'king/walk1', crop: [0.52, 0.13, 0.46], back: '#38284e', rim: '#ffd36a' },
    full: { image: 'king/leap', crop: [0.44, 0.06, 0.52], back: '#38284e', rim: '#ffd36a' },
    open: { image: 'king/spit', crop: [0.5, 0.01, 0.5], back: '#5a1626', rim: '#ff7a5a' },
  };

  const Icons = (G.Icons = {
    heart(c, x, y, size, full = true) {
      c.save();
      c.translate(x, y); c.scale(size / 10, size / 10);
      c.beginPath(); c.moveTo(0, 4.6);
      c.bezierCurveTo(-6.2, 0.8, -5.8, -4.8, -2.8, -4.4); c.bezierCurveTo(-1.2, -4.2, -0.4, -3, 0, -2.1);
      c.bezierCurveTo(0.4, -3, 1.2, -4.2, 2.8, -4.4); c.bezierCurveTo(5.8, -4.8, 6.2, 0.8, 0, 4.6);
      c.closePath();
      c.lineJoin = 'round'; c.lineWidth = 2.6; c.strokeStyle = INK; c.stroke();
      c.fillStyle = full ? '#ff5476' : '#43325a'; c.fill();
      if (full) { c.fillStyle = GLINT; c.beginPath(); c.ellipse(-2.5, -2.4, 1.3, 0.8, -0.6, 0, TAU); c.fill(); }
      c.restore();
    },
    spring(c, x, y, size) {
      c.save();
      c.translate(x, y); c.scale(size / 20, size / 20);
      c.lineCap = c.lineJoin = 'round';
      c.beginPath(); c.moveTo(-7, 9);
      for (let i = 0; i < 4; i++) { c.lineTo(7, 6.4 - i * 3.6); c.lineTo(-7, 4.4 - i * 3.6); }
      for (const [width, color] of [[5, INK], [2.4, '#ffc24a']]) { c.lineWidth = width; c.strokeStyle = color; c.stroke(); }
      c.beginPath(); c.ellipse(0, -9, 9, 3.4, 0, 0, TAU);
      c.lineWidth = 2; c.strokeStyle = INK; c.fillStyle = '#9b94ac'; c.fill(); c.stroke();
      c.restore();
    },
    balloon(c, x, y, size) { // with a grub on it
      Paint.critterPortrait(c, 'grub', x, y + size * 0.5, size * 0.42);
      c.save();
      c.translate(x, y - size * 0.2); c.scale(size, size);
      c.lineCap = 'round';
      c.beginPath(); c.moveTo(0, 0.18); c.quadraticCurveTo(0.06, 0.28, 0, 0.36);
      c.lineWidth = 0.05; c.strokeStyle = '#fff1d8'; c.stroke();
      c.beginPath(); c.ellipse(0, -0.06, 0.24, 0.28, 0, 0, TAU);
      c.lineWidth = 0.1; c.strokeStyle = INK; c.stroke(); c.fillStyle = '#ff5476'; c.fill();
      c.beginPath(); c.ellipse(-0.08, -0.16, 0.05, 0.08, 0.5, 0, TAU); c.fillStyle = GLINT; c.fill();
      c.restore();
    },
    waves(c, x, y, size) { // one after another
      c.save();
      c.translate(x, y + size * 0.2); c.scale(size, size);
      c.lineCap = c.lineJoin = 'round';
      for (const [k, color] of [[1, '#54f0e0'], [0.56, '#ffbe54']]) {
        c.beginPath(); c.moveTo(-0.5, 0);
        c.quadraticCurveTo(-0.26 * k, 0, -0.15 * k, -0.3 * k); c.quadraticCurveTo(0, -0.72 * k, 0.15 * k, -0.3 * k); c.quadraticCurveTo(0.26 * k, 0, 0.5, 0);
        c.lineWidth = 0.22; c.strokeStyle = INK; c.stroke();
        c.lineWidth = 0.12; c.strokeStyle = color; c.stroke();
      }
      c.restore();
    },
    // drawn above, or painted art
    gift(c, id, x, y, size) {
      const { icon } = G.GIFTS[id];
      if (Icons[icon]) { Icons[icon](c, x, y, size); return; }
      const image = Images.get(icon), k = Math.min((size * 1.15) / image.width, size / image.height), w = image.width * k, h = image.height * k;
      c.drawImage(image, x - w / 2, y - h / 2, w, h);
    },
    // the belly meter's portrait. mood: calm | full | open
    kingFace(c, x, y, r, mood) {
      const { image: name, crop: [u, v, share], back, rim } = FACES[mood], image = Images.get(name), side = image.width * share;
      c.save();
      c.beginPath(); c.arc(x, y, r, 0, TAU);
      c.fillStyle = back; c.fill();
      c.clip();
      c.drawImage(image, image.width * u, image.height * v, side, side, x - r * 1.05, y - r * 1.05, r * 2.1, r * 2.1);
      c.restore();
      for (const [inset, width, color] of [[0, 1.7, INK], [0.9, 0.8, rim]]) { c.beginPath(); c.arc(x, y, r - inset, 0, TAU); c.lineWidth = width; c.strokeStyle = color; c.stroke(); }
    },
  });
})();
