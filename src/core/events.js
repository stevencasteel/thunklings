// The event bus. The simulation emits, presentation (render, effects, ui, audio) listens.
// A throwing handler is logged and skipped, so one broken effect can't take the game down.
(function () {
  const G = (window.G = window.G || {});
  const handlers = Object.create(null);

  // names: one event, or several separated by spaces
  G.on = function (names, handler) {
    for (const name of names.split(' ')) handlers[name] = [...(handlers[name] || []), handler]; // copied, so emit can iterate safely
  };
  G.emit = function (name, data = {}) {
    const list = handlers[name];
    if (!list) return;
    for (const handler of list) {
      try { handler(data); } catch (err) { console.error(`[thunk] handler for "${name}" failed:`, err); }
    }
  };
})();
