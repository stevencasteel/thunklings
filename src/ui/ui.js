// Which parts of the interface are on screen right now, in drawing order.
(function () {
  const G = window.G;
  const { Hud, Messages, Screens, Images, Game, Session } = G;

  G.UI = {
    update(dt) {
      Messages.update(dt);
      Hud.update(dt);
    },
    draw(c) {
      const { state, t } = Game;
      if (!Images.ready) { Screens.loading(c); return; }
      if (state === 'title') { Screens.title(c, t); return; }
      Screens.gifts(c, t);
      if (!Session.paused) Messages.drawShouts(c);
      Screens.snore(c, t);
      if (state === 'over') { Screens.gameOver(c, t); return; }
      if (state === 'won') { Screens.won(c, t); return; }
      Hud.draw(c, t);
      if (Session.paused) { Screens.pause(c); return; }
      if (Messages.showsBanner) Messages.drawBanner(c, t); else Screens.lesson(c);
      Messages.drawToast(c);
    },
  };
})();
