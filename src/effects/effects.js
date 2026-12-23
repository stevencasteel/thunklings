// What the world does when something happens: the table below maps game events to dust, light and camera moves.
// Effects run on presentation time, so impacts stay alive through hit-stop.
(function () {
  const G = window.G;
  const { Particles, Camera, Light, Paint, Drum, Lists, Game, GROUND } = G;
  const { TAU, clamp } = G.Maths;
  const { between } = Particles;
  const PUFF_TIME = 0.6, MOTES = 26;
  const ICE = ['#cdf3ff', '#8fdcf4', '#ffffff'], ROCK = ['#a99cc0', '#77698f', '#55486c'], BUBBLE = '#dffcff';

  const rings = [], lights = [], puffs = [];
  const ring = (x, y, from, to, rgb, life, flat = 1) => rings.push({ x, y, from, to, rgb, life, flat, t: 0 });
  const light = (x, y, radius, rgb, alpha = 0.7, life = 0.28) => lights.push({ x, y, radius, rgb, alpha, life, t: 0 });

  // glowing spores that drift up through the cave, for ever
  const motes = Array.from({ length: MOTES }, (_, i) => ({
    x: between(0, G.W), y: between(10, 200), speed: between(2, 7), phase: between(0, 6), radius: between(1.6, 3.6), rgb: i % 3 ? '94,240,212' : '240,138,216',
  }));
  function drift(m, dt) {
    m.y -= m.speed * dt;
    m.x += Math.sin(Game.t * 0.6 + m.phase) * 4 * dt;
    if (m.y < 6) { m.y = 200; m.x = Particles.random() * G.W; }
  }

  // ---------------------------------------------------------------- what happens when
  const groundAt = (x) => Drum.y(clamp(x, GROUND.left, GROUND.right));
  const on = {
    reset() { rings.length = lights.length = puffs.length = 0; Particles.reset(); },

    thunk({ x, power, kind, owner, aftershock }) {
      const k = clamp(power / 18, 0, 1), y = Drum.y(x), king = kind === 'king';
      if (aftershock) { Particles.dust(x, y, 4, 40); return; }
      Particles.dust(x, y, 4 + 7 * k, 46 + 50 * k, 3.4 + 2 * k);
      Particles.chips(x, y - 2, 3 + 9 * k, 100 + 110 * k);
      light(x, y - 2, 24 + 34 * k, king ? '255,90,60' : owner ? G.TEAM_RGB[owner.index] : '196,176,255', 0.5 + 0.4 * k);
      Camera.bump(60 + 150 * k);
      Camera.shake(0.16 + 0.34 * k + (king ? 0.3 : 0));
    },
    clap({ x }) {
      const y = Drum.y(x);
      Particles.chips(x, y - 4, 12, 260);
      Particles.dust(x, y, 8, 40, 5);
      Particles.sparks(x, y - 6, 12, 260, '255,240,200', true);
      light(x, y - 8, 52, '255,236,190', 0.8, 0.3);
      Camera.shake(0.42);
    },
    iceBreak({ x, cells }) { Particles.chips(x, Drum.y(x) - 3, Math.min(14, 4 + cells), 170, ICE); },
    iceStop({ x }) { Particles.sparks(x, Drum.y(x) - 3, 5, 80, '200,242,255', true); },
    rockHit({ x, y }) { Particles.chips(x, y - 4, 14, 210, ROCK); Particles.dust(x, y, 7, 60, 5); Camera.shake(0.35); },

    // ---------------------------------------------------------------- thunklings
    jump({ player: p, boosted }) { if (!p.perch) Particles.dust(p.x, Drum.y(p.x), boosted ? 7 : 3, boosted ? 60 : 36, 3); },
    rebound({ player: p }) { Particles.dust(p.x, Drum.y(p.x), 3, 36, 3); },
    land({ player: p, impact }) { if (impact > 0.35) Particles.dust(p.x, p.y, 2 + 5 * impact, 40, 3); },
    bop({ player: p }) { Particles.stars(p.x, p.y - 6, 5, 110); Camera.shake(0.3); },
    'breakFree bubblePop'({ player: p }) { Particles.stars(p.x, p.y - 11, 8, 140, BUBBLE); Camera.shake(0.25); },
    kingBounce({ player: p }) { Particles.dust(p.x, p.y, 5, 50, 3); ring(p.x, p.y, 4, 24, '220,240,170', 0.26, 0.35); },
    snagPlayer({ player: p }) { Particles.stars(p.x, p.y - 11, 6, 120); Camera.shake(0.5); Camera.punchIn(0.05, p.x, p.y); },

    // ---------------------------------------------------------------- critters
    toss({ critter: e }) { Particles.dust(e.x, e.y, 2, 26, 3); },
    plop({ critter: e }) { Particles.dust(e.x, e.y, 3, 34, 3); },
    split({ critter: e }) { Particles.jelly(e.x, e.y - 8, 9); },
    snuff({ critter: e }) { puffs.push({ x: e.x, y: e.y, t: 0, life: PUFF_TIME }); Particles.dust(e.x, e.y - 6, 4, 30); },
    snag({ x, y }) { Particles.sparks(x, y, 5, 150, '255,240,220'); light(x, y, 20, '255,214,190', 0.6, 0.16); },

    // ---------------------------------------------------------------- the king
    gulp({ king, count }) {
      const { x, y } = king.mouth;
      Particles.crumbs(x, y, 4 + count * 3, king.dir);
      if (count < 3) return;
      Particles.stars(x, y, 3 + count * 2, 150);
      light(x, y, 40 + count * 7, '255,214,130', 0.7, 0.4);
      Camera.shake(0.2 + 0.05 * count);
      Camera.punchIn(0.02 + 0.012 * Math.min(count, 7), king.x, king.y - 30);
    },
    spat({ king }) { Particles.slime(king.mouth.x, king.mouth.y, 20, king.dir); Camera.shake(0.45); },
    spicy({ king }) { const { x, y } = king.mouth; Particles.flames(x, y, 26, king.dir); light(x, y, 60, '255,130,40', 0.8, 0.5); Camera.shake(0.5); },
    brainFreeze({ king }) { Particles.snowflakes(king.x, king.y, king.halfWidth, king.height, 14); },
    thaw({ king }) { Particles.chips(king.x, king.y - king.height * 0.5, 16, 200, ICE); },
    kingWindup({ king }) { Particles.dust(king.x, king.y, 6, 60, 4); },
    kingLand({ king, hangry }) {
      for (const side of [-1, 1]) Particles.dust(king.x + side * king.halfWidth * 0.8, groundAt(king.x + side * king.halfWidth), 8, 80, 6);
      Camera.shake(hangry ? 0.75 : 0.4);
    },
    hangry({ king }) { Camera.flash(0.35, '255,60,30'); Camera.shake(0.9); Camera.punchIn(0.07, king.x, king.y - 30); },

    // ---------------------------------------------------------------- the meal
    full({ king }) { Camera.shake(0.3); Camera.punchIn(0.06, king.x, king.y - 40); },
    burp({ king }) { Camera.shake(1); Camera.flash(0.16, '190,236,120'); Particles.burpCloud(king.mouth.x, king.mouth.y, 64, king.dir); },
    grow({ king }) { Particles.stars(king.x, king.y - king.height * 0.6, 16, 170); light(king.x, king.y - king.height * 0.5, 90, '255,226,150', 0.7, 0.6); },
    giftTaken({ offer }) { Particles.stars(offer.x, offer.y, 14, 170, BUBBLE); ring(offer.x, offer.y, 12, 40, '190,250,255', 0.35); },
    sleep({ king }) { Camera.shake(0.9); Particles.dust(king.x, king.y, 18, 130, 7); Camera.bump(220); },
  };
  for (const [names, react] of Object.entries(on)) G.on(names, react);

  // ---------------------------------------------------------------- update and draw
  const alive = (o) => o.t < o.life;
  function age(list, dt) {
    if (!list.length) return;
    for (const o of list) o.t += dt;
    Lists.keep(list, alive);
  }

  G.Effects = {
    get counts() { return { particles: Particles.count, rings: rings.length, lights: lights.length }; },
    update(dt) {
      Particles.update(dt);
      age(rings, dt); age(lights, dt); age(puffs, dt);
      for (const m of motes) drift(m, dt);
      Camera.update(dt);
      if (G.Cave.rage > 0.3 && Particles.random() < dt * 16) Particles.ember(GROUND.y + 20);
    },
    drawBack(c, t) { for (const m of motes) Light.glow(c, m.x, m.y, m.radius * 1.6, m.rgb, 0.3 + 0.25 * Math.sin(t * 1.7 + m.phase)); },
    // impact light goes behind the actors, so it silhouettes them instead of washing them out
    drawLights(c) {
      for (const l of lights) { const k = 1 - l.t / l.life; Light.glow(c, l.x, l.y, l.radius * (1.25 - 0.25 * k), l.rgb, l.alpha * k * k); }
    },
    drawFront(c) {
      Particles.draw(c);
      for (const p of puffs) Paint.puff(c, p.x, p.y, p.t / p.life);
      for (const r of rings) {
        if (!r.t) continue;
        const k = r.t / r.life, radius = r.from + (r.to - r.from) * (1 - (1 - k) * (1 - k));
        c.strokeStyle = `rgba(${r.rgb},${0.8 * (1 - k)})`; c.lineWidth = 2 * (1 - k * 0.7);
        c.beginPath(); c.ellipse(r.x, r.y, radius, radius * r.flat, 0, 0, TAU); c.stroke();
      }
      if (Camera.flashAlpha > 0.01) { c.fillStyle = `rgba(${Camera.flashRGB},${Camera.flashAlpha})`; c.fillRect(-12, -12, G.W + 24, G.H + 24); }
    },
  };
})();
