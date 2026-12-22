// A small AI thunkling. It plays the title screen's attract mode and the balance tests in tools/qa.
(function () {
  const G = window.G;
  const S = G.SKIN;
  const sign = (v) => (v < 0 ? -1 : 1);

  G.Bot = {
    skill: 1,
    think(p, g, dt) {
      const o = { left: false, right: false, down: false, downPressed: false, jump: false, jumpPressed: false };
      const b = p.bot || (p.bot = { goal: null, wait: 0, up: 0 });
      const k = g.king, sloppy = 1 - this.skill; // 1 = quick and tidy, 0 = first time holding a keyboard
      if (p.state !== 'ok' || !p.grounded) b.rest = sloppy * (0.5 + Math.random() * 1.1); else if (b.rest > 0) { b.rest -= dt; return o; }
      if (p.state === 'grabbed') { o.jumpPressed = b.up++ % 40 === 0; return o; }
      if (g.phase === 'gift') {
        const of = g.offers[(g.course + 1) % g.offers.length];
        if (of) { const dx = of.tx - p.x; if (Math.abs(dx) > 5) o[dx < 0 ? 'left' : 'right'] = true; else if (p.grounded) { o.jump = o.jumpPressed = true; } else o.jump = true; }
        return o;
      }
      if (!p.grounded) {
        o.jump = true;
        // dive at the top of the arc, or sooner if the king is taking aim
        if (p.state === 'ok' && (p.vy > -30 + sloppy * 170 || p.lock > 0.55 + sloppy * 0.4) && (b.dive || p.lock > 0.4)) { o.downPressed = true; b.dive = false; }
        return o;
      }
      // dodge: hop over red waves, step out from under rocks and landing kings
      for (const q of G.Drum.pulses) if (q.kind === 'king' && q.a > 5 && (p.x - q.x) * q.dir > 0 && Math.abs(p.x - q.x) < 34) { o.jump = o.jumpPressed = true; b.dive = !p.inReach || Math.random() < 0.5; return o; }
      if (k.leap && Math.abs(k.leap.x1 - p.x) < k.halfW + 26) { o[p.x < k.leap.x1 ? (p.x < 62 ? 'right' : 'left') : (p.x > G.W - 62 ? 'left' : 'right')] = true; return o; }
      for (const r of g.rocks) if (Math.abs(r.x - p.x) < 18) { o[p.x < r.x ? 'left' : 'right'] = true; return o; }

      // pick the side with the most food near the king, stand behind the outermost critter
      let best = null, bs = -1e9;
      for (const e of g.critters) {
        if (e.dead || !(e.state === 'walk' || e.state === 'dazed') || e.type === 'bat') continue;
        const side = sign(e.x - k.x);
        let s = -Math.abs(e.x - p.x) * 0.5 - Math.abs(e.x - k.x) * 0.25 + (e.type === 'wisp' ? 60 : 0) + (k.craving === e.type ? 30 : 0);
        for (const f of g.critters) if (f !== e && (f.state === 'walk' || f.state === 'dazed') && sign(f.x - k.x) === side && Math.abs(f.x - e.x) < 60) s += 14;
        if (s > bs) { bs = s; best = e; }
      }
      if (!best) return o;
      const side = sign(best.x - k.x);
      const tx = Math.max(S.x0 + 14, Math.min(S.x1 - 14, best.x + side * (best.type === 'mole' ? 12 : 20)));
      const dx = tx - p.x;
      if (Math.abs(dx) > 7 + sloppy * 14) { o[dx < 0 ? 'left' : 'right'] = true; if (best.type === 'quill' && best.state === 'walk' && Math.abs(best.x - p.x) < 22) { o.jump = o.jumpPressed = true; } return o; }
      if ((b.wait -= 1) > 0) return o;
      b.wait = 14; b.dive = true; o.jump = o.jumpPressed = true;
      return o;
    },
  };
})();
