// Rimecrawler: leaves ice behind it, and ice stops waves.
(function () {
  const { Critter, Drum } = window.G;

  Critter.species.rime = class Rimecrawler extends Critter {
    prowl() { Drum.freeze(this.x - this.dir * 4, 5, 6); return true; }
  };
})();
