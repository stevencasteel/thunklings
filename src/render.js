// World-layer composition: draw order of the arena, actors and effects (logical 480x270 coords).
// Sprite drawing itself lives in sprites.js (painted) with art.js as the procedural fallback.
(function () {
  const G = window.G;
  const W = G.W;

  G.Render = {
    drawWorld(c) {
      const g = G.Game, A = G.Art, FX = G.FX, t = g.t;
      A.drawBackground ? A.drawBackground(c, g.bg) : c.drawImage(g.bg, 0, 0);
      FX.drawAmbient(c, t);
      if (g.state === 'title' || g.state === 'help') { this.drawTitleScene(c); return; }

      for (const p of G.level.plats) A.platform(c, p, t, g.quake);
      if (FX.drawUnder) FX.drawUnder(c, g);   // ground decals, shockwave rings, glows behind actors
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
      FX.drawParticles(c);
      if (FX.drawOver) FX.drawOver(c, g);     // impact flashes, sparks, trails above actors
      FX.drawPost(c, g);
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
