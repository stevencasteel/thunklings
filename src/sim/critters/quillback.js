// Quillback: bops you on contact. The first thunk flips it, the second serves it.
(function () {
  const { Critter, Maths } = window.G;

  Critter.species.quill = class Quillback extends Critter {
    get softByNature() { return false; }
    get dazeTime() { return 4; }
    prowl(game) {
      for (const p of game.players) {
        const near = p.grounded && !p.perch && p.state === 'ok' && Math.abs(p.x - this.x) < 13;
        if (near && p.bop(Maths.sign(p.x - this.x), 7)) this.stretch(1.3, 0.75);
      }
      return true;
    }
    toss(power, dir, game, by = null) {
      const push = power / (0.55 + 0.45 * this.spec.weight);
      this.soft = this.state === 'dazed'; // belly up
      this.launch(this.soft ? push : power * 0.5, push, dir, game, by);
    }
  };
})();
