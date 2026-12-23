// Full screens and in-play guidance: loading, title, pause, the two endings, the tutorial and the gift table.
(function () {
  const G = window.G;
  const { Text, Icons, Images, Light, Paint, Game, Session, Records } = G;
  const { clamp, easeOut, easeOutBack } = G.Maths;
  const MIDDLE = G.W / 2, FOOTER = G.H - 9, NIGHT = '14,5,26';
  const touch = () => G.Input.prefersTouch;
  const throb = (t) => 1 + Math.sin(t * 6) * 0.025;

  function dim(c, alpha) { c.fillStyle = `rgba(${NIGHT},${alpha})`; c.fillRect(0, 0, G.W, G.H); }

  // ---------------------------------------------------------------- loading and title
  function loading(c) {
    c.fillStyle = '#12081f'; c.fillRect(0, 0, G.W, G.H);
    for (const [color, width] of [['#33244a', 120], ['#ffc64a', 120 * Images.progress]]) { c.fillStyle = color; c.fillRect(MIDDLE - 60, G.H / 2 - 2, width, 4); }
  }
  function playerChoice(c, t) {
    ['1 PLAYER', '2 PLAYERS'].forEach((text, i) => {
      const on = Session.selected === i, x = MIDDLE + (i ? 58 : -58);
      Text.draw(c, text, x, 103, on ? 15 : 12.5, on ? 'big' : 'dim', { zoom: on ? throb(t) : 1 });
      if (!on) return;
      const tip = x - 43 + Math.sin(t * 6) * 1.5;
      c.fillStyle = '#ffc64a'; c.strokeStyle = Text.INK; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(tip - 8, 98.5); c.lineTo(tip, 103); c.lineTo(tip - 8, 107.5); c.closePath(); c.stroke(); c.fill();
    });
  }
  function title(c, t) {
    const logo = Images.get('ui/logo'), width = 222;
    c.drawImage(logo, MIDDLE - width / 2, 6 + Math.sin(t * 1.7) * 1.6, width, (width * logo.height) / logo.width);
    Text.draw(c, 'Drum the ground.  Feed the king.  Stay off the menu.', MIDDLE, 82, 9.2, 'body');
    if (touch()) Text.draw(c, 'TAP TO PLAY', MIDDLE, 103, 15, 'big', { zoom: throb(t) }); // one screen, one pair of thumbs
    else playerChoice(c, t);
    if (Records.best) Text.draw(c, `BEST  ${Text.number(Records.best)}`, MIDDLE, 119, 8, 'gold');
    if (touch()) Text.draw(c, 'Drag left side to run   \u00b7   Tap right side to jump, tap again to dive', MIDDLE, FOOTER, 8, 'soft');
    else Text.draw(c, 'Move  A D  or  \u2190 \u2192      Jump / dive  W  or  SPACE  or  \u2191      Mute  M', MIDDLE, FOOTER, 7.6, 'soft');
  }

  // ---------------------------------------------------------------- pause
  const HOW_TO_TOUCH = [['Move', 'drag on the left side'], ['Jump', 'tap the right side'], ['Dive', 'tap again in the air'], ['Bounce', 'hold that tap as you land']];
  const HOW_TO_KEYS = [['Move', 'A D   or   \u2190 \u2192'], ['Jump', 'W, SPACE   or   \u2191'], ['Dive', 'jump again in the air, or S / \u2193'], ['Bounce', 'hold jump as you land a dive'], ['Brace', 'hold S / \u2193 on the ground']];
  function pause(c) {
    dim(c, 0.74);
    Text.draw(c, 'PAUSED', MIDDLE, 74, 30, 'big');
    (touch() ? HOW_TO_TOUCH : HOW_TO_KEYS).forEach(([what, how], i) => {
      Text.draw(c, what, MIDDLE - 14, 108 + i * 15, 10, 'white', { align: 'right' });
      Text.draw(c, how, MIDDLE + 2, 108 + i * 15, 9, 'body', { align: 'left' });
    });
    Text.draw(c, touch() ? 'Tap to keep drumming' : 'ESC or click to resume     M sound     Q quit to title', MIDDLE, 196, 9, 'gold');
  }

  // ---------------------------------------------------------------- endings: the words up top, the punchline on the drum below
  function statsRow(c, y) {
    const { eaten, bestMouthful, thunks, swallowed, time } = Game.stats;
    const clock = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
    [['EATEN', eaten], ['BEST MOUTHFUL', 'x' + bestMouthful], ['THUNKS', thunks], ['TIMES SWALLOWED', swallowed], ['TIME', clock]].forEach(([name, value], i) => {
      const x = MIDDLE + (i - 2) * 76, alpha = clamp((Game.phaseT - 0.5 - i * 0.12) * 4, 0, 1);
      Text.draw(c, value, x, y, 14, 'white', { alpha });
      Text.draw(c, name, x, y + 13, 6.6, 'soft', { alpha });
    });
  }
  function ending(c, t, { heading, style, dark, fadeIn, popIn, line, lineStyle, again }) {
    const k = easeOut(Game.phaseT / fadeIn), since = Game.phaseT - 0.7;
    c.fillStyle = Paint.gradient(c, 0, 0, 0, 170, [[0, `rgba(${NIGHT},${dark * k})`], [0.62, `rgba(${NIGHT},${dark * 0.8 * k})`], [1, `rgba(${NIGHT},0)`]]);
    c.fillRect(0, 0, G.W, 170);
    Text.draw(c, heading, MIDDLE, 26, 28, style, { alpha: k, zoom: 0.8 + 0.2 * easeOutBack(Game.phaseT / popIn) });
    Text.draw(c, Text.number(Game.score), MIDDLE, 53, 21, 'white', { alpha: k });
    Text.draw(c, line, MIDDLE, 70, 9.5, lineStyle, { alpha: k });
    statsRow(c, 89);
    if (since > 0) Text.draw(c, again, MIDDLE, FOOTER, 10, 'gold', { alpha: (0.55 + 0.45 * Math.sin(t * 5)) * Math.min(1, since * 3) });
    return k;
  }
  function gameOver(c, t) {
    const dish = Game.menu.name.toLowerCase(), newBest = Records.isNewBest;
    ending(c, t, {
      heading: 'STILL HUNGRY', style: 'red', dark: 0.86, fadeIn: 0.5, popIn: 0.4,
      line: newBest ? 'NEW BEST!' : Game.seconds ? `Endless: ${dish}` : `Course ${Game.course + 1} of ${G.COURSES.length}: ${dish}`, lineStyle: newBest ? 'teal' : 'body',
      again: touch() ? 'Tap to serve him again' : 'JUMP to serve him again     ESC for title',
    });
  }
  function won(c, t) {
    const k = ending(c, t, {
      heading: 'THE KING SLEEPS', style: 'big', dark: 0.78, fadeIn: 0.7, popIn: 0.5, line: `Rank: ${Game.rank}`, lineStyle: 'gold',
      again: touch() ? 'Tap for seconds (endless)' : 'JUMP for seconds (endless)     ESC for title',
    });
    if (!Records.isNewBest) return;
    c.save();
    c.translate(MIDDLE + 92, 50); c.rotate(-0.12);
    Text.draw(c, 'NEW BEST!', 0, 0, 10, 'teal', { alpha: k, zoom: 1 + 0.05 * Math.sin(t * 6) });
    c.restore();
  }
  function snore(c, t) {
    const { king } = Game;
    if (king.state !== 'sleep') return;
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.42 + i / 3) % 1;
      Text.draw(c, 'Z', king.x + king.dir * king.height * 0.5 + 10 + k * 26 + Math.sin(k * 7) * 4, king.y - king.height * 0.55 - k * 42, 8 + k * 9, 'ice', { alpha: Math.sin(k * Math.PI) });
    }
  }

  // ---------------------------------------------------------------- the whole tutorial: four lines, each gone once you have done it
  const LESSONS = [
    { lines: ['JUMP, then press it again in the air to DIVE', 'The ground is a drum. Thunk it with your head.'], touch: 'Tap to jump. Tap again in the air to dive.', after: 3.2 },
    { lines: ['Get a grub between you and the king', 'then thunk it into the air'] },
    { lines: ['He loved it. Fill his belly', 'and he\u2019ll burp you up a present'] },
    { lines: ['Anything in the air is dinner.', 'Even you.'], until: 4.2, punchline: true },
  ];
  function lesson(c) {
    if (!Game.lesson || Game.course > 0 || Game.phase !== 'eat' || Game.king.hangry) return;
    const { step, t } = Game.lesson, { lines, touch: touchLine, after = 0.3, until = Infinity, punchline } = LESSONS[step];
    const alpha = Math.min(1, (t - after) * 3) * Math.min(1, (until - t) * 2);
    if (t <= after || t >= until) return;
    Text.draw(c, (touch() && touchLine) || lines[0], MIDDLE, 52, 13, 'white', { alpha });
    Text.draw(c, lines[1], MIDDLE, 68, punchline ? 15 : 9, punchline ? 'red' : 'gold', { alpha });
  }

  // ---------------------------------------------------------------- the gift table
  let giftDim = 0;
  function gifts(c, t) {
    if (Game.phase !== 'gift' && Game.phase !== 'next') { giftDim = 0; return; }
    giftDim += ((Game.phase === 'gift' ? 0.42 : 0) - giftDim) * 0.08;
    dim(c, giftDim);
    for (const { id, x, y, toX, t: age, popped } of Game.giftTable.offers) {
      if (popped || !age) continue;
      const gift = G.GIFTS[id], size = easeOut(age / 0.7), r = 21 * size * (1 + Math.sin(t * 3 + toX) * 0.02), alpha = clamp((age - 0.55) * 4, 0, 1);
      Light.glow(c, x, y, r * 1.7, '150,240,255', 0.3);
      c.globalAlpha = 0.8;
      c.drawImage(Images.get('ui/bubble'), x - r, y - r, r * 2, r * 2);
      c.globalAlpha = 1;
      Icons.gift(c, id, x, y, 22 * size);
      Text.draw(c, gift.name, x, y - 38, 10.5, 'big', { alpha });
      Text.draw(c, gift.desc, x, y - 27.5, 6.6, 'body', { alpha });
    }
  }

  G.Screens = { loading, title, pause, gameOver, won, snore, lesson, gifts };
})();
