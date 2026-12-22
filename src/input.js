// Keyboard + gamepad. Edge-triggered "pressed" flags are consumed once per fixed update.
(function () {
  const G = window.G;
  const down = new Set();
  const pressed = new Set();

  const BIND = [
    { left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'], jump: ['KeyW', 'Space', 'KeyJ'] },
    { left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], jump: ['ArrowUp', 'Enter', 'Numpad0', 'Slash'] },
  ];
  const DOWN_KEYS = ['KeyS', 'ArrowDown'];
  const JUMP_KEYS = [...new Set(BIND.flatMap((b) => b.jump))];
  // every bound key is kept from the browser (Firefox '/' quick-find, Space/arrow scrolling, ...)
  const BLOCK = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Slash', 'Enter', 'Numpad0', 'Backspace']);

  window.addEventListener('keydown', (e) => {
    if (BLOCK.has(e.code)) e.preventDefault();
    if (!down.has(e.code)) pressed.add(e.code);
    down.add(e.code); touch.used = false; // prompts follow whatever was used last
    G.Audio && G.Audio.init();
  });
  window.addEventListener('keyup', (e) => down.delete(e.code));
  window.addEventListener('blur', () => down.clear());
  let click = null; // mouse: horizontal position 0..1 of a click this frame
  window.addEventListener('pointerdown', (e) => { G.Audio && G.Audio.init(); if (e.pointerType === 'mouse') click = e.clientX / innerWidth; });

  // touch: drag anywhere on the left half to run, tap the right half to jump, tap again to dive
  const coarse = (q) => !!window.matchMedia && window.matchMedia(q).matches;
  const touch = { dir: 0, jump: false, tapped: false, any: false, used: coarse('(pointer: coarse)') && !coarse('(any-pointer: fine)'), id: null, x0: 0, jid: null };
  const T = { passive: false };
  window.addEventListener('touchstart', (e) => {
    e.preventDefault(); touch.used = touch.any = true; G.Audio && G.Audio.init();
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * 0.5) { touch.id = t.identifier; touch.x0 = t.clientX; } else { touch.jid = t.identifier; touch.jump = true; touch.tapped = true; }
    }
  }, T);
  window.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === touch.id) {
      const d = t.clientX - touch.x0; touch.dir = Math.abs(d) < 12 ? 0 : Math.sign(d);
      if (Math.abs(d) > 46) touch.x0 = t.clientX - Math.sign(d) * 46; // the stick follows the thumb
    }
  }, T);
  const lift = (e) => { for (const t of e.changedTouches) { if (t.identifier === touch.id) { touch.id = null; touch.dir = 0; } if (t.identifier === touch.jid) { touch.jid = null; touch.jump = false; } } };
  window.addEventListener('touchend', lift, T);
  window.addEventListener('touchcancel', lift, T);

  // gamepads
  const pad = [{}, {}], padPrev = [{}, {}];
  function readPads() {
    let pads = [];
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { /* blocked by the page we're embedded in */ }
    let slot = 0;
    for (let i = 0; i < pads.length && slot < 2; i++) {
      const p = pads[i];
      if (!p || !p.connected) continue;
      padPrev[slot] = pad[slot];
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
      const b = (n) => !!(p.buttons[n] && p.buttons[n].pressed);
      pad[slot] = {
        left: ax < -0.4 || b(14), right: ax > 0.4 || b(15),
        up: ay < -0.5 || b(12), down: ay > 0.5 || b(13),
        jump: b(0) || b(1), start: b(9), back: b(8),
      };
      // a pad press only unlocks audio once the page has had a real user gesture (autoplay policy)
      const ua = navigator.userActivation;
      if ((!ua || ua.hasBeenActive) && Object.keys(pad[slot]).some((k) => pad[slot][k] && !padPrev[slot][k])) G.Audio && G.Audio.init();
      slot++;
    }
    for (; slot < 2; slot++) { padPrev[slot] = pad[slot]; pad[slot] = {}; }
  }
  const padPressed = (i, k) => !!pad[i][k] && !padPrev[i][k];

  const any = (codes) => codes.some((c) => down.has(c));
  const anyPressed = (codes) => codes.some((c) => pressed.has(c));

  G.Input = {
    poll: readPads,
    touch,
    endFrame() { pressed.clear(); touch.tapped = touch.any = false; click = null; for (let i = 0; i < 2; i++) padPrev[i] = pad[i]; },
    key: (code) => pressed.has(code),
    // solo: player 1 accepts both keyboard layouts
    player(i, solo) {
      const sets = solo ? [BIND[0], BIND[1]] : [BIND[i]];
      const r = { left: false, right: false, down: false, downPressed: false, jump: false, jumpPressed: false };
      for (const s of sets) {
        r.left ||= any(s.left); r.right ||= any(s.right); r.down ||= any(s.down); r.downPressed ||= anyPressed(s.down);
        r.jump ||= any(s.jump); r.jumpPressed ||= anyPressed(s.jump);
      }
      const pads = solo ? [0, 1] : [i];
      for (const pi of pads) {
        const p = pad[pi];
        r.left ||= !!p.left; r.right ||= !!p.right; r.down ||= !!p.down; r.downPressed ||= padPressed(pi, 'down');
        r.jump ||= !!p.jump; r.jumpPressed ||= padPressed(pi, 'jump');
      }
      if (i === 0) { r.left ||= touch.dir < 0; r.right ||= touch.dir > 0; r.jump ||= touch.jump; r.jumpPressed ||= touch.tapped; }
      return r;
    },
    menu() {
      const pp = (k) => padPressed(0, k) || padPressed(1, k);
      return {
        up: anyPressed(['KeyW', 'ArrowUp']) || pp('up'),
        down: anyPressed(DOWN_KEYS) || pp('down'),
        left: anyPressed(['KeyA', 'ArrowLeft']) || pp('left'),
        right: anyPressed(['KeyD', 'ArrowRight']) || pp('right'),
        confirm: anyPressed(['Space', 'Enter', 'KeyJ']) || pp('jump') || pp('start'),
        // any player's JUMP (incl. W / Up, which navigate menus): for "press jump" prompts
        jump: anyPressed(JUMP_KEYS) || pp('jump') || touch.any || click !== null,
        tap: touch.any, // anywhere, unlike the in-game tap
        click,
        back: anyPressed(['Escape', 'Backspace']) || pp('back'),
        pause: anyPressed(['Escape', 'KeyP']) || pp('start'),
      };
    },
  };
})();
