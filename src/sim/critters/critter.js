// The base critter: wanders in from a log, gets tossed, lands dizzy, wanders on.
//
// A new species is a subclass in its own file that overrides what makes it different, registered in
// Critter.species under its id from config/actors.js. A species with nothing special needs no class.
//   state: enter | walk | air | dazed | blown (by the burp) | caught (by the tongue) | ...a species' own
(function () {
  const G = window.G;
  const { GROUND, WAVES, Drum } = G;
  const { sign } = G.Maths;
  const LEFT = GROUND.left + 6, RIGHT = GROUND.right - 6;
  const GRAVITY = 690, GRAVITY_LIGHT = 500, CEILING = 30;

  class Critter {
    constructor(type, x, dir) {
      const spec = G.CRITTERS[type];
      Object.assign(this, {
        type, spec, width: spec.width, height: spec.height, x, y: GROUND.y, vx: 0, vy: 0, dir, dead: false,
        state: 'enter', t: 0, anim: Math.random() * 6, dazeLeft: 0, airTime: 0,
        rotation: 0, spin: 0, stretchX: 1, stretchY: 1,
        cooldown: 1.2 + Math.random(), turnIn: 1 + Math.random() * 3,
        tossedBy: null, aim: null, // aim: where it is about to strike, drawn as a warning
      });
      this.soft = this.softByNature;
    }

    // ---------------------------------------------------------------- what a species may override
    get softByNature() { return true; }           // soft critters can be eaten when airborne
    get dazeTime() { return 2.1; }
    get edible() { return !this.dead && this.state === 'air' && this.soft; }
    get onSkin() { return this.state === 'walk' || this.state === 'dazed' || this.state === 'enter'; }
    get dish() { return this.spec.family || this.type; } // what it counts as on the menu
    canToss(power) { return power >= WAVES.toss * this.spec.weight; }
    act(dt, game) {}                              // any state of its own
    prowl(game) { return true; }                  // extra behaviour while walking; false = it stopped walking
    shrugOff(power) {}                            // a wave too weak to toss it went by

    // ---------------------------------------------------------------- shared behaviour
    set(state) { this.state = state; this.t = 0; }
    stretch(x, y) { this.stretchX = x; this.stretchY = y; }

    update(dt, game) {
      this.t += dt;
      this.anim += dt;
      const spring = Math.min(1, dt * 11);
      this.stretchX += (1 - this.stretchX) * spring;
      this.stretchY += (1 - this.stretchY) * spring;
      switch (this.state) {
        case 'enter': case 'walk': this.walk(dt, game); break;
        case 'air': this.fly(dt, game); break;
        case 'dazed': this.recover(dt, game); break;
        case 'blown': this.tumbleAway(dt); break;
        case 'caught': break; // the tongue owns our position
        default: this.act(dt, game);
      }
    }
    walk(dt, game) {
      this.x += this.dir * this.spec.speed * (this.state === 'enter' ? 1.5 : 1) * dt;
      if (this.state === 'enter' && this.t > 0.9) this.set('walk');
      this.y = Drum.y(this.x);
      if (this.state === 'walk') {
        this.wander(dt, game.king);
        if (!this.prowl(game)) return;
      }
      this.feelWaves(game);
    }
    wander(dt, king) {
      if (this.x < GROUND.left + 26) { this.x = Math.max(this.x, LEFT + 8); this.dir = 1; }
      if (this.x > GROUND.right - 26) { this.x = Math.min(this.x, RIGHT - 8); this.dir = -1; }
      const dx = this.x - king.x;
      if (Math.abs(dx) < king.halfWidth + 26 && dx * this.dir < 0) this.dir *= -1; // nobody walks up to a hungry toad on purpose
      this.turnIn -= dt;
      if (this.turnIn > 0) return;
      this.turnIn = 2.5 + Math.random() * 4; // mostly drifting towards the smell of the king, sometimes thinking better of it
      if (Math.random() < 0.55) this.dir = -sign(dx); else if (Math.random() < 0.5) this.dir *= -1;
    }
    recover(dt, game) {
      this.y = Drum.y(this.x);
      this.dazeLeft -= dt;
      this.feelWaves(game);
      if (this.state !== 'dazed' || this.dazeLeft > 0) return;
      this.set('walk');
      this.soft = this.softByNature;
      this.stretchY = 1.3;
      this.dir = Math.random() < 0.5 ? -1 : 1;
    }
    feelWaves(game) { Drum.crossing(this.x, this, (wave, power) => this.onWave(wave, power, game)); }
    onWave(wave, power, game) {
      if (this.canToss(power)) { this.toss(power, wave.dir, game, wave.owner); return; }
      // too weak: a startled little jiggle, and it scuttles off the way the wave went
      this.stretch(1.2, 0.78);
      if (this.state === 'walk') this.dir = wave.dir;
      this.shrugOff(power);
    }

    // dir -1 / 0 / 1 (0 = straight up)
    toss(power, dir, game, by = null) {
      const push = power / (0.55 + 0.45 * this.spec.weight);
      this.launch(push, push, dir, game, by);
    }
    launch(lift, push, dir, game, by) {
      const gravity = game.giftLevel('float') ? GRAVITY_LIGHT : GRAVITY;
      const highest = Math.sqrt(2 * gravity * Math.max(20, this.y - CEILING)); // never off the top of the screen
      this.set('air');
      this.airTime = 0;
      this.tossedBy = by;
      this.vy = -Math.min(highest, 118 + 13.5 * lift);
      this.vx = dir * (30 + 5.4 * push) + (Math.random() - 0.5) * 14;
      this.spin = (dir || (Math.random() < 0.5 ? -1 : 1)) * (5 + Math.random() * 4);
      this.stretch(0.75, 1.3);
      G.emit('toss', { critter: this });
    }
    fly(dt, game) {
      this.airTime += dt;
      this.vy += (game.giftLevel('float') ? GRAVITY_LIGHT : GRAVITY) * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.rotation += this.spin * dt;
      if (this.x < LEFT + 8) { this.x = LEFT + 8; this.vx = Math.abs(this.vx) * 0.6; }
      if (this.x > RIGHT - 8) { this.x = RIGHT - 8; this.vx = -Math.abs(this.vx) * 0.6; }
      const ground = Drum.y(this.x);
      if (this.vy <= 0 || this.y < ground) return;
      this.y = ground;
      this.rotation = 0;
      this.set('dazed');
      this.dazeLeft = this.dazeTime;
      this.stretch(1.4, 0.62);
      Drum.dent(this.x, 2.5, 12);
      G.emit('plop', { critter: this });
    }

    // the burp clears the room
    blowAway(kingX) {
      const dir = this.x < kingX ? -1 : 1;
      this.set('blown');
      this.vx = dir * (190 + Math.random() * 160);
      this.vy = -190 - Math.random() * 190;
      this.spin = dir * 11;
    }
    tumbleAway(dt) {
      this.vy += 300 * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.rotation += this.spin * dt;
      if (this.t > 1.6) this.dead = true;
    }
    // the tongue has it
    snagged() { this.state = 'caught'; this.aim = null; }
  }

  Critter.LEFT = LEFT;
  Critter.RIGHT = RIGHT;
  Critter.species = {};
  Critter.create = (type, x, dir) => new (Critter.species[type] || Critter)(type, x, dir);
  G.Critter = Critter;
})();
