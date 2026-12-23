// Splitblob: hit it hard and it splits, and two bites beat one.
(function () {
  const G = window.G;
  const { Critter } = G;
  const SPLITS_AT = 8.5;

  Critter.species.blob = class Splitblob extends Critter {
    toss(power, dir, game, by) {
      if (power >= SPLITS_AT) this.split(power, dir, game, by); else super.toss(power, dir, game, by);
    }
    split(power, dir, game, by) {
      this.dead = true;
      for (const side of [-1, 1]) {
        const half = Critter.create('mini', this.x + side * 4, side);
        half.y = this.y - 2;
        half.t = 1;
        game.critters.push(half);
        half.toss(power * 0.86, dir, game, by);
        half.vx += side * 26;
      }
      G.emit('split', { critter: this });
    }
  };
})();
