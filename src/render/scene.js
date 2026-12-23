// The world, back to front. This file is the draw order; how each thing looks lives in actors/ and world/.
(function () {
  const G = window.G;
  const { Images, Light, Paint, Game, Effects, Surface } = G;
  const LOG_MOUTH = 39; // critters come into view from behind the logs
  const onStage = (e) => e.state === 'hang' || e.state === 'walk' || e.state === 'dazed' || e.state === 'enter';
  let bakedAt = 0, lastT = 0;

  // bake the common frames up front so the first bite never hitches
  function bakeCommonSprites() {
    if (bakedAt === Surface.scale) return;
    bakedAt = Surface.scale;
    Paint.thunkling.bake();
    Paint.critter.bake();
  }
  function enteringCritter(c, e, t) {
    c.save();
    c.beginPath(); c.rect(LOG_MOUTH, 0, G.W - 2 * LOG_MOUTH, G.H); c.clip();
    Paint.critter(c, e, t);
    c.restore();
  }
  function shadows(c, { king, critters, players }) {
    Light.shadow(c, king.x, king.y, king.shownHeight * 1.35);
    for (const e of critters) if (e.state !== 'hang' && e.state !== 'enter') Light.shadow(c, e.x, e.y, e.width * 1.25);
    for (const p of players) if (!p.out && p.state !== 'stuck' && !p.perch) Light.shadow(c, p.x, p.y, 17);
  }

  G.on('reset', () => { lastT = Game.t; });
  G.Scene = {
    draw(c) {
      if (!Images.ready) return;
      bakeCommonSprites();
      const { king, critters, players, rocks, t } = Game, dt = Math.min(0.1, Math.max(0, t - lastT));
      lastT = t;

      Paint.cave(c, dt);
      Effects.drawBack(c, t);
      Paint.perches(c, t);
      Paint.reach(c, t, dt);
      for (const p of players) if (p.state === 'stuck') Paint.thunkling(c, p, t); // heads in the ground go behind the skin
      Paint.drumSkin(c);
      for (const p of players) Paint.divePreview(c, p);
      Paint.landingMark(c, king, t);
      shadows(c, Game);
      Paint.threats(c, t);
      Effects.drawLights(c);

      for (const e of critters) if (onStage(e)) (e.state === 'enter' ? enteringCritter : Paint.critter)(c, e, t);
      Paint.king(c, king, t);
      Paint.logs(c);
      for (const r of rocks) Paint.fallingRock(c, r, t);
      Paint.tongue(c, king);
      for (const e of critters) {
        if (onStage(e)) continue;
        if (e.state === 'air' && Game.phase === 'eat' && king.canReach(e)) Paint.appetizing(c, e);
        Paint.critter(c, e, t);
      }
      for (const p of players) if (p.state !== 'stuck' && !(p.state === 'caught' && king.meal)) { Paint.thunkling(c, p, t); Paint.aimRing(c, p, t); }
      Paint.tongueLoop(c, king);
      for (const p of players) if (p.out) Paint.lastHat(c, p, t);
      Paint.craving(c, king, t);
      Effects.drawFront(c);
    },
  };
})();
