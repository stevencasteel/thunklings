// Keys held now, and keys pressed since the last step.
(function () {
  const G = window.G;
  const held = new Set(), pressed = new Set();
  // game keys are kept from the browser (Firefox '/' quick-find, Space and arrow scrolling, ...)
  const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Slash', 'Enter', 'Numpad0', 'Backspace']);

  window.addEventListener('keydown', (e) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!held.has(e.code)) pressed.add(e.code);
    held.add(e.code);
    G.emit('gesture', { device: 'keyboard' });
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  G.Keyboard = {
    anyHeld: (codes) => codes.some((code) => held.has(code)),
    anyPressed: (codes) => codes.some((code) => pressed.has(code)),
    endFrame() { pressed.clear(); },
  };
})();
