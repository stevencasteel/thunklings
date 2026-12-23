// Words that come and go: shouts that float off whatever caused them, one toast line, and the course banner.
(function () {
  const G = window.G;
  const { Text, Paint, Lists, Game, GROUND } = G;
  const { clamp, easeOut, easeOutBack } = G.Maths;
  const MOST_SHOUTS = 14, QUIET_BETWEEN_HINTS = 2.5;
  const shouts = [];
  let banner = null, toast = null;

  // look: life, rise (px), tilt, pop (springs in), bite (part of the current mouthful)
  function shout(x, y, text, size, style, look = {}) {
    shouts.push({ x, y, text, size, style, t: 0, life: 0.95, rise: 20, tilt: 0, pop: false, bite: false, ...look });
    if (shouts.length > MOST_SHOUTS) shouts.shift();
  }
  // look: life, size, y, sub (a second line), until (a phase it lasts through)
  function setToast(text, style, look) { toast = { text, style, t: 0, size: 11, y: null, sub: null, until: null, ...look }; }
  const overHead = (king, lift) => Math.max(46, king.y - king.height * 1.2 - lift);

  // ---------------------------------------------------------------- who says what
  G.on('reset', () => { shouts.length = 0; banner = toast = null; });
  G.on('course', ({ index, menu }) => { banner = { t: 0, life: 3.4, index, menu }; });
  G.on('hangry', () => { banner = null; setToast('HANGRY!', 'red', { life: 1.7, size: 26, y: 50, sub: 'Feed him before he feeds himself' }); });
  G.on('giftsOffered', () => setToast('A present! Jump into one to keep it', 'white', { life: Infinity, size: 13, y: 50, until: 'gift' }));
  G.on('giftTaken', ({ gift }) => setToast(gift.name + '!', 'teal', { life: 1.1, size: 17 }));
  G.on('mute', ({ muted }) => setToast(muted ? 'Sound off' : 'Sound on', 'white', { life: 1 }));

  G.on('gulp', ({ king, count, points, craved, calmed }) => {
    if (Game.state === 'title') return;
    const x = clamp(king.x, 60, G.W - 60), y = king.y - king.height * 1.2 - 12, feast = count >= 5;
    Lists.keep(shouts, (s) => !s.bite); // one mouthful at a time
    if (points > 0) shout(x, y, `+${Text.number(points)}`, 8 + Math.min(8, count * 1.4), count >= 3 ? 'big' : 'white', { life: 1.1, bite: true });
    if (count >= 2) shout(x + 6, y - 14 - count, `x${count}${count >= 7 ? ' BANQUET!' : feast ? ' FEAST!' : ''}`, 12 + Math.min(12, count * 1.8), feast ? 'red' : 'big', { life: 1.25, tilt: -0.06, pop: true, bite: true });
    if (craved) shout(x - 34, y - 2, 'YUM!', 11, 'green', { tilt: 0.1, pop: true, bite: true });
    if (calmed) setToast('Phew. He\u2019s calm. For now.', 'green', { life: 2.2 });
  });
  G.on('thunk', ({ x, power, kind, aftershock }) => {
    if (Game.state === 'play' && kind === 'thunk' && !aftershock && power > 16.5) shout(x, GROUND.y - 40, 'THUNK!', 15, 'big', { life: 0.6, rise: 8, pop: true, tilt: (x % 2 ? 1 : -1) * 0.08 });
  });
  G.on('clap', ({ x }) => shout(x, GROUND.y - 48, 'CLAP!', 14, 'teal', { life: 0.75, pop: true }));
  G.on('tooHeavy', ({ critter: e }) => { if (!shouts.some((s) => s.text === 'too heavy!')) shout(e.x, e.y - 24, 'too heavy!', 7.5, 'body', { life: 0.8, rise: 8 }); });
  G.on('snuff', ({ critter: e, by, points }) => { if (by && by.isThunkling) shout(e.x, e.y - 18, `+${points}`, 8, 'white'); });
  G.on('whiff', ({ player: p }) => shout(p.x, p.y - 34, 'phew!', 7.5, 'body', { life: 0.7, rise: 8 }));
  G.on('spat', ({ king, last }) => shout(king.mouth.x + king.dir * 22, king.mouth.y - 14, last ? 'PTOO!' : 'BLEH!', 15, 'green', { pop: true, tilt: -0.1 }));
  G.on('spicy', ({ king }) => shout(king.x, overHead(king, 34), 'HOT! HOT! HOT!', 13, 'red', { pop: true }));
  G.on('brainFreeze', ({ king }) => shout(king.x, overHead(king, 44), 'BRAIN FREEZE', 13, 'ice', { pop: true, life: 1.6, rise: 8 }));
  G.on('burp', ({ king }) => shout(clamp(king.mouth.x + king.dir * 40, 90, G.W - 90), king.mouth.y - 26, 'BUUURP!', 26, 'green', { pop: true, life: 1.4, rise: 12, tilt: -0.05 }));

  // a critter tossed too far from the king to be seen by him: say so, now and then
  const noticed = new WeakSet();
  let lastHint = -Infinity;
  function watchTosses() { for (const e of Game.critters) if (e.state === 'air' && Game.phase === 'eat' && !noticed.has(e) && Game.king.canReach(e)) noticed.add(e); }
  G.on('toss', ({ critter }) => noticed.delete(critter));
  G.on('plop', ({ critter: e }) => {
    if (Game.state !== 'play' || Game.phase !== 'eat' || Game.king.asleep || !e.tossedBy || !e.soft || noticed.has(e) || Game.t - lastHint < QUIET_BETWEEN_HINTS) return;
    lastHint = Game.t;
    shout(e.x, e.y - 20, 'out of reach!', 7.5, 'body', { life: 0.9, rise: 8 });
  });

  // ---------------------------------------------------------------- drawing
  function drawToast(c, { text, sub, style, size, t, life }, y) {
    const alpha = Math.min(1, t * 5, (life - t) * 4);
    Text.draw(c, text, G.W / 2, y, size, style, { alpha, zoom: 0.75 + 0.25 * easeOutBack(t / 0.25, 2.4) });
    if (sub) Text.draw(c, sub, G.W / 2, y + size * 0.5 + 9, 8, 'body', { alpha });
  }
  function drawBanner(c, { index, menu, t, life }, time) {
    const alpha = Math.min(1, t * 4, (life - t) * 3), x = G.W / 2, y = 58;
    const heading = index >= G.COURSES.length ? 'ENDLESS' : menu.finale ? 'FINAL COURSE' : `COURSE ${index + 1}`;
    Text.draw(c, heading, x, y - 18, 8.5, 'teal', { alpha });
    const width = Text.draw(c, menu.name, x, y, menu.name.length > 18 ? 20 : 24, menu.finale ? 'red' : 'big', { alpha, zoom: 0.7 + 0.3 * easeOutBack(t / 0.28, 2) });
    if (menu.debut) { // the new ingredient, hopping on either side
      c.globalAlpha = alpha;
      for (const side of [-1, 1]) {
        c.save();
        c.translate(x + side * (width / 2 + 20), y + 9 - Math.abs(Math.sin(time * 6)) * 5);
        c.scale(-side, 1);
        Paint.critterPortrait(c, menu.debut, 0, 0, 20);
        c.restore();
      }
      c.globalAlpha = 1;
    }
    if (index > 0) Text.draw(c, menu.tip, x, y + 19, 8.5, 'body', { alpha });
  }

  G.Messages = {
    get showsBanner() { return !!banner && Game.phase === 'eat'; },
    clear() { shouts.length = 0; banner = null; },
    update(dt) {
      watchTosses();
      for (const s of shouts) s.t += dt;
      Lists.keep(shouts, (s) => s.t < s.life);
      if (banner && (banner.t += dt) > banner.life) banner = null;
      if (toast && ((toast.t += dt) > toast.life || (toast.until && Game.phase !== toast.until))) toast = null;
    },
    drawShouts(c) {
      for (const s of shouts) {
        const k = s.t / s.life;
        c.save();
        c.translate(s.x, s.y - s.rise * easeOut(k));
        c.rotate(s.tilt);
        Text.draw(c, s.text, 0, 0, s.size, s.style, { alpha: Math.min(1, (1 - k) * 3.2), zoom: s.pop ? 0.5 + 0.5 * easeOutBack(s.t / 0.16, 3) : 1 });
        c.restore();
      }
    },
    drawBanner(c, t) { drawBanner(c, banner, t); },
    drawToast(c) { if (toast) drawToast(c, toast, toast.y || (banner ? 104 : 60)); },
  };
})();
