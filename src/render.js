// World-layer composition: draw order of the arena, actors and effects (logical 480x270 coords).
// Sprite drawing itself lives in sprites.js (painted) with art.js as the procedural fallback.
(function () {
  const G = window.G;
  const W = G.W;
  const TEAM_COL = ['rgba(255,185,80,0.8)', 'rgba(130,250,255,0.85)'];
  const EMBERS = [0, 10, 18, 28];
  const SPAWN_LEAD = 1.3; // the spawn tell covers the whole lead-in (the first spawn of a wave comes 1.3 s in)
  // cheap deterministic 0..1 hash for procedural ambience
  const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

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

  // free space above a hero's head before the underside of a ledge
  function headroom(p) {
    let best = 99;
    const x = p.x + p.w / 2;
    for (const q of G.level.plats) {
      if (q.hidden || q.isFloor || x < q.x - 4 || x > q.x + q.w + 4) continue;
      const d = p.y - (q.y + q.h);
      if (d >= -2 && d < best) best = d;
    }
    return best;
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
      const phase = g.boss ? Math.max(1, g.boss.phase || 1) : 1;
      if (A.drawBackground) A.drawBackground(c, g.bg, mood, phase); else c.drawImage(g.bg, -8, -8, W + 16, G.H + 16);
      if (mood > 0) this.drawBossAmbience(c, g, mood, t);
      FX.drawAmbient(c, t);
      // the arena physically breaks from boss phase II (cached broken ledges / floor, cross-faded)
      if (!title && g.def && g.def.boss) { if (g.boss && !g.boss.dead) this._dmg = Math.max(0, Math.min(2, (g.boss.phase || 1) - 1)); } else this._dmg = 0;
      if (A.setArenaDamage) A.setArenaDamage(this._dmg || 0, t, !title && !!(g.def && g.def.boss));
      if (title) { this.drawTitleScene(c); return; }

      for (const p of G.level.plats) A.platform(c, p, t, g.quake);
      if (FX.drawUnder) FX.drawUnder(c, g);   // ground decals, shockwave rings, glows behind actors
      if (A.shadow) this.drawShadows(c, g);
      if (g.boss && A.bossTelegraph) A.bossTelegraph(c, g.boss, t); // landing reticle on the ledge
      const drops = g.drops && g.drops.length ? g.drops : null;
      if (A.diveWarn) this.drawDiveWarnings(c, g, t);
      for (const k of g.pickups) A.wrapped(c, k, () => A.pickup(c, k, t));
      for (const e of g.enemies) if (e.state !== 'kicked') A.wrapped(c, e, () => A.enemy(c, e, t));
      const ko = g.boss && g.boss.state === 'dying';
      if (g.boss && !ko) A.boss(c, g.boss, t);
      for (const p of g.players) A.wrapped(c, p, () => A.player(c, p, t));
      for (const w of g.wisps) A.wrapped(c, w, () => A.wisp(c, w, t));
      if (drops && A.drop) for (const d of drops) A.drop(c, d, t);
      FX.drawPuffs(c);
      // burrows (drawn over actors so they appear to go inside)
      A.burrow(c, 0, G.TOP_TIER_Y, false); A.burrow(c, W, G.TOP_TIER_Y, true);
      A.burrow(c, 0, G.FLOOR_Y, false); A.burrow(c, W, G.FLOOR_Y, true);
      if (A.burrowTell) this.drawBurrowTells(c, g, t);
      // stalactite landing marks (over the burrow logs so a mark is never hidden behind one)
      if (drops && A.dropTell) for (const d of drops) A.dropTell(c, d, t);
      FX.drawParticles(c);
      if (FX.drawOver) FX.drawOver(c, g);       // impact flashes, sparks, rings above actors
      if (FX.drawKickFX) FX.drawKickFX(c, g);   // kick trails + kick impact stars
      // the knocked-out boss sits above the blast so its whole silhouette reads through the KO
      if (ko) A.boss(c, g.boss, t);
      // kicked critters last of all world actors: never buried under their own impact flash
      for (const e of g.enemies) if (e.state === 'kicked') A.wrapped(c, e, () => A.enemy(c, e, t));
      if (g.boss && A.bossPips) A.bossPips(c, g.boss, t); // in-world crack meter
      // heroes hidden by the knocked-out boss, a flying critter or a big flash: x-ray outline
      if (A.playerXray) this.drawXray(c, g, t);
      // co-op markers ride on top of every world effect so they always read
      if (g.players.length > 1 && A.playerTag) this.drawPlayerTags(c, g, t);
      // post (flash + vignette) is screen-space: drop the camera-shake offset so it always covers the screen
      if (c.getTransform) {
        const m = c.getTransform();
        c.setTransform(m.a, 0, 0, m.d, 0, 0);
        FX.drawPost(c, g);
        c.setTransform(m);
      } else FX.drawPost(c, g);
    },

    // Smash-style x-ray: a hero overlapped by the dying boss or a flying critter gets a crisp
    // team-coloured outline plus a see-through tinted body on top of everything; one inside a big
    // impact flash gets the outline alone (the flash still reads through it)
    drawXray(c, g, t) {
      const A = G.Art, b = g.boss, FX = G.FX;
      const ko = b && b.state === 'dying' && !b.dead;
      for (const p of g.players) {
        if (!p.alive || p.dead || p.out) continue;
        let k = 0, fill = false;
        const px0 = p.x, px1 = p.x + p.w, py0 = p.y, py1 = p.y + p.h;
        if (ko && px1 > b.x - 14 && px0 < b.x + b.w + 14 && py1 > b.y - 22 && py0 < b.y + b.h + 2) { k = 1; fill = true; }
        if (!fill) {
          for (const e of g.enemies) {
            if (e.state !== 'kicked' || e.dead) continue;
            if (px1 > e.x - 2 && px0 < e.x + e.w + 2 && py1 > e.y - 2 && py0 < e.y + e.h + 2) { k = 1; fill = true; break; }
          }
        }
        if (!fill && FX.flashes) {
          const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
          for (const f of FX.flashes) {
            if (!(f.layer >= 1) || !(f.t >= 0) || f.t > f.dur || !(f.r >= 7) || f.kind === 'rays' || f.kind === 'glow') continue;
            const d = Math.hypot(f.x - cx, f.y - cy), rr = f.r * 0.85 + 8;
            if (d < rr) k = Math.max(k, 0.75 + 0.25 * (1 - f.t / f.dur));
          }
        }
        if (k > 0) A.wrapped(c, p, () => A.playerXray(c, p, t, k, fill));
      }
    },

    // Dangler dive warnings: a perched bat that is primed (bat.aim from the game, else cool < 1)
    // shows a red dashed drop-line to where it will strike and a reticle there
    drawDiveWarnings(c, g, t) {
      for (const e of g.enemies) {
        if (e.type !== 'bat' || e.dead || e.state !== 'perch') continue;
        let x1, y1, k, locked = false;
        if (e.aim) {
          if (e.aim.armed === false) continue;
          x1 = e.aim.x; y1 = e.aim.y; locked = !!e.aim.locked;
          k = e.aim.k != null ? e.aim.k : 1;
        } else {
          if (!(e.cool < 1)) continue;
          k = Math.max(0, Math.min(1, 1 - e.cool));
          x1 = e.x + e.w / 2;
          y1 = G.Level && G.Level.surfaceBelow ? G.Level.surfaceBelow(x1, e.y + e.h) : (groundAt(x1, e.y + e.h) || { y: G.FLOOR_Y }).y;
        }
        G.Art.diveWarn(c, e.x + e.w / 2, e.y + e.h + 1, x1, y1, Math.max(0.35, k), locked, t);
      }
    },

    // co-op: a team-coloured P1 / P2 chevron over each hero's head, always shown: mid-jump it
    // rides along, and with no room under a ledge it moves beside the head, pointing in at it
    drawPlayerTags(c, g, t) {
      const A = G.Art, rgb = A.teamRgb || ['255,196,84', '150,255,255'];
      for (const p of g.players) {
        if (!p.alive || p.out) continue;
        const cx = p.x + p.w / 2, col = rgb[p.idx ? 1 : 0];
        let x = cx, y = Math.max(22, p.y - 4), ang = 0;
        if (headroom(p) < 10 || p.y - 4 < 22) {
          const side = cx < W / 2 ? 1 : -1;
          x = cx + side * (p.w / 2 + 9); y = p.y + p.h * 0.62; ang = side * Math.PI / 2; // below the bump flash
        }
        A.playerTag(c, x, y, p.idx, col, t, ang);
        if (x < 8) A.playerTag(c, x + W, y, p.idx, col, t, ang);
        else if (x > W - 8) A.playerTag(c, x - W, y, p.idx, col, t, ang);
      }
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
    // (baked into a per-phase background variant) plus a pulse of light from the boss that
    // quickens each phase, embers rising off the floor and, from phase II, grit sifting down
    // from the cracking ceiling. All procedural from t: no per-frame allocation.
    drawBossAmbience(c, g, mood, t) {
      const A = G.Art, b = g.boss;
      const ph = b ? Math.max(1, Math.min(3, b.phase || 1)) : 1;
      const pulse = 0.5 + 0.5 * Math.sin(t * (1.4 + 1.1 * ph));
      if (b && !b.dead) {
        const hot = b.state === 'dazed' ? '255,200,110' : '255,60,80';
        // kept compact: a big additive blit is the costliest thing in a software-rastered frame
        A.drawGlow(c, b.x + b.w / 2, b.y + b.h / 2 - 4, 50 + 6 * pulse, hot, mood * (0.18 + 0.07 * ph + 0.1 * pulse), 40);
      }
      // embers: more, faster and hotter each phase
      const n = EMBERS[ph];
      for (let i = 0; i < n; i++) {
        const r1 = hash(i * 3 + 1), r2 = hash(i * 3 + 2), r3 = hash(i * 3 + 3);
        const per = 3.2 + 3 * r2 - 0.5 * ph, u = ((t + r3 * per) / per) % 1;
        const x = r1 * W + Math.sin(t * (0.8 + r2) + i) * (6 + 6 * r3);
        const y = G.H + 4 - u * (G.H * (0.55 + 0.35 * r2));
        const a = Math.sin(u * Math.PI) * mood * (0.45 + 0.4 * r3);
        const sz = 1.6 + 1.6 * r2 + 0.4 * ph;
        A.drawGlow(c, x, y, sz * 2.6, ph >= 3 ? '255,120,40' : '255,90,50', a * 0.8);
        A.drawGlow(c, x, y, sz * 0.8, '255,230,170', a);
      }
      if (ph < 2) return;
      // ceiling grit: a few columns trickle dust, with a pale puff at the source
      c.save();
      c.fillStyle = '#d6c2d0';
      const cols = ph >= 3 ? 6 : 4;
      for (let j = 0; j < cols; j++) {
        const x0 = 30 + hash(j * 7 + 40) * (W - 60), act = 0.5 + 0.5 * Math.sin(t * 0.9 + j * 2.1);
        if (act < 0.25) continue;
        for (let i = 0; i < 6; i++) {
          const ph2 = (t * (0.55 + 0.15 * hash(j * 11 + i)) + i / 6 + hash(j)) % 1;
          c.globalAlpha = mood * act * (1 - ph2) * 0.55;
          c.fillRect(x0 + Math.sin(i * 2.3 + j) * 2.5 + ph2 * 3, 18 + ph2 * 150, 0.9, 1.6);
        }
        A.drawGlow(c, x0, 19, 5, '220,200,220', mood * act * 0.22, 3);
      }
      c.restore();
    },

    // burrow-mouth tells: the next spawn glows (with glinting eyes) before it crawls out, emerging
    // critters are drawn coming out IN FRONT of the log mouth, and a thick pulsing ring plus a
    // bold "!" badge sit over the log for the whole lead-in and emerge
    drawBurrowTells(c, g, t) {
      if (g.state !== 'play') return; // tells are live-play warnings, not decoration for menus/end screens
      // a critter that has just crawled out stays in front of its log until it is clear of it
      const fresh = (e) => e.state === 'walk' && e.t < 0.8 && (e.x < 30 || e.x + e.w > W - 30) && Math.abs(e.y + e.h - G.TOP_TIER_Y) <= 2;
      const A = G.Art, ty = G.TOP_TIER_Y;
      const k = [0, 0], eyes = [false, false], hot = [false, false];
      if (g.state === 'play' && g.spawnQ && g.spawnQ.length && g.spawnQ[0] !== 'bat' && g.spawnT < SPAWN_LEAD) {
        const side = (g.spawnSide || 0) % 2;
        k[side] = Math.max(k[side], 1 - Math.max(0, g.spawnT) / SPAWN_LEAD); eyes[side] = g.spawnT < 1.1;
      }
      let any = false;
      for (const e of g.enemies) {
        if (e.state !== 'emerge' || Math.abs(e.y + e.h - ty) > 2) continue;
        const side = e.x + e.w / 2 > W / 2 ? 1 : 0;
        k[side] = Math.max(k[side], 1 - Math.min(1, e.t / 0.9), 0.35);
        if (e.tier > 0 || e.angry) hot[side] = true;
        any = true;
      }
      for (const side of [0, 1]) A.burrowTell(c, side ? W : 0, ty, !!side, k[side], t, eyes[side]);
      // the ring + "!" balloon go BEHIND the emerging critter, which pops out in front of the log
      if (A.spawnBadge) for (const side of [0, 1]) if (k[side] > 0.02) A.spawnBadge(c, side ? W : 0, ty, !!side, k[side], t, hot[side]);
      if (any || g.enemies.some(fresh)) {
        for (const e of g.enemies) {
          if ((e.state !== 'emerge' && !fresh(e)) || Math.abs(e.y + e.h - ty) > 2) continue;
          const side = e.x + e.w / 2 > W / 2 ? 1 : 0;
          const m = A.burrowMouth(side ? W : 0, ty, !!side);
          // crawling out: drawn whole over the log, nudged out through the mouth so its head and
          // front are clear of it, with a warm light spilling out behind it
          const pop = e.state === 'emerge' ? Math.max(0, 1 - e.t / 0.7) : 0, nx = (side ? -1 : 1) * 14 * pop;
          A.drawGlow(c, m.x + nx * 0.5, m.y + 2, 14, '255,200,110', 0.35 + 0.3 * pop, 10);
          c.save();
          c.translate(nx, 0);
          A.enemy(c, e, t);
          c.restore();
        }
      }
    },

    drawTitleScene(c) {
      const g = G.Game, A = G.Art, t = g.t;
      // (no centre mid ledge behind the menu panel: no stubs poking out of its sides)
      for (const p of G.level.plats) if (!p.isQuake && p !== G.level.center) A.platform(c, p, t, 3);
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
