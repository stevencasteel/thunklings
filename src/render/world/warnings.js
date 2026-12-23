// Everything that says "look out" or "look here": the king's reach, landing marks, aim lines, his cravings.
(function () {
  const G = window.G;
  const { Light, Drum, Paint, Game, GROUND } = G;
  const { TAU } = G.Maths;

  // danger on the ground is always the same mark: a red lip on the stone, exactly as wide as the trouble
  function dangerMark(c, x, halfWidth, k, t) {
    const from = Math.max(GROUND.left, x - halfWidth), to = Math.min(GROUND.right, x + halfWidth);
    c.save();
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    for (let q = from; q <= to; q += 3) c.lineTo(q, Drum.y(q) - 1);
    for (const [width, alpha] of [[4.6, 0.3], [1.8, 0.95]]) { c.lineWidth = width; c.strokeStyle = `rgba(255,70,52,${alpha * (0.35 + 0.65 * k)})`; c.stroke(); }
    const size = 4 + Math.min(4, halfWidth * 0.06), tip = Drum.y(x) - 6 - Math.abs(Math.sin(t * 9)) * 3;
    c.globalAlpha = 0.4 + 0.6 * k;
    c.fillStyle = '#ff4634'; c.strokeStyle = '#2a0818'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(x - size, tip - 1 - size); c.lineTo(x + size, tip - 1 - size); c.lineTo(x, tip); c.closePath();
    c.stroke(); c.fill();
    c.restore();
  }

  // Quiet until something leaves the ground, then the whole dome lights up: that is dinner range.
  const HAZE_STARTS = 0.45;
  const dome = { glow: 0, x: null, radius: 0 };
  Paint.reach = function (c, t, dt) {
    const { king, players, critters } = Game;
    if (Game.phase !== 'eat' || king.asleep || Game.state !== 'play') return;
    const danger = players.reduce((most, p) => Math.max(most, p.inReach && p.airborne ? 0.4 + 0.6 * p.aim : 0), 0);
    const foodInTheAir = critters.some((e) => e.state === 'air' && !e.dead), teaching = Game.lesson && Game.course === 0;
    dome.glow += (Math.max(0.24, danger, foodInTheAir ? 0.85 : 0, teaching ? 0.5 : 0) - dome.glow) * Math.min(1, dt * 9);
    const { x, y } = king.mouth;
    dome.x = dome.x === null || Math.abs(dome.x - x) > 120 ? x : dome.x + (x - dome.x) * 0.1;
    dome.radius = dome.radius ? dome.radius + (king.reach - dome.radius) * 0.1 : king.reach;

    const rgb = king.hangry || danger > 0.7 ? '255,96,72' : '255,220,170';
    const haze = c.createRadialGradient(dome.x, y, dome.radius * HAZE_STARTS, dome.x, y, dome.radius);
    haze.addColorStop(0, `rgba(${rgb},0)`);
    haze.addColorStop(1, `rgba(${rgb},${0.13 * dome.glow})`);
    c.save();
    c.beginPath(); c.rect(-20, -20, G.W + 40, GROUND.y + 24); c.clip();
    c.beginPath(); c.arc(dome.x, y, dome.radius, 0, TAU); c.arc(dome.x, y, dome.radius * HAZE_STARTS, 0, TAU, true); // a ring: the middle is clear
    c.fillStyle = haze; c.fill();
    c.beginPath(); c.arc(dome.x, y, dome.radius, 0, TAU);
    c.setLineDash([3.4, 5]); c.lineDashOffset = -t * 6; c.lineCap = 'round';
    c.lineWidth = 1.3 + 0.5 * dome.glow; c.strokeStyle = `rgba(${rgb},${0.12 + 0.62 * dome.glow})`; c.stroke();
    c.restore();
  };

  // where the king is about to land
  Paint.landingMark = function (c, king, t) {
    if (!king.leap) return;
    const x = king.leap.toX, flying = king.state === 'leap';
    if (flying) {
      const k = king.leapProgress;
      c.save();
      c.globalAlpha = 0.25 + 0.5 * k; c.fillStyle = '#12040e';
      c.beginPath(); c.ellipse(x, Drum.y(x) + 0.5, king.halfWidth * (0.5 + 0.7 * k), 3.4, 0, 0, TAU); c.fill();
      c.restore();
    }
    dangerMark(c, x, king.halfWidth + 4, flying ? 1 : king.windupProgress, t);
  };

  // aim lines, and marks under falling rocks
  Paint.threats = function (c, t) {
    for (const e of Game.critters) {
      if (!e.aim || e.dead) continue;
      const k = e.aim.k === undefined ? Math.min(1, e.t / 0.5) : e.aim.k;
      c.save();
      c.globalAlpha = 0.25 + 0.65 * k;
      c.setLineDash([3, 4]); c.lineDashOffset = -t * 40;
      c.lineWidth = 1.3; c.strokeStyle = '#ff5a44';
      c.beginPath(); c.moveTo(e.x, e.y - (e.type === 'bat' ? 0 : 6)); c.lineTo(e.aim.x, e.aim.y); c.stroke();
      c.restore();
    }
    for (const r of Game.rocks) dangerMark(c, r.x, 13, r.state === 'warn' ? r.t / r.warnTime : 1, t);
  };

  // critters the tongue is about to take
  Paint.appetizing = (c, e) => Light.glow(c, e.x, e.y - e.height / 2, 17, '255,214,140', 0.55);

  // a thought bubble with the critter he wants most
  Paint.craving = function (c, king, t) {
    if (!king.craving || Game.phase !== 'eat' || king.state === 'leap') return;
    const x = king.x - king.dir * king.height * 0.1, y = king.y - king.height * 1.18 - 15 + Math.sin(t * 2.2) * 1.2;
    c.fillStyle = 'rgba(255,248,236,0.94)'; c.strokeStyle = '#22112c'; c.lineWidth = 1.4;
    for (const [dx, dy, r] of [[king.dir * 7, 18, 1.7], [king.dir * 4, 14.5, 2.5], [0, 0, 12]]) { c.beginPath(); c.arc(x + dx, y + dy, r, 0, TAU); c.fill(); c.stroke(); }
    Paint.critterPortrait(c, king.craving, x, y + 6.5, 13);
  };
})();
