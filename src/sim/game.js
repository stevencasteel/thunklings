// A run, start to finish: courses, the belly, scoring and the state machine that ties the actors together.
//   state: title (attract mode plays itself) | play | over | won
//   phase (while playing): eat -> full -> burp -> gift -> next -> eat ... -> end, or lost
//
// The simulation knows nothing about pictures, sound or devices. It says what happened with G.emit,
// and reads controls through readInput, which the app layer supplies.
(function () {
  const G = window.G;
  const { GROUND, Drum, Perches, Lists, Records } = G;
  const { clamp } = G.Maths;
  const HANDS_OFF = Object.freeze({ left: false, right: false, down: false, downPressed: false, jump: false, jumpPressed: false });
  const ATTRACT_MENU = { name: '', pool: { grub: 3, blob: 2, mole: 1 }, goal: 60, drain: 0, crowd: 6, every: 1.2 };
  const LAST_COURSE = G.COURSES.length - 1;
  const SLOW_MOTION = 0.45, MAX_ROCKS = 4;

  const Game = {
    state: 'title', phase: 'eat', t: 0, phaseT: 0, courseT: 0,
    playerCount: 1, players: [], critters: [], rocks: [], king: null,
    kitchen: new G.Kitchen(), giftTable: new G.GiftTable(),
    course: 0, seconds: 0, menu: G.COURSES[0], // seconds: how many times he has asked for more after the last course
    belly: G.START_BELLY, hearts: 0, score: 0, gifts: {}, stats: {},
    lesson: null,                      // { step, t }: how far through the tutorial, null when nobody needs it
    hitStop: 0, slowMotion: 0,
    autopilot: false,                  // the AI plays the thunklings
    readInput: (index) => HANDS_OFF,

    get learning() { return !!this.lesson && this.lesson.step < 3; },
    get rank() { return (G.RANKS.find(([, score]) => this.score >= score) || G.RANKS[G.RANKS.length - 1])[0]; },
    giftLevel(id) { return this.gifts[id] || 0; },

    // ---------------------------------------------------------------- starting and ending a run
    reset(playerCount) {
      Drum.reset();
      this.playerCount = playerCount;
      this.players = Array.from({ length: playerCount }, (_, i) => new G.Thunkling(i, i ? 300 : 132));
      this.king = new G.King();
      this.critters = []; this.rocks = []; this.gifts = {}; this.giftTable.clear();
      this.score = this.seconds = this.hitStop = this.slowMotion = 0;
      this.stats = { thunks: 0, eaten: 0, bestMouthful: 0, swallowed: 0, rampages: 0, time: 0 };
      Records.isNewBest = false;
      G.emit('reset');
    },
    toTitle() {
      this.reset(1);
      this.state = 'title';
      this.setPhase('eat');
      this.course = 1; this.courseT = 0; this.menu = ATTRACT_MENU; this.belly = 0.6; this.hearts = 9; this.lesson = null;
      this.king.level = 4;
      this.king.shownHeight = this.king.height;
      this.kitchen.open(0.2);
      G.emit('title');
    },
    newRun(playerCount) {
      this.reset(playerCount);
      this.state = 'play';
      this.hearts = playerCount === 1 ? G.HEARTS.solo : G.HEARTS.duo;
      this.lesson = { step: 0, t: 0 };
      this.startCourse(0);
    },
    haveSeconds() { // the king has slept it off
      this.state = 'play';
      this.offerGifts();
      this.king.growTo(G.KING.maxLevel);
    },
    gameOver() {
      this.state = 'over';
      this.setPhase('over');
      Records.submit(this.score);
      G.emit('over');
    },
    win() {
      this.state = 'won';
      this.phaseT = 0;
      Records.submit(this.score);
      G.emit('won');
    },
    setPhase(phase) { this.phase = phase; this.phaseT = 0; },

    // ---------------------------------------------------------------- one course
    startCourse(index) {
      this.course = index;
      this.seconds = Math.max(0, index - LAST_COURSE);
      this.menu = this.menuFor(index);
      this.setPhase('eat');
      this.courseT = 0;
      this.belly = this.menu.start === undefined ? G.START_BELLY : this.menu.start;
      this.giftTable.clear();
      this.kitchen.open(0.5);
      this.kitchen.cravingIn = 6;
      this.king.seat(index);
      for (const p of this.players) { p.bubble = this.giftLevel('bubble') > 0; p.aim = 0; }
      G.emit('course', { index, menu: this.menu, finale: !!this.menu.finale || this.seconds > 0 });
    },
    menuFor(index) {
      let menu = G.COURSES[Math.min(index, LAST_COURSE)];
      const n = this.seconds;
      if (n) menu = { ...menu, name: 'SECONDS' + (n > 1 ? ' x' + n : ''), tip: 'He could always eat', goal: menu.goal + G.SECONDS.goal * n, drain: menu.drain + G.SECONDS.drain * n, start: G.SECONDS.start };
      if (this.playerCount > 1) menu = { ...menu, goal: Math.round(menu.goal * G.DUO.goal), crowd: menu.crowd + G.DUO.crowd };
      return menu;
    },
    fullBelly() {
      this.belly = 1;
      this.setPhase('full');
      this.king.fillUp();
      for (const p of this.players) { p.aim = 0; if (p.holder) p.holder.release(this, false); }
      this.addScore(500 + 250 * this.course);
      G.emit('full', { king: this.king });
    },
    burp() {
      const { king } = this;
      this.setPhase('burp');
      king.set('burp');
      king.stretch(1.3, 0.8);
      for (const e of this.critters) if (!e.dead) e.blowAway(king.x);
      for (const r of this.rocks) r.dead = true;
      Drum.thunk(king.x, 9, { kind: 'rock', reach: 320 });
      for (const p of this.players) p.invulnerable = Math.max(p.invulnerable, 1);
      G.emit('burp', { king });
    },
    afterBurp() {
      const { king } = this;
      if (this.menu.finale && !this.seconds) {
        this.setPhase('end');
        king.set('sleep');
        G.emit('sleep', { king });
        return;
      }
      king.growTo(this.course + 1);
      king.stretch(0.85, 1.2);
      G.emit('grow', { king });
      this.offerGifts();
    },
    offerGifts() {
      this.setPhase('gift');
      this.king.set('idle');
      if (this.giftTable.lay(this)) G.emit('giftsOffered'); else this.phase = 'next';
    },
    takeGift(offer) {
      if (offer.id === 'heart') this.hearts = Math.min(G.HEARTS.max, this.hearts + 1); else this.gifts[offer.id] = this.giftLevel(offer.id) + 1;
      this.giftTable.pop();
      this.setPhase('next');
      G.emit('giftTaken', { offer, gift: G.GIFTS[offer.id] });
    },

    // ---------------------------------------------------------------- rules
    addScore(points) { this.score += Math.round(points); },
    freeze(seconds) { this.hitStop = Math.max(this.hitStop, seconds); },
    nearestThunkling(x, within = Infinity) {
      let best = null, nearest = within;
      for (const p of this.players) {
        const d = Math.abs(p.x - x);
        if (p.active && d < nearest) { nearest = d; best = p; }
      }
      return best;
    },
    // toss everything standing within reach of x straight up
    tossNear(x, reach, power, by) {
      const { critters } = this;
      for (let i = 0, n = critters.length; i < n; i++) { // tossing a blob adds halves to the end; those are already flying
        const e = critters[i];
        if (!e.dead && Math.abs(e.x - x) <= reach && e.onSkin && e.canToss(power)) e.toss(power, 0, this, by);
      }
    },
    onThunk(p, power) {
      this.stats.thunks++;
      this.tossNear(p.x, 12, power * 1.08, p);
      this.learn(0);
      this.freeze(power > 14 ? 0.05 : 0.025);
    },
    onClap(x, a, b) {
      const power = a.power + b.power;
      this.tossNear(x, 20, Math.min(22, power), a.owner || b.owner);
      for (const p of this.players) if (p.grounded && !p.perch && Math.abs(p.x - x) < 14 && p !== a.owner && p !== b.owner) p.bop(0, power);
      G.emit('clap', { x });
    },
    // the tongue came home with something on it
    feed(items) {
      const { king } = this, count = items.length;
      const { food, points, craved, spicy, cold } = this.taste(items);
      const wasHangry = king.hangry;
      this.belly = clamp(this.belly + food / this.menu.goal, 0, 1);
      if (this.belly > 0.95) this.belly = 1; // if it looks full, it is full
      this.addScore(points);
      this.stats.eaten += count;
      this.stats.bestMouthful = Math.max(this.stats.bestMouthful, count);
      if (craved) { king.craving = null; this.kitchen.cravingIn = 9; }
      if (wasHangry && this.belly >= G.KING.hungry) king.calmDown();
      this.learn(1);
      this.freeze(0.04 + 0.02 * Math.min(4, count));
      G.emit('gulp', { king, count, points, craved, calmed: wasHangry && !king.hangry });
      if (spicy) king.burnTongue();
      if (cold) king.brainFreeze();
      if (this.state === 'title') this.belly = 0.6; else if (this.belly >= 1) this.fullBelly();
    },
    taste(items) {
      const { craving } = this.king;
      let food = 0, points = 0, craved = false, spicy = false, cold = false;
      for (const e of items) {
        if (e.spec.effect === 'spicy') { spicy = true; food += e.spec.food; continue; }
        if (e.spec.effect === 'cold') cold = true;
        const worth = e.dish === craving ? 2 : 1;
        if (worth > 1) craved = true;
        food += e.spec.food * worth;
        points += e.spec.food * 100 * worth;
      }
      if (food > 0) food *= 1 + 0.16 * (items.length - 1); // a mouthful is worth more than a nibble
      return { food, points: Math.round((points * items.length) / 10) * 10, craved, spicy, cold };
    },
    // the king has spat out a thunkling
    onSpat(p) {
      const { king } = this;
      this.stats.swallowed++;
      if (this.state === 'play') this.hearts--;
      const last = this.hearts <= 0;
      G.emit('spat', { king, last });
      if (!last || this.state !== 'play') return;
      Object.assign(p, { out: true, outAt: this.t, outDir: king.dir });
      this.setPhase('lost');
      this.slowMotion = 0.8;
    },
    shakeCeiling() {
      const count = this.course >= 5 ? 2 : 1;
      for (let i = 0; i < count && this.rocks.length < MAX_ROCKS; i++) {
        const p = i === 0 ? this.nearestThunkling(this.king.x) : null;
        const x = clamp(p ? p.x + (Math.random() - 0.5) * 60 : 60 + Math.random() * (G.W - 120), GROUND.left + 16, GROUND.right - 16);
        if (this.rocks.every((r) => Math.abs(r.x - x) > 34)) this.rocks.push(new G.FallingRock(x));
      }
    },
    // the tutorial moves on once you have done what it says
    learn(step) { if (this.lesson && this.lesson.step === step) this.lesson = { step: step + 1, t: 0 }; },

    // ---------------------------------------------------------------- one fixed step
    step(dt) {
      if (this.hitStop > 0) { this.hitStop = Math.max(0, this.hitStop - dt); this.holdPresses(); return; }
      if (this.slowMotion > 0) { this.slowMotion = Math.max(0, this.slowMotion - dt); dt *= SLOW_MOTION; }
      this.tickClocks(dt);
      for (const perch of Perches) perch.update(dt);
      Drum.update(dt, this);
      for (let i = 0; i < this.players.length; i++) this.players[i].update(dt, this.controlsFor(this.players[i], i, dt), this);
      const { critters, rocks } = this;
      for (let i = 0, n = critters.length; i < n; i++) if (!critters[i].dead) critters[i].update(dt, this); // newborns start next step
      for (const r of rocks) r.update(dt, this);
      this.king.update(dt, this);
      Lists.keep(this.critters, (e) => !e.dead);
      Lists.keep(this.rocks, (r) => !r.dead);
      if (PHASES[this.phase]) PHASES[this.phase](this, dt);
    },
    tickClocks(dt) {
      this.phaseT += dt;
      if (this.state !== 'play') return;
      this.courseT += dt;
      this.stats.time += dt;
      if (!this.lesson) return;
      this.lesson.t += dt;
      if (this.lesson.t > 3.6) this.learn(2);
    },

    controlsFor(p, index, dt) {
      if (this.state === 'won') return HANDS_OFF;
      if (this.state === 'title' || this.autopilot) return G.Autopilot.think(p, this, dt);
      const controls = this.readInput(index), held = p.heldPresses;
      if (held) {
        controls.jumpPressed = controls.jumpPressed || held.jump;
        controls.downPressed = controls.downPressed || held.down;
        p.heldPresses = null;
      }
      return controls;
    },
    // presses made during hit-stop are kept for the first live step, so none get eaten
    holdPresses() {
      this.players.forEach((p, i) => {
        const { jumpPressed, downPressed } = this.readInput(i), held = p.heldPresses;
        if (jumpPressed || downPressed) p.heldPresses = { jump: jumpPressed || (!!held && held.jump), down: downPressed || (!!held && held.down) };
      });
    },
  };

  // what each phase does every step
  const PHASES = {
    eat(game, dt) {
      const { king, menu } = game;
      game.kitchen.update(dt, game);
      if (game.state !== 'play') return;
      if (!king.hangry && king.frozen <= 0 && !king.tongue && !king.meal && game.courseT > 2.5) game.belly = Math.max(0, game.belly - menu.drain * dt);
      if (game.belly > 0 || king.hangry || game.courseT <= (menu.finale ? 3.2 : 1.6)) return;
      king.goHangry();
      game.stats.rampages++;
      G.emit('hangry', { king });
    },
    full(game) { if (game.phaseT > 0.95) game.burp(); },
    burp(game) { if (game.phaseT > 1.35) game.afterBurp(); },
    gift(game, dt) {
      game.giftTable.update(dt, game.king);
      for (const p of game.players) {
        const offer = game.giftTable.touchedBy(p);
        if (offer) { game.takeGift(offer); return; }
      }
    },
    next(game) { if (game.phaseT > 1.1) game.startCourse(game.course + 1); },
    lost(game) { if (game.phaseT > 1.1) game.gameOver(); },
    end(game) { if (game.phaseT > 3.2 && game.state === 'play') game.win(); },
  };

  G.Game = Game;
})();
