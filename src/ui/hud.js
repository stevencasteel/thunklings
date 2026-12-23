// The heads-up display: hearts, the king's belly, the score, and the gifts collected so far.
(function () {
  const G = window.G;
  const { Text, Icons, Images, Light, Paint, Game } = G;
  const { TAU, clamp } = G.Maths;
  const { INK } = Text;
  const BAR = { x: G.W / 2 - 74, y: 15, width: 158, height: 10 };
  const FILL = { plenty: [[0, '#fff0a8'], [0.5, '#ffbe3c'], [1, '#ee8420']], low: [[0, '#ffb09a'], [0.5, '#f2553e'], [1, '#b72a2e']] };
  const shown = { score: 0, belly: 0, pop: 0 }; // what the display says, always catching up with the truth

  function bar(c, grow, radius) {
    const { x, y, width, height } = BAR;
    c.beginPath();
    (c.roundRect || c.rect).call(c, x - grow, y - height / 2 - grow, width + grow * 2, height + grow * 2, radius);
  }
  function food(c, amount, low, t) { // sloshes a little
    const { x, y, width, height } = BAR, end = x + width * amount, slosh = Math.sin(t * 5) * 0.8;
    c.fillStyle = Paint.gradient(c, 0, y - height / 2, 0, y + height / 2, low ? FILL.low : FILL.plenty);
    c.beginPath(); c.moveTo(x, y - height); c.lineTo(end + slosh, y - height / 2);
    c.quadraticCurveTo(end - slosh * 2.4, y, end + slosh, y + height / 2); c.lineTo(x, y + height); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.32)';
    c.fillRect(x, y - height / 2 + 1.2, width * amount, 1.7);
  }
  function giftGoal(c, near, t) { // what a full belly is for
    const x = BAR.x + BAR.width + 1, { y } = BAR, r = 9 + (near ? Math.abs(Math.sin(t * 6)) * 1.6 : 0);
    if (near) Light.glow(c, x, y, 20, '150,240,255', 0.6);
    c.beginPath(); c.arc(x, y, r * 0.86, 0, TAU);
    c.fillStyle = '#1b4a5a'; c.fill();
    c.drawImage(Images.get('ui/bubble'), x - r, y - r, r * 2, r * 2);
    Paint.starPath(c, x, y + 0.4, 4.6, 5, 0.48);
    c.lineJoin = 'round'; c.lineWidth = 1.6; c.strokeStyle = INK; c.stroke();
    c.fillStyle = '#ffd35a'; c.fill();
  }
  function courseDots(c) {
    const count = G.COURSES.length;
    for (let i = 0; i < count; i++) {
      const now = i === Game.course;
      c.beginPath(); c.arc(G.W / 2 + (i - (count - 1) / 2) * 7, BAR.y + 12, now ? 2 : 1.4, 0, TAU);
      c.fillStyle = now ? '#fff6dc' : i < Game.course ? '#ffc64a' : 'rgba(164,147,196,0.45)'; c.fill();
    }
  }
  function belly(c, t) {
    const { hangry } = Game.king, { x, y, width, height } = BAR, { hungry } = G.KING;
    const amount = clamp(shown.belly, 0, 1), low = amount < hungry, eating = Game.phase === 'eat', near = !hangry && amount > 0.72 && eating;
    c.save();
    c.translate(hangry ? Math.sin(t * 40) * 0.8 : 0, 0);
    bar(c, 1.6, 7); c.fillStyle = INK; c.fill();
    bar(c, 0, 5); c.fillStyle = hangry ? '#4b1420' : '#33244a'; c.fill();
    c.save();
    c.clip();
    food(c, amount, low, t);
    if (hangry) { c.fillStyle = 'rgba(255,214,140,0.9)'; c.fillRect(x + width * hungry - 0.6, y - height / 2, 1.2, height); } // feed him to here to calm him
    c.restore();
    giftGoal(c, near, t);
    Icons.kingFace(c, x - 5, y, 11 + (low ? Math.abs(Math.sin(t * 7)) * 0.9 : 0), hangry || low ? 'open' : amount > 0.8 ? 'full' : 'calm');
    if (hangry) Text.draw(c, 'HANGRY!', x + width / 2 + 4, y, 8.5, 'red');
    else if (low && eating) Text.draw(c, 'HUNGRY\u2026', x + width * 0.62, y, 7.5, 'red', { alpha: 0.6 + 0.4 * Math.sin(t * 8) });
    else if (near) Text.draw(c, 'ALMOST FULL!', x + width * 0.44, y, 7.5, 'white', { alpha: 0.9 + 0.1 * Math.sin(t * 8) });
    if (!Game.seconds) courseDots(c);
    c.restore();
  }
  function hearts(c, t) {
    const count = Math.max(Game.playerCount === 1 ? G.HEARTS.solo : G.HEARTS.duo, Game.hearts);
    for (let i = 0; i < count; i++) Icons.heart(c, 15 + i * 13, 15, 11 + (Game.hearts === 1 && i === 0 ? Math.sin(t * 9) : 0), i < Game.hearts);
  }
  function collection(c) {
    let x = G.W - 13;
    c.globalAlpha = 0.9;
    for (const id in Game.gifts) for (let n = 0; n < Game.gifts[id]; n++, x -= 12) Icons.gift(c, id, x, 31, 9);
    c.globalAlpha = 1;
  }

  const Hud = (G.Hud = {
    // jump straight to the truth
    sync() { shown.score = Game.score; shown.belly = Game.belly; },
    update(dt) {
      const gap = Game.score - shown.score;
      shown.belly += (Game.belly - shown.belly) * Math.min(1, dt * 7);
      shown.score = Math.abs(gap) < 6 ? Game.score : shown.score + gap * Math.min(1, dt * 9);
      shown.pop = Math.max(0, shown.pop - dt * 4);
      if (gap > 30) shown.pop = Math.min(1, shown.pop + dt * 9);
    },
    draw(c, t) {
      belly(c, t);
      hearts(c, t);
      Text.draw(c, Text.number(Math.round(shown.score)), G.W - 10, 15, 13 + shown.pop * 2, 'white', { align: 'right' });
      collection(c);
    },
  });
  G.on('reset', () => { Hud.sync(); shown.belly = G.START_BELLY; });
})();
