// The best score, remembered between visits.
(function () {
  const G = window.G;
  const KEY = 'thunk_feast_hi';

  G.Records = {
    best: +G.Storage.get(KEY, 0) || 0,
    isNewBest: false,
    submit(score) {
      if (score <= this.best) return;
      this.best = score;
      this.isNewBest = true;
      G.Storage.set(KEY, score);
    },
  };
})();
