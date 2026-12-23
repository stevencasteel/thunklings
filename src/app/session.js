// The player's side of a run: pausing, muting, the title menu, and what a press means between runs.
// The game itself never touches an input device; this is where the two meet.
(function () {
  const G = window.G;
  const { Game, Input, Records } = G;
  const READ_BEFORE_SKIPPING = 0.8; // seconds an ending stays up before a press can dismiss it

  const Session = (G.Session = {
    paused: false,
    selected: 0, // on the title: 0 = one player, 1 = two

    update(dt) {
      Input.poll();
      Game.t += dt; // the clock runs through pauses, so menus stay alive
      if (Input.key('KeyM')) G.emit('mute', { muted: G.Audio.toggleMute() });
      // a press that worked a menu is spent: it doesn't also make somebody jump
      if (!this.handleMenus(Input.menu()) && !this.paused) Game.step(dt);
      Input.endFrame();
    },
    // focus went elsewhere
    autoPause() { if (Game.state === 'play') this.paused = true; },

    // each returns true if the press was used
    handleMenus(press) {
      if (Game.state === 'title') return this.titleMenu(press);
      if (Game.state === 'play') return this.pauseMenu(press);
      return this.endingMenu(press);
    },
    titleMenu(press) {
      if (press.up || press.down || press.left || press.right) { this.selected = 1 - this.selected; G.emit('select'); }
      if (press.click !== null) this.selected = press.click > 0.5 ? 1 : 0;
      if (press.tap) this.selected = 0;
      if (!press.confirm && !press.tap && press.click === null) return false;
      Game.newRun(this.selected + 1);
      return true;
    },
    pauseMenu(press) {
      // any tap or click resumes: phones have no Esc, and clicking is how you come back to a window
      const toggle = this.paused ? press.pause || press.tap || press.click !== null : press.pause && Game.phase !== 'lost';
      if (toggle) { this.paused = !this.paused; G.emit('pause'); return true; }
      if (!this.paused || !Input.key('KeyQ')) return false;
      Records.submit(Game.score);
      Game.toTitle();
      return true;
    },
    endingMenu(press) {
      if (Game.phaseT <= READ_BEFORE_SKIPPING) return false;
      if (press.back) { Game.toTitle(); return true; }
      if (!press.confirm && !press.jump) return false;
      if (Game.state === 'won') Game.haveSeconds(); else Game.newRun(Game.playerCount);
      return true;
    },
  });

  Game.readInput = (index) => Input.player(index, Game.playerCount === 1);
  G.on('reset', () => { Session.paused = false; });
  G.on('title', () => { Session.selected = 0; });
})();
