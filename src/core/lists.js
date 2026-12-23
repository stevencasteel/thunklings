// List housekeeping that runs every step, so it must not allocate.
(function () {
  window.G.Lists = {
    // keep only the items that pass, in place and in order
    keep(list, passes) {
      let n = 0;
      for (let i = 0; i < list.length; i++) if (passes(list[i])) list[n++] = list[i];
      list.length = n;
    },
  };
})();
