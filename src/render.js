// World-layer composition: draw order of the arena, actors and effects (logical 480x270 coords).
// Sprite drawing itself lives in sprites.js (painted) with art.js as the procedural fallback.
(function () {
  const G = window.G;
  const W = G.W;
  const TEAM_COL = ['rgba(255,185,80,0.75)', 'rgba(80,240,220,0.75)'];

  // nearest visible ledge top at or below a pair of feet (for contact shadows)
  function groundAt(x, feet) {
    let best = null;
    for (const p of G.level.plats) {
      if (p.hidden || x < p.x || x > p.x + p.w || p.y < feet - 2) continue;
      if (!best || p.y < best.y) best = p;
    }
    return best;
  }
  function shadowFor(c, x, feet, w, a, maxH = 64) {
    const p = groundAt(x, feet);
    if (!p) return;
    const gy = p.y + (p.bumps.length ? p.offsetAt(x) : 0);
    const h = Math.max(0, gy - feet);
    if (h > maxH) return;
    const k = h / maxH;
    G.Art.shadow(c, x, gy + 0.5, w * (1 - 0.45 * k), a * (1 - k));
  }

  // 0..1: how far the arena has turned into the boss set piece
  function bossMood(g) {
    if (!g.def || !g.def.boss) return 0;
    if (g.state === 'clear') return Math.max(0, Math.min(1, (g.clearT || 0) / 2.6));
    if (g.state !== 'play') return 0;
    return Math.min(1, (g.waveT || 0) / 2.2);
  }

  G.Render = {
    drawWorld(c) {
      const g = G.Game, A = G.Art, FX = G.FX, t = g.t;
      const title = g.state === 'title' || g.state === 'help';
      const mood = title ? 0 : bossMood(g);
      if (A.drawBackground) A.drawBackground(c, g.bg, mood); else c.drawImage(g.bg, -8, -8, W + 16, G.H + 16);
      if (mood > 0) this.drawBossAmbience(c, g, mood, t);
      FX.drawAmbient(c, t);
      if (title) { this.drawTitleScene(c); return; }

      for (const p of G.level.plats) A.platform(c, p, t, g.quake);
      if (FX.drawUnder) FX.drawUnder(c, g);   // ground decals, shockwave rings, glows behind actors
      if (A.shadow) this.drawShadows(c, g);
      if (g.boss && A.bossTelegraph) A.bossTelegraph(c, g.boss, t); // landing reticle on the ledge
      for (const k of g.pickups) A.wrapped(c, k, () => A.pickup(c, k, t));
      for (const e of g.enemies) if (e.state !== 'kicked') A.wrapped(c, e, () => A.enemy(c, e, t));
      if (g.boss) A.boss(c, g.boss, t);
      for (const p of g.players) A.wrapped(c, p, () => A.player(c, p, t));
      for (const w of g.wisps) A.wrapped(c, w, () => A.wisp(c, w, t));
      FX.drawPuffs(c);
      for (const e of g.enemies) if (e.state === 'kicked') A.enemy(c, e, t);
      // burrows (drawn over actors so they appear to go inside)
      A.burrow(c, 0, G.TOP_TIER_Y, false); A.burrow(c, W, G.TOP_TIER_Y, true);
      A.burrow(c, 0, G.FLOOR_Y, false); A.burrow(c, W, G.FLOOR_Y, true);
      if (A.burrowTell) this.drawBurrowTells(c, g, t);
      if (g.boss && A.bossPips) A.bossPips(c, g.boss, t); // in-world crack meter
      FX.drawParticles(c);
      if (FX.drawOver) FX.drawOver(c, g);     // impact flashes, sparks, trails above actors
      // post (flash + vignette) is screen-space: drop the camera-shake offset so it always covers the screen
      if (c.getTransform) {
        const m = c.getTransform();
        c.setTransform(m.a, 0, 0, m.d, 0, 0);
        FX.drawPost(c, g);
        c.setTransform(m);
      } else FX.drawPost(c, g);
    },

    // soft contact shadows under every grounded (or low-flying) actor + team ring under players
    drawShadows(c, g) {
      for (const k of g.pickups) shadowFor(c, k.x + 4, k.y + 8, 9, 0.35, 40);
      for (const e of g.enemies) {
        if (e.dead || e.state === 'kicked' || e.state === 'perch' || e.state === 'under') continue;
        shadowFor(c, e.x + e.w / 2, e.y + e.h, e.w + 6, 0.6);
      }
      const b = g.boss;
      if (b && !b.dead && b.state !== 'leap' && b.state !== 'enter') shadowFor(c, b.x + b.w / 2, b.y + b.h, b.w + 12, 0.65, 90);
      for (const p of g.players) {
        if (!p.alive) continue;
        const x = p.x + p.w / 2, feet = p.y + p.h;
        shadowFor(c, x, feet, 16, 0.6);
        if (p.onGround) {
          c.save();
          c.globalCompositeOperation = 'lighter';
          c.lineWidth = 0.9; c.strokeStyle = TEAM_COL[p.idx ? 1 : 0];
          c.beginPath(); c.ellipse(x, feet + 0.6, 8.5, 2.3, 0, 0, Math.PI * 2); c.stroke();
          c.restore();
        }
      }
    },

    // the arena as a set piece while the boss is up: red-violet dusk and an ember glow underfoot
    // (baked into the background variant) plus a pulse of light from the boss that quickens each phase
    drawBossAmbience(c, g, mood, t) {
      const A = G.Art, b = g.boss;
      const ph = b ? Math.max(1, b.phase || 1) : 1;
      const pulse = 0.5 + 0.5 * Math.sin(t * (1.4 + 1.1 * ph));
      if (b && !b.dead) {
        const hot = b.state === 'dazed' ? '255,200,110' : '255,60,80';
        A.drawGlow(c, b.x + b.w / 2, b.y + b.h / 2 - 4, 66 + 8 * pulse, hot, mood * (0.16 + 0.06 * ph + 0.1 * pulse), 52);
      }
    },

    // burrow-mouth tells: the next spawn glows (with glinting eyes) before it crawls out, and
    // emerging critters are drawn peeking out of the log mouth instead of hidden behind the log
    drawBurrowTells(c, g, t) {
      const A = G.Art, ty = G.TOP_TIER_Y;
      const k = [0, 0], eyes = [false, false];
      if (g.state === 'play' && g.spawnQ && g.spawnQ.length && g.spawnQ[0] !== 'bat' && g.spawnT < 1.1) {
        const side = (g.spawnSide || 0) % 2;
        k[side] = Math.max(k[side], 1 - Math.max(0, g.spawnT) / 1.1); eyes[side] = true;
      }
      let any = false;
      for (const e of g.enemies) {
        if (e.state !== 'emerge' || Math.abs(e.y + e.h - ty) > 2) continue;
        const side = e.x + e.w / 2 > W / 2 ? 1 : 0;
        k[side] = Math.max(k[side], 1 - Math.min(1, e.t / 0.9));
        any = true;
      }
      for (const side of [0, 1]) A.burrowTell(c, side ? W : 0, ty, !!side, k[side], t, eyes[side]);
      if (!any) return;
      for (const e of g.enemies) {
        if (e.state !== 'emerge' || Math.abs(e.y + e.h - ty) > 2) continue;
        const side = e.x + e.w / 2 > W / 2 ? 1 : 0;
        const m = A.burrowMouth(side ? W : 0, ty, !!side);
        c.save();
        c.beginPath();
        c.ellipse(m.x, m.y, m.rx, m.ry, 0, 0, Math.PI * 2);
        if (side) c.rect(m.x - 2 - 40, ty - 30, 40, 32); else c.rect(m.x + 2, ty - 30, 40, 32);
        c.clip();
        A.enemy(c, e, t);
        c.restore();
      }
    },

    drawTitleScene(c) {
      const g = G.Game, A = G.Art, t = g.t;
      for (const p of G.level.plats) if (!p.isQuake) A.platform(c, p, t, 3);
      A.burrow(c, 0, G.FLOOR_Y, false); A.burrow(c, W, G.FLOOR_Y, true);
      // parade of critters on the floor
      const types = ['grub', 'quill', 'sting', 'mole', 'rime', 'blob', 'bat'];
      types.forEach((ty, i) => {
        const x = ((t * 30 + i * 62) % (W + 60)) - 30;
        A.enemyPreview(c, ty, x, G.FLOOR_Y - (ty === 'bat' || ty === 'sting' ? 10 + Math.abs(Math.sin(t * 4 + i)) * 8 : 0), t + i);
      });
      // hero pair
      const fake = (idx, x) => ({ idx, x, y: G.FLOOR_Y - 18 - 50 - Math.abs(Math.sin(t * 3 + idx)) * 10, w: 12, h: 18, facing: idx ? -1 : 1, sx: 1, sy: 1, onGround: false, vx: 0, anim: 0, invuln: 0, dead: false });
      A.player(c, fake(0, 150), t); if (g.menuIdx === 1) A.player(c, fake(1, 318), t);
    },
  };
})();
