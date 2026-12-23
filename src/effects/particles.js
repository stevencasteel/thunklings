// Particles: small, physical and few. The ground itself is the big effect.
(function () {
  const G = window.G;
  const { Light, Paint, Drum, Lists } = G;
  const { TAU, createRandom } = G.Maths;
  const MOST = 420, SEED = 9;
  const STONE = ['#8f8160', '#6f6449', '#a99a72', '#8a7c5c', '#6f6449', '#5f7f34'];
  const SPLINTER = [-1.25, 0.1, -0.2, -0.85, 1.1, -0.35, 0.45, 0.8]; // lopsided, so broken stone never reads as confetti
  let random = createRandom(SEED);
  const between = (a, b) => a + (b - a) * random();

  const particles = [];
  function add(kind, x, y, vx, vy, look) {
    if (particles.length < MOST) particles.push({ kind, x, y, vx, vy, life: 1, t: 0, size: 0, color: null, gravity: 0, drag: 0, rotation: 0, spin: 0, ...look });
  }

  // ---------------------------------------------------------------- drawing. k runs 0..1 over a particle's life
  let dust = null, gas = null;
  const DUST = [[0, 0.8], [0.6, 0.4], [1, 0]];
  const cloud = (sprite) => (c, q, k) => {
    const r = q.size * (0.7 + 1.1 * k);
    c.globalAlpha = (1 - k) * 0.72;
    c.drawImage(sprite(), q.x - r, q.y - r, r * 2, r * 2);
  };
  const DRAW = {
    dust: cloud(() => dust || (dust = Light.softDisc(32, '206,194,214', DUST, 2))),
    gas: cloud(() => gas || (gas = Light.softDisc(32, '190,224,120', DUST, 2))),
    chip(c, q, k) {
      const cos = Math.cos(q.rotation) * q.size, sin = Math.sin(q.rotation) * q.size;
      c.globalAlpha = Math.min(1, (1 - k) * 3);
      c.fillStyle = q.color;
      c.beginPath();
      for (let i = 0; i < 8; i += 2) c.lineTo(q.x + SPLINTER[i] * cos - SPLINTER[i + 1] * sin, q.y + SPLINTER[i] * sin + SPLINTER[i + 1] * cos);
      c.fill();
    },
    drop(c, q, k) {
      c.globalAlpha = Math.min(1, (1 - k) * 3);
      c.fillStyle = q.color;
      c.beginPath(); c.arc(q.x, q.y, q.size, 0, TAU); c.fill();
    },
    spark(c, q, k) {
      c.globalAlpha = 1 - k;
      c.strokeStyle = q.color; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * 0.035, q.y - q.vy * 0.035); c.stroke();
    },
    star(c, q, k) {
      c.globalAlpha = Math.min(1, (1 - k) * 2);
      c.fillStyle = q.color;
      Paint.starPath(c, q.x, q.y, q.size * (1 - k * 0.6), 4, 0.32, q.rotation);
      c.fill();
    },
    fire(c, q, k) { c.globalAlpha = 1; Light.glow(c, q.x, q.y, q.size * (1.6 - k), k < 0.4 ? '255,220,120' : '255,110,40', 1 - k); },
    ember(c, q, k) { c.globalAlpha = 1; Light.glow(c, q.x, q.y, q.size, '255,120,60', Math.sin(k * Math.PI) * 0.9); },
  };

  function move(q, dt) {
    const slow = Math.exp(-q.drag * dt);
    q.t += dt;
    q.vx *= slow;
    q.vy = (q.vy + q.gravity * dt) * slow;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.rotation += q.spin * dt;
    if (q.kind !== 'chip' || q.vy <= 0) return;
    const ground = Drum.y(q.x); // stone chips bounce
    if (q.y > ground && q.y < ground + 8) { q.y = ground; q.vy *= -0.38; q.vx *= 0.6; q.spin *= 0.5; }
  }

  G.Particles = {
    between,
    random: () => random(),
    get count() { return particles.length; },
    reset() { particles.length = 0; random = createRandom(SEED); },
    // drop particles of one kind (tools/promo.js tidies a staged shot with this)
    clear(kind) { Lists.keep(particles, (q) => q.kind !== kind); },
    update(dt) {
      for (const q of particles) move(q, dt);
      Lists.keep(particles, (q) => q.t < q.life);
    },
    draw(c) {
      for (const q of particles) DRAW[q.kind](c, q, q.t / q.life);
      c.globalAlpha = 1;
    },

    // ---------------------------------------------------------------- bursts, all from (x, y)
    dust(x, y, count, speed = 40, size = 4) {
      for (let i = 0; i < count; i++) add('dust', x + between(-4, 4), y + between(-2, 1), between(-speed, speed), between(-speed * 0.55, 0), { drag: 3.6, size: between(size * 0.6, size * 1.3), life: between(0.32, 0.7) });
    },
    chips(x, y, count, speed = 120, colors = STONE) {
      for (let i = 0; i < count; i++) {
        const a = -Math.PI / 2 + between(-1.05, 1.05), v = between(speed * 0.4, speed);
        add('chip', x, y, Math.cos(a) * v, Math.sin(a) * v, { gravity: 460, size: between(0.8, 2.1), rotation: between(0, 6), spin: between(-12, 12), color: colors[(random() * colors.length) | 0], life: between(0.55, 1) });
      }
    },
    crumbs(x, y, count, dir) {
      const colors = ['#d8c06a', '#a7b84a', '#e8dcb0'];
      for (let i = 0; i < count; i++) add('chip', x, y, dir * between(10, 120), between(-120, 10), { gravity: 420, size: between(0.8, 1.9), rotation: between(0, 6), spin: between(-9, 9), color: colors[i % 3], life: between(0.4, 0.8) });
    },
    sparks(x, y, count, speed, rgb, upwards = false) {
      for (let i = 0; i < count; i++) {
        const a = upwards ? -Math.PI / 2 + between(-0.9, 0.9) : between(0, TAU), v = between(speed * 0.5, speed);
        add('spark', x + Math.cos(a) * 8, y + Math.sin(a) * 8, Math.cos(a) * v, Math.sin(a) * v, { drag: 5, color: `rgb(${rgb})`, life: between(0.16, 0.34) });
      }
    },
    stars(x, y, count, speed, color = '#fff1b8') {
      for (let i = 0; i < count; i++) {
        const a = between(0, TAU), v = between(speed * 0.4, speed), r = between(6, 13);
        add('star', x + Math.cos(a) * r, y + Math.sin(a) * r, Math.cos(a) * v, Math.sin(a) * v, { drag: 3, size: between(2, 4), spin: between(-4, 4), color, life: between(0.35, 0.75) });
      }
    },
    snowflakes(x, y, halfWidth, height, count) {
      for (let i = 0; i < count; i++) add('star', x + between(-halfWidth, halfWidth), y - between(4, height), between(-14, 14), between(-24, 4), { size: between(1.6, 3.4), spin: between(-3, 3), color: '#d8f6ff', life: between(0.6, 1.3) });
    },
    jelly(x, y, count) {
      const colors = ['#ff9ad0', '#e8609f', '#ffd4ea'];
      for (let i = 0; i < count; i++) add('drop', x, y, between(-110, 110), between(-150, -20), { gravity: 420, size: between(1.2, 2.6), color: colors[i % 3], life: between(0.4, 0.7) });
    },
    slime(x, y, count, dir) {
      const colors = ['#b8e07a', '#8cc24e', '#dff5a8'];
      for (let i = 0; i < count; i++) add('drop', x, y, dir * between(40, 260), between(-150, 30), { gravity: 460, size: between(1.2, 3.2), color: colors[i % 3], life: between(0.5, 1) });
    },
    flames(x, y, count, dir) {
      for (let i = 0; i < count; i++) add('fire', x, y, dir * between(40, 200), between(-60, 20), { drag: 2, size: between(3, 7), life: between(0.3, 0.7) });
    },
    burpCloud(x, y, count, dir) {
      for (let i = 0; i < count; i++) add('gas', x, y, dir * between(60, 620), between(-250, 90) * (0.4 + random()), { drag: 2.4, size: between(5, 15), life: between(0.7, 1.5) });
    },
    ember(y) { add('ember', between(0, G.W), y, between(-10, 10), between(-70, -30), { size: between(1.4, 3), life: between(1.2, 2.6) }); },
  };
})();
