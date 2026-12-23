// Touch: drag anywhere on the left half to run, tap the right half to jump, tap again to dive.
// Mouse: clicks work the menus.
(function () {
  const G = window.G;
  const DEAD_ZONE = 12, STICK_LENGTH = 46; // px of thumb travel
  const active = { passive: false };
  let runThumb = null, jumpThumb = null, stickX = 0;

  const Pointer = (G.Pointer = {
    dir: 0, jump: false,     // held now
    jumpTapped: false,       // since the last step: a tap on the jump side,
    tapped: false,           // a tap anywhere,
    click: null,             // or a mouse click, as its position across the window (0..1)
    endFrame() { this.jumpTapped = this.tapped = false; this.click = null; },
  });

  window.addEventListener('pointerdown', (e) => {
    G.emit('gesture', { device: 'pointer' });
    if (e.pointerType === 'mouse') Pointer.click = e.clientX / innerWidth;
  });
  window.addEventListener('touchstart', (e) => {
    e.preventDefault();
    Pointer.tapped = true;
    G.emit('gesture', { device: 'touch' });
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * 0.5) { runThumb = t.identifier; stickX = t.clientX; } else { jumpThumb = t.identifier; Pointer.jump = Pointer.jumpTapped = true; }
    }
  }, active);
  window.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier !== runThumb) continue;
      const pull = t.clientX - stickX;
      Pointer.dir = Math.abs(pull) < DEAD_ZONE ? 0 : Math.sign(pull);
      if (Math.abs(pull) > STICK_LENGTH) stickX = t.clientX - Math.sign(pull) * STICK_LENGTH; // the stick follows the thumb
    }
  }, active);
  const lift = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === runThumb) { runThumb = null; Pointer.dir = 0; }
      if (t.identifier === jumpThumb) { jumpThumb = null; Pointer.jump = false; }
    }
  };
  window.addEventListener('touchend', lift, active);
  window.addEventListener('touchcancel', lift, active);
})();
