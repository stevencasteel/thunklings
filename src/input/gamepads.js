// The first two connected gamepads, polled once per step.
(function () {
  const G = window.G;
  const now = [{}, {}], before = [{}, {}];

  function connected() {
    try { return [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter((p) => p && p.connected).slice(0, 2); } catch (e) { return []; /* blocked by the page we're embedded in */ }
  }
  function read(pad) {
    const x = pad.axes[0] || 0, y = pad.axes[1] || 0;
    const button = (n) => !!(pad.buttons[n] && pad.buttons[n].pressed);
    return {
      left: x < -0.4 || button(14), right: x > 0.4 || button(15), up: y < -0.5 || button(12), down: y > 0.5 || button(13),
      jump: button(0) || button(1), start: button(9), back: button(8),
    };
  }
  // a pad press only unlocks audio once the page has had a real user gesture (autoplay policy)
  const pageIsActive = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;

  const Gamepads = (G.Gamepads = {
    poll() {
      const pads = connected();
      for (let i = 0; i < 2; i++) {
        before[i] = now[i];
        now[i] = pads[i] ? read(pads[i]) : {};
        if (pads[i] && Object.keys(now[i]).some((button) => Gamepads.pressed(i, button)) && pageIsActive()) G.emit('gesture', { device: 'gamepad' });
      }
    },
    held: (i, button) => !!now[i][button],
    pressed: (i, button) => !!now[i][button] && !before[i][button],
    endFrame() { before[0] = now[0]; before[1] = now[1]; },
  });
})();
