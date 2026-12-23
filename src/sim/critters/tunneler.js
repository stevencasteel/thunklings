// Tunneler: too heavy for a small thunk, so go and find some height.
(function () {
  const G = window.G;
  const { Critter } = G;

  Critter.species.mole = class Tunneler extends Critter {
    shrugOff(power) { if (power > 3) G.emit('tooHeavy', { critter: this }); }
  };
})();
