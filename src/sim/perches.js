// The two mossy perches: they dip and bounce on their vines when someone lands on them.
(function () {
  const G = window.G;

  class Perch {
    constructor({ x, y, w }) { Object.assign(this, { x, restY: y, width: w, dip: 0, velocity: 0, kick: 0 }); }
    get y() { return this.restY + this.dip; }
    // is a point within `margin` of the ends?
    spans(x, margin) { return Math.abs(x - this.x) <= this.width / 2 + margin; }
    update(dt) {
      this.velocity += (this.kick * 60 - this.dip * 260 - this.velocity * 9) * dt;
      this.kick = 0;
      this.dip += this.velocity * dt;
    }
  }

  G.Perches = G.PERCH_SPOTS.map((spot) => new Perch(spot));
})();
