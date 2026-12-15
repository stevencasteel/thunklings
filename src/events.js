// Tiny event bus. Game logic emits, presentation layers (fx, ui, audio) subscribe.
// A throwing handler is logged and skipped so one broken effect can't take the game down.
(function () {
  const G = (window.G = window.G || {});
  const subs = Object.create(null);

  G.on = function (name, fn) {
    (subs[name] || (subs[name] = [])).push(fn);
    return () => G.off(name, fn);
  };
  G.off = function (name, fn) {
    const l = subs[name];
    if (l) subs[name] = l.filter((f) => f !== fn);
  };
  G.emit = function (name, data) {
    const l = subs[name];
    if (!l) return;
    const d = data || {};
    for (const fn of l.slice()) {
      try { fn(d); } catch (err) { console.error('[thunk] handler for "' + name + '" failed:', err); }
    }
  };
})();
