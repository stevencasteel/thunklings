// Arena geometry, platforms (with bump waves + ice), and shared wrap-aware physics.
(function () {
  const G = window.G;
  const W = G.W;

  G.rng = function (seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  };
  G.dxWrap = (a, b) => { let d = a - b; if (d > W / 2) d -= W; else if (d < -W / 2) d += W; return d; };
  G.wrapX = (e) => { const c = e.x + e.w / 2; if (c >= W) e.x -= W; else if (c < 0) e.x += W; };
  G.approach = (v, t, a) => (v < t ? Math.min(v + a, t) : Math.max(v - a, t));
  const OFFS = [0, W, -W];
  G.overlap = (a, b, inset = 0) => {
    if (a.y + inset >= b.y + b.h || a.y + a.h - inset <= b.y) return false;
    for (const off of OFFS) {
      const ax = a.x + off;
      if (ax + inset < b.x + b.w && ax + a.w - inset > b.x) return true;
    }
    return false;
  };
  function overlapX(e, p) {
    let best = 0, bo = 0;
    for (const off of OFFS) {
      const a = e.x + off;
      const ov = Math.min(a + e.w, p.x + p.w) - Math.max(a, p.x);
      if (ov > best) { best = ov; bo = off; }
    }
    return best > 0 ? { ov: best, off: bo } : null;
  }
  G.overlapX = overlapX;

  class Platform {
    constructor(x, y, w, h, opts = {}) {
      Object.assign(this, { x, y, w, h });
      this.bumpable = opts.bumpable !== false;
      this.isFloor = !!opts.floor;
      this.isQuake = !!opts.quake;
      this.hidden = false;
      this.tiles = Math.ceil(w / 8);
      this.ice = new Float32Array(this.tiles);
      this.bumps = [];
      const r = G.rng((x * 7 + y * 131) | 0 || 3);
      this.shade = Array.from({ length: this.tiles }, () => r());
      this.moss = Array.from({ length: this.tiles }, () => r());
    }
    tileAt(x) { const i = Math.floor((x - this.x) / 8); return i >= 0 && i < this.tiles ? i : -1; }
    isIce(x) { const i = this.tileAt(x); return i >= 0 && this.ice[i] > 0; }
    freeze(x) { for (const dx of [-4, 4]) { const i = this.tileAt(x + dx); if (i >= 0) this.ice[i] = 20; } }
    // amp scales the height of the bump wave (1 = a normal head bonk; the Quake hits harder)
    bump(x, amp = 1) { this.bumps.push({ x, t: 0, amp }); }
    offsetAt(tx) {
      if (this.isQuake) { let o = 0; for (const b of this.bumps) o = Math.min(o, -Math.sin(Math.PI * Math.min(1, b.t / 0.2)) * 5 * b.amp); return o; }
      let o = 0;
      for (const b of this.bumps) {
        const d = Math.abs(G.dxWrap(tx, b.x));
        if (d < 22) o = Math.min(o, -Math.sin(Math.PI * Math.min(1, b.t / 0.22)) * 6 * b.amp * (1 - d / 22));
      }
      return o;
    }
    update(dt) {
      for (const b of this.bumps) b.t += dt;
      this.bumps = this.bumps.filter((b) => b.t < 0.22);
      for (let i = 0; i < this.tiles; i++) if (this.ice[i] > 0) this.ice[i] -= dt;
    }
  }

  G.Level = {
    build() {
      const F = G.FLOOR_Y;
      const plats = [
        new Platform(0, F, W, G.H - F, { floor: true, bumpable: false }),
        // tier A (low)
        new Platform(0, 196, 184, 8), new Platform(296, 196, 184, 8),
        // tier B (mid)
        new Platform(0, 146, 64, 8), new Platform(144, 146, 192, 8), new Platform(416, 146, 64, 8),
        // tier C (top)
        new Platform(0, 96, 200, 8), new Platform(280, 96, 200, 8),
      ];
      const quake = new Platform(231, 194, 18, 20, { quake: true });
      plats.push(quake);
      G.level = { plats, quake, floor: plats[0], center: plats[4], tierA: [plats[1], plats[2]] };
      return G.level;
    },
    update(dt) { for (const p of G.level.plats) p.update(dt); },
    clearIce() { for (const p of G.level.plats) p.ice.fill(0); },
    // the y of the first visible ledge top at or below `y` whose span contains x (the floor if none)
    surfaceBelow(x, y) {
      let best = G.FLOOR_Y;
      for (const p of G.level.plats) {
        if (p.hidden || x < p.x || x > p.x + p.w || p.y < y) continue;
        if (p.y < best) best = p.y;
      }
      return best;
    },
  };

  // Wrap-aware AABB physics against one-way-from-above, solid-from-below ledges.
  G.Phys = {
    step(e, dt, o = {}) {
      const g = o.grav ?? G.GRAV;
      e.vy = Math.min(e.vy + g * dt, o.maxFall ?? G.MAXFALL);
      e.x += e.vx * dt;
      G.wrapX(e);
      const prevTop = e.y, prevBot = e.y + e.h;
      e.y += e.vy * dt;
      const was = e.onGround;
      e.onGround = false;
      let plat = null;
      for (const p of G.level.plats) {
        if (p.hidden) continue;
        const r = overlapX(e, p);
        if (!r) continue;
        if (e.vy >= 0) {
          if (r.ov >= (o.minFoot ?? 2) && prevBot <= p.y + 1.5 && e.y + e.h >= p.y) {
            e.y = p.y - e.h; e.vy = 0; e.onGround = true; plat = p;
          }
        } else if (o.solidHead) {
          const pb = p.y + p.h;
          if (prevTop >= pb - 1 && e.y < pb) {
            if (o.corner && r.ov <= o.corner) {
              // ledge-corner correction: slide around instead of bonking a corner
              const ex = e.x + r.off;
              e.x = (ex + e.w / 2 < p.x + p.w / 2 ? p.x - e.w : p.x + p.w) - r.off;
            } else {
              e.y = pb; e.vy = 0;
              o.onHead && o.onHead(p, e.x + r.off + e.w / 2);
            }
          }
        }
      }
      e.plat = plat;
      e.justLanded = !was && e.onGround;
    },
  };
})();
