// The camera: shake, a kick from below, a punch-in zoom and a screen flash. All of it settles by itself.
(function () {
  const G = window.G;
  const { clamp } = G.Maths;

  const Camera = (G.Camera = {
    trauma: 0, kick: 0, kickVelocity: 0, zoom: 0, zoomX: G.W / 2, zoomY: G.H / 2, flashAlpha: 0, flashRGB: '255,240,214',

    reset() { this.trauma = this.kick = this.kickVelocity = this.zoom = this.flashAlpha = 0; },
    shake(amount) { this.trauma = Math.min(1, Math.max(this.trauma, amount)); }, // 0..1, never adds up past the biggest
    bump(speed) { this.kickVelocity += speed; },
    punchIn(zoom, x, y) { this.zoom = Math.max(this.zoom, zoom); this.zoomX = x; this.zoomY = y; },
    flash(alpha, rgb) { this.flashAlpha = Math.max(this.flashAlpha, alpha); this.flashRGB = rgb; },

    update(dt) {
      this.trauma = Math.max(0, this.trauma - dt * 1.7);
      this.zoom = Math.max(0, this.zoom - dt * (0.05 + this.zoom * 2.2));
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.4);
      this.kickVelocity += (-this.kick * 420 - this.kickVelocity * 24) * dt;
      this.kick += this.kickVelocity * dt;
    },
    // point a context at the world. Offsets are whole device pixels, so still art stays sharp.
    aim(c, scale) {
      const t = G.Game.t * 31, shake = this.trauma * this.trauma * 5.5, zoom = 1 + this.zoom;
      const x = shake * (Math.sin(t) + Math.sin(t * 1.7 + 1)) * 0.5;
      const y = clamp(this.kick, -4, 4) + shake * (Math.sin(t * 1.3 + 2) + Math.sin(t * 2.1)) * 0.5;
      c.setTransform(scale * zoom, 0, 0, scale * zoom, Math.round((x - this.zoomX * (zoom - 1)) * scale), Math.round((y - this.zoomY * (zoom - 1)) * scale));
    },
  });
  G.on('reset', () => Camera.reset());
})();
