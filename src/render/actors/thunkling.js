// Thunklings, the king's aim closing in on them, and the hat that comes back when they don't.
(function () {
  const G = window.G;
  const { Images, Sprites, Light, Paint, Drum, Game } = G;
  const { TAU, clamp } = G.Maths;
  const HEIGHT = 25, SKIN_DEPTH = 7;
  const SHEETS = ['p1', 'p2'];
  const HAT_THIEVES = ['grub', 'mole', 'quill'];

  const frames = SHEETS.map((sheet) => Object.fromEntries(['run1', 'run2', 'run3', 'run4', 'idle1', 'idle2', 'jump', 'fall', 'dead'].map((f) => [f, `${sheet}/${f}`])));
  const heightOf = (index, frame) => HEIGHT * (frame === 'dead' ? 0.86 : Sprites.ratio(frames[index][frame], frames[index].idle1));
  const lean = (p) => clamp(p.vx / G.THUNKLING.run, -1, 1);
  const cheering = (p) => Game.state === 'won' && p.grounded;

  // which picture, and how to bend it
  function pose(p, t) {
    const o = { frame: 'idle1', rotation: 0, lift: 0, sx: p.stretchX, sy: p.stretchY };
    if (p.state === 'slam') { o.frame = 'jump'; o.rotation = Math.PI * clamp(p.t / 0.1, 0, 1); }
    else if (p.state === 'stuck') { o.frame = 'jump'; o.rotation = Math.PI; o.lift = SKIN_DEPTH; }
    else if (p.state === 'tumble') { o.frame = p.invulnerable > 0 ? 'dead' : 'fall'; o.rotation = p.rotation; } // fresh out of the king: X-eyed
    else if (p.state === 'caught' || p.state === 'grabbed') o.frame = 'fall';
    else if (cheering(p)) {
      const b = Math.abs(Math.sin(t * 5 + p.index * 1.3));
      o.frame = b > 0.25 ? 'jump' : 'idle2'; o.lift = -9 * b; o.sx *= 1.06 - 0.1 * b; o.sy *= 0.94 + 0.1 * b;
    }
    else if (!p.grounded) { o.frame = p.vy < 40 ? 'jump' : 'fall'; o.rotation = lean(p) * 0.12; }
    else if (p.bracing) { o.frame = 'idle2'; o.sx *= 1.18; o.sy *= 0.76; }
    else if (Math.abs(p.vx) > 14) {
      o.frame = 'run' + (1 + (Math.floor(p.stride / 9) % 4));
      o.lift = -Math.abs(Math.sin((p.stride / 18) * Math.PI)) * 1.4;
      o.rotation = lean(p) * 0.07;
    } else {
      const breath = Math.sin(t * 4 + p.index) * 0.018;
      o.frame = (t + p.index * 0.9) % 3.1 > 2.95 ? 'idle2' : 'idle1'; o.sx *= 1 - breath; o.sy *= 1 + breath;
    }
    return o;
  }

  Paint.thunkling = function (c, p, t) {
    if (p.out) return;
    const { frame, rotation, lift, sx, sy } = pose(p, t), h = heightOf(p.index, frame);
    c.save();
    c.translate(p.x, p.y + lift);
    if (p.invulnerable > 0 && p.state !== 'caught' && Math.floor(t * 16) % 2) c.globalAlpha = 0.45;
    if (rotation) { c.translate(0, -h * 0.5); c.rotate(rotation * (p.state === 'slam' ? p.facing : 1)); c.translate(0, h * 0.5); }
    c.scale(p.facing * sx, sy);
    if (p.state === 'stuck') c.rotate(Math.sin(t * 46) * 0.06); // legs waggling
    Sprites.draw(c, frames[p.index][frame], h);
    if (!p.index && cheering(p)) { c.translate(0.6, -h * 0.93); c.rotate(-0.06); Paint.crown(c, 13); }
    c.restore();
    if (p.bubble) {
      const r = 17 + Math.sin(t * 5) * 0.5;
      c.globalAlpha = 0.6;
      c.drawImage(Images.get('ui/bubble'), p.x - r, p.y - 12 - r, r * 2, r * 2);
      c.globalAlpha = 1;
    }
  };

  // a ring that closes on a thunkling who has been in the air too long
  Paint.aimRing = function (c, p, t) {
    const k = p.aim;
    if (k <= 0.06 || p.state === 'caught') return;
    c.save();
    c.translate(p.x, p.y - 11);
    c.rotate(t * 1.6);
    c.globalAlpha = Math.min(1, k * 1.6);
    c.lineCap = 'round';
    for (const [width, color] of [[3, '#1a0a1c'], [1.5, k > 0.6 ? '#ff4a3a' : '#ffe9c4']]) {
      c.lineWidth = width;
      c.strokeStyle = color;
      for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(0, 0, 25 - 11 * k, i * (TAU / 4) + 0.3, (i + 1) * (TAU / 4) - 0.3); c.stroke(); }
    }
    c.restore();
  };

  // before you dive: the ground lights up exactly as far as the wave would still toss a grub
  Paint.divePreview = function (c, p) {
    if (!p.airborne || p.state === 'tumble' || p.state === 'grabbed' || Game.state !== 'play') return;
    const diving = p.state === 'slam', reach = Drum.tossReach(p.powerFrom(diving ? p.diveFromY : p.y));
    if (reach < 6) return;
    const { left, right } = G.GROUND, rgb = G.TEAM_RGB[p.index], alpha = diving ? 0.85 : 0.5;
    c.strokeStyle = Paint.gradient(c, p.x - reach, 0, p.x + reach, 0, [[0, `rgba(${rgb},0)`], [0.5, `rgba(${rgb},${alpha})`], [1, `rgba(${rgb},0)`]]);
    c.lineWidth = 1.6;
    c.beginPath();
    for (let x = Math.max(left, p.x - reach), end = Math.min(right, p.x + reach); x <= end; x += 4) c.lineTo(x, Drum.y(x) - 1);
    c.stroke();
    const y = Drum.y(p.x) - 4;
    c.globalAlpha = alpha;
    c.fillStyle = `rgb(${rgb})`;
    c.beginPath(); c.moveTo(p.x - 3, y - 3); c.lineTo(p.x + 3, y - 3); c.lineTo(p.x, y); c.fill();
    c.globalAlpha = 1;
  };

  // ---------------------------------------------------------------- the last heart
  // Only the hat comes back out, and the first critter to wander past walks off with it.
  function hat(c, index, x, y, width, rotation) {
    const image = Images.get(`${SHEETS[index]}/hat`), h = (width * image.height) / image.width;
    c.save(); c.translate(x, y); c.rotate(rotation); c.drawImage(image, -width / 2, -h, width, h); c.restore();
  }
  const hats = new WeakMap(); // thunkling -> { x, thief }
  Paint.lastHat = function (c, p, t) {
    if (!hats.has(p)) hats.set(p, { x: p.x, thief: null });
    const mine = hats.get(p), age = t - p.outAt;
    if (age > 1.6 && !(mine.thief && !mine.thief.dead)) mine.thief = Game.critters.find((e) => !e.dead && e.state === 'walk' && HAT_THIEVES.includes(e.type) && Math.abs(e.x - mine.x) < 9);
    const e = mine.thief;
    if (e && !e.dead) { hat(c, p.index, e.x + e.dir * 2, e.y - e.height * 0.92, 15, Math.sin(t * 7) * 0.07); return; }
    const k = clamp(age / 0.75, 0, 1), landed = Math.max(0, age - 0.75);
    const x = p.x + (clamp(p.x + p.outDir * 62, 62, G.W - 62) - p.x) * k;
    const y = p.y + (Drum.y(x) + 1 - p.y) * k * k - Math.sin(Math.PI * k) * 34;
    mine.x = x;
    Light.shadow(c, x, y, 24);
    hat(c, p.index, x, y, 21, (1 - k) * -9 * p.outDir + 0.32 * Math.sin(landed * 13) * Math.exp(-landed * 3.2));
  };

  Paint.thunkling.bake = () => frames.forEach((set, index) => { for (const frame in set) Sprites.get(set[frame], heightOf(index, frame)); });
})();
