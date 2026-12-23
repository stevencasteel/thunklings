// A small AI thunkling. It plays the title screen's attract mode and the balance runs in tools/qa.
(function () {
  const G = window.G;
  const { GROUND, Drum } = G;
  const { sign, clamp } = G.Maths;
  const minds = new WeakMap(); // what each thunkling's pilot is up to
  const newMind = () => ({ rest: 0, wait: 0, kicks: 0, wantsDive: false });

  const walk = (o, dir) => { o[dir < 0 ? 'left' : 'right'] = true; return o; };
  const hop = (o) => { o.jump = o.jumpPressed = true; return o; };
  const isFood = (e) => !e.dead && (e.state === 'walk' || e.state === 'dazed');

  G.Autopilot = {
    skill: 1, // 1 = quick and tidy, 0 = first time holding a keyboard
    get sloppiness() { return 1 - this.skill; },

    think(p, game, dt) {
      if (!minds.has(p)) minds.set(p, newMind());
      const mind = minds.get(p);
      const o = { left: false, right: false, down: false, downPressed: false, jump: false, jumpPressed: false };
      if (p.state !== 'ok' || !p.grounded) mind.rest = this.sloppiness * (0.5 + Math.random() * 1.1);
      else if (mind.rest > 0) { mind.rest -= dt; return o; }

      if (p.state === 'grabbed') { o.jumpPressed = mind.kicks++ % 40 === 0; return o; }
      if (game.phase === 'gift') return this.fetchGift(o, p, game);
      if (!p.grounded) return this.pickMoment(o, p, mind);
      return this.dodge(o, p, game, mind) || this.herd(o, p, game, mind);
    },

    fetchGift(o, p, { giftTable: { offers }, course }) {
      const offer = offers[(course + 1) % offers.length];
      if (!offer) return o;
      const dx = offer.toX - p.x;
      if (Math.abs(dx) > 5) return walk(o, dx);
      o.jump = true;
      o.jumpPressed = p.grounded;
      return o;
    },
    // dive at the top of the arc, or sooner if the king is taking aim
    pickMoment(o, p, mind) {
      const sloppy = this.sloppiness;
      o.jump = true;
      if (p.state === 'ok' && (p.vy > -30 + sloppy * 170 || p.aim > 0.55 + sloppy * 0.4) && (mind.wantsDive || p.aim > 0.4)) { o.downPressed = true; mind.wantsDive = false; }
      return o;
    },
    // hop over red waves, step out from under rocks and landing kings
    dodge(o, p, { king, rocks }, mind) {
      for (const w of Drum.waves) {
        if (w.kind !== 'king' || w.power <= 5 || (p.x - w.x) * w.dir <= 0 || Math.abs(p.x - w.x) >= 34) continue;
        mind.wantsDive = !p.inReach || Math.random() < 0.5;
        return hop(o);
      }
      if (king.leap && Math.abs(king.leap.toX - p.x) < king.halfWidth + 26) {
        return walk(o, p.x < king.leap.toX ? (p.x < 62 ? 1 : -1) : (p.x > G.W - 62 ? -1 : 1));
      }
      for (const r of rocks) if (Math.abs(r.x - p.x) < 18) return walk(o, p.x < r.x ? -1 : 1);
      return null;
    },
    // stand behind the outermost critter on the side with the most food, then jump and dive
    herd(o, p, { critters, king }, mind) {
      const target = this.bestTarget(p, critters, king);
      if (!target) return o;
      const behind = target.x + sign(target.x - king.x) * (target.type === 'mole' ? 12 : 20);
      const dx = clamp(behind, GROUND.left + 14, GROUND.right - 14) - p.x;
      if (Math.abs(dx) > 7 + this.sloppiness * 14) {
        const spiky = target.type === 'quill' && target.state === 'walk' && Math.abs(target.x - p.x) < 22;
        return spiky ? hop(walk(o, dx)) : walk(o, dx);
      }
      if ((mind.wait -= 1) > 0) return o;
      mind.wait = 14;
      mind.wantsDive = true;
      return hop(o);
    },
    bestTarget(p, critters, king) {
      let best = null, bestScore = -Infinity;
      for (const e of critters) {
        if (!isFood(e) || e.type === 'bat') continue;
        const side = sign(e.x - king.x);
        let score = -Math.abs(e.x - p.x) * 0.5 - Math.abs(e.x - king.x) * 0.25 + (e.type === 'wisp' ? 60 : 0) + (king.craving === e.type ? 30 : 0);
        for (const f of critters) if (f !== e && isFood(f) && sign(f.x - king.x) === side && Math.abs(f.x - e.x) < 60) score += 14;
        if (score > bestScore) { bestScore = score; best = e; }
      }
      return best;
    },
  };
})();
