// Crisp UI layer (drawn after the world, without camera shake, logical 480x270 coords):
// HUD, banners, toasts, floating score text, threat cards, shop, pause, title, help, end screens.
// Menu/shop *logic* lives in game.js; this file only reads game state and draws it.
(function () {
  const G = window.G;
  const W = G.W, H = G.H;

  const FONT = (s, w = 800) => `${w} ${s}px "Trebuchet MS", "Avenir Next", "Segoe UI", sans-serif`;
  function text(c, str, x, y, o = {}) {
    c.font = FONT(o.size || 8, o.weight || 800);
    c.textAlign = o.align || 'left';
    c.textBaseline = o.base || 'top';
    if (o.outline !== false) { c.lineWidth = o.lw || 2.2; c.strokeStyle = o.stroke || '#120a1c'; c.lineJoin = 'round'; c.strokeText(str, x, y); }
    c.fillStyle = o.color || '#fff';
    c.fillText(str, x, y);
  }

  G.UI = {
    text, FONT,
    floaters: [],

    // floating score / status text in world coords
    pop(x, y, str, col) { this.floaters.push({ x, y, str, col, t: 0 }); },
    update(dt) {
      for (const f of this.floaters) f.t += dt;
      this.floaters = this.floaters.filter((f) => f.t < 1.1);
    },
    clear() { this.floaters = []; },

    draw(c) {
      const g = G.Game, t = g.t;
      if (g.state === 'title') return this.drawTitle(c);
      if (g.state === 'help') return this.drawHelp(c);
      for (const f of this.floaters) {
        c.globalAlpha = Math.min(1, (1.1 - f.t) * 3);
        text(c, f.str, f.x, f.y - f.t * 18, { size: 6, align: 'center', color: f.col, lw: 2 });
      }
      c.globalAlpha = 1;
      this.drawHUD(c);
      if (g.state === 'play' && g.bannerT > 0) {
        const a = Math.min(1, g.bannerT * 2, (2.6 - g.bannerT) * 4);
        c.globalAlpha = a;
        text(c, g.def.boss ? 'FINAL WAVE' : g.def.bonus ? 'BONUS' : `WAVE ${g.wave + 1}`, W / 2, 92, { size: 16, align: 'center', color: '#ffd166', lw: 3 });
        text(c, g.def.title, W / 2, 112, { size: 8, align: 'center', color: '#e9ddff' });
        if (g.loop) text(c, `LOOP ${g.loop + 1}`, W / 2, 124, { size: 6, align: 'center', color: '#ff8fb0' });
        c.globalAlpha = 1;
      }
      if (g.state === 'play' && g.def.bonus) {
        text(c, `${Math.max(0, g.bonusT).toFixed(1)}s   ${g.bonusGot}/${g.bonusTotal}`, W / 2, 22, { size: 8, align: 'center', color: '#ffd34a' });
      }
      if (g.state === 'clear') {
        text(c, g.def.boss ? 'THE HOLLOW KING FALLS!' : g.def.bonus ? 'BONUS OVER' : 'WAVE CLEAR!', W / 2, 100, { size: 16, align: 'center', color: '#7dffb0', lw: 3 });
      }
      if (g.toastT > 0) { c.globalAlpha = Math.min(1, g.toastT * 3); text(c, g.toast, W / 2, 34, { size: 7, align: 'center', color: '#ff8fb0' }); c.globalAlpha = 1; }
      if (g.state === 'card') this.drawCard(c);
      if (g.state === 'shop') this.drawShop(c);
      if (g.paused) this.drawPanel(c, 'PAUSED', ['ESC / P  resume', 'Q  quit to title', 'M  mute']);
      if (g.state === 'gameover') {
        this.dim(c, 0.6);
        text(c, 'GAME OVER', W / 2, 96, { size: 22, align: 'center', color: '#ff6b5a', lw: 4 });
        text(c, `SCORE ${g.teamScore}`, W / 2, 128, { size: 9, align: 'center' });
        text(c, `BEST ${g.hiscore}`, W / 2, 142, { size: 7, align: 'center', color: '#ffd166' });
        if (g.goT > 1.2 && Math.floor(t * 2) % 2) text(c, 'PRESS JUMP', W / 2, 170, { size: 7, align: 'center', color: '#b9a6c9' });
      }
      if (g.state === 'victory') {
        this.dim(c, 0.5);
        text(c, 'REALM CLEARED!', W / 2, 80, { size: 20, align: 'center', color: '#7dffb0', lw: 4 });
        text(c, `SCORE ${g.teamScore}`, W / 2, 112, { size: 9, align: 'center' });
        text(c, 'But the Hollow stirs again... faster, angrier.', W / 2, 132, { size: 7, align: 'center', color: '#e9ddff' });
        if (g.victoryT > 2 && Math.floor(t * 2) % 2) text(c, `PRESS JUMP FOR LOOP ${g.loop + 2}`, W / 2, 160, { size: 7, align: 'center', color: '#ffd166' });
      }
    },
    dim(c, a) { c.fillStyle = `rgba(8,4,16,${a})`; c.fillRect(0, 0, W, H); },
    drawPanel(c, title, lines) {
      this.dim(c, 0.55);
      c.fillStyle = 'rgba(30,20,50,0.95)'; G.Art.rr(c, W / 2 - 90, 80, 180, 30 + lines.length * 12, 6); c.fill();
      c.strokeStyle = '#6b5a9a'; c.lineWidth = 1; c.stroke();
      text(c, title, W / 2, 88, { size: 11, align: 'center', color: '#ffd166' });
      lines.forEach((l, i) => text(c, l, W / 2, 106 + i * 12, { size: 7, align: 'center', color: '#e9ddff' }));
    },
    drawHUD(c) {
      const g = G.Game, A = G.Art;
      c.fillStyle = 'rgba(8,4,16,0.55)'; c.fillRect(0, 0, W, 13);
      g.players.forEach((p, i) => {
        const pal = A.playerPalette[i];
        const x = i === 0 ? 6 : W - 6;
        const al = i === 0 ? 'left' : 'right';
        text(c, `${i === 0 ? 'P1' : 'P2'} ${String(p.score).padStart(7, '0')}`, x, 2.5, { size: 7, align: al, color: p.out ? '#666' : pal.light });
        if (p.combo > 1 && p.comboT > 0) text(c, `COMBO x${Math.min(8, 2 ** (p.combo - 1))}`, x, 14, { size: 6, align: al, color: '#ffd166' });
      });
      const mid = W / 2;
      text(c, g.def.boss ? 'BOSS' : `WAVE ${g.wave + 1}/${G.WAVES.length}`, mid - 4, 2.5, { size: 7, align: 'right', color: '#e9ddff' });
      // lives
      c.fillStyle = '#ff6b8a';
      for (let i = 0; i < Math.min(g.lives, 6); i++) { const hx = mid + 4 + i * 7; c.beginPath(); c.arc(hx + 1.5, 5, 1.6, 0, 7); c.arc(hx + 4.5, 5, 1.6, 0, 7); c.moveTo(hx, 5.5); c.lineTo(hx + 3, 9); c.lineTo(hx + 6, 5.5); c.fill(); }
      if (g.lives > 6) text(c, `+${g.lives - 6}`, mid + 46, 2.5, { size: 6, color: '#ff6b8a' });
      // coins
      const cx = g.nPlayers === 1 ? W - 70 : mid + 58;
      c.fillStyle = '#ffd34a'; c.beginPath(); c.ellipse(cx + 3, 6.5, 3, 3.5, 0, 0, 7); c.fill();
      text(c, `${g.coins}`, cx + 8, 2.5, { size: 7, color: '#ffd34a' });
      if (g.nPlayers === 1) text(c, `HI ${g.hiscore}`, W - 6, 2.5, { size: 7, align: 'right', color: '#b9a6c9' });
      // boss bar
      const b = g.boss;
      if (b && !b.dead) {
        const bw = 160, bx = W / 2 - bw / 2, by = H - 9;
        c.fillStyle = 'rgba(8,4,16,0.7)'; c.fillRect(bx - 2, by - 2, bw + 4, 7);
        c.fillStyle = '#8a2f3f'; c.fillRect(bx, by, bw * (b.hp / b.maxHp), 3);
        for (let i = 0; i < g.diff.crack; i++) { c.fillStyle = i < b.crack ? '#ffd166' : '#3a2a4a'; c.fillRect(bx + i * 10, by + 3.5, 8, 1.5); }
        text(c, 'GORGEMAW', W / 2, by - 10, { size: 6, align: 'center', color: '#ff8fb0' });
      }
      text(c, 'M mute  ESC pause', W - 4, H - 8, { size: 5, align: 'right', color: 'rgba(200,190,220,0.4)', outline: false });
    },
    drawCard(c) {
      const g = G.Game, A = G.Art;
      const type = g.cards[0];
      this.dim(c, 0.55);
      c.fillStyle = 'rgba(30,20,50,0.96)'; A.rr(c, W / 2 - 120, 70, 240, 110, 8); c.fill();
      c.strokeStyle = '#ffd166'; c.lineWidth = 1; c.stroke();
      text(c, 'NEW THREAT', W / 2, 78, { size: 7, align: 'center', color: '#ff8fb0' });
      const isBoss = type === 'boss';
      const name = isBoss ? G.BOSS.name : G.ENEMIES[type].name;
      const tip = isBoss ? G.BOSS.tip : G.ENEMIES[type].tip;
      text(c, name, W / 2, 90, { size: 14, align: 'center', color: '#ffd166', lw: 3 });
      c.save(); c.translate(W / 2, 148); c.scale(isBoss ? 0.9 : 2.5, isBoss ? 0.9 : 2.5);
      if (isBoss && A.bossPreview) A.bossPreview(c, g.t);
      else if (isBoss) A.boss(c, { x: -30, y: -40, w: 60, h: 40, dir: 1, state: 'walk', onGround: true, anim: g.t, phase: 1, crack: 0, wobble: 0, mouth: Math.sin(g.t * 2) > 0.5 ? 1 : 0, flash: 0, invuln: 0 }, g.t);
      else A.enemyPreview(c, type, 0, 0, g.t);
      c.restore();
      text(c, tip, W / 2, 156, { size: 6.5, align: 'center', color: '#e9ddff' });
      if (g.cardT > 0.35 && Math.floor(g.t * 2) % 2) text(c, 'PRESS JUMP', W / 2, 168, { size: 6, align: 'center', color: '#b9a6c9' });
    },
    drawShop(c) {
      const g = G.Game, A = G.Art;
      this.dim(c, 0.7);
      c.fillStyle = 'rgba(30,20,50,0.97)'; A.rr(c, W / 2 - 140, 30, 280, 210, 8); c.fill();
      c.strokeStyle = '#ffd34a'; c.lineWidth = 1; c.stroke();
      text(c, "THE GLIMMER-TRADER'S NOOK", W / 2, 38, { size: 10, align: 'center', color: '#ffd34a' });
      text(c, `GLIMMERS: ${g.coins}     LIVES: ${g.lives}     QUAKE: ${g.quake}/3`, W / 2, 54, { size: 7, align: 'center', color: '#e9ddff' });
      g.shopItems().forEach((it, i) => {
        const y = 70 + i * 21, sel = i === g.shopIdx;
        if (sel) { c.fillStyle = 'rgba(255,211,74,0.15)'; c.fillRect(W / 2 - 132, y - 2, 264, 19); }
        const col = !it.ok ? '#6a6080' : sel ? '#fff' : '#cfc3e8';
        text(c, (sel ? '> ' : '  ') + it.name, W / 2 - 126, y, { size: 8, color: col });
        text(c, it.desc, W / 2 - 112, y + 9.5, { size: 5.5, color: '#9a8cb8', outline: false });
        if (!it.done) text(c, it.ok ? `${it.cost}` : 'MAX', W / 2 + 126, y + 3, { size: 8, align: 'right', color: !it.ok ? '#6a6080' : g.coins >= it.cost ? '#ffd34a' : '#ff6b5a' });
      });
      if (g.shopMsg) text(c, g.shopMsg, W / 2, 226, { size: 7, align: 'center', color: '#7dffb0' });
    },
    drawTitle(c) {
      const g = G.Game, t = g.t;
      if (G.IMG && G.IMG.logo) {
        const L = G.IMG.logo, lw = 220, lh = lw * L.height / L.width;
        c.drawImage(L, W / 2 - lw / 2, 40 - lh / 2 + Math.sin(t * 2) * 2, lw, lh);
        return this.drawTitleMenu(c);
      }
      const word = 'THUNKLINGS';
      c.font = FONT(34, 900); c.textBaseline = 'top'; c.textAlign = 'left';
      const total = c.measureText(word).width;
      let x = W / 2 - total / 2;
      for (let i = 0; i < word.length; i++) {
        const ch = word[i], w = c.measureText(ch).width;
        const y = 34 + Math.sin(t * 3 + i * 0.6) * 3;
        c.lineWidth = 6; c.strokeStyle = '#120a1c'; c.lineJoin = 'round'; c.strokeText(ch, x, y);
        const gr = c.createLinearGradient(0, y, 0, y + 34);
        gr.addColorStop(0, '#ffe08a'); gr.addColorStop(0.55, '#ffb347'); gr.addColorStop(1, '#d8602a');
        c.fillStyle = gr; c.fillText(ch, x, y);
        x += w;
      }
      this.drawTitleMenu(c);
    },
    drawTitleMenu(c) {
      const g = G.Game;
      text(c, 'BONK  ·  KICK  ·  SURVIVE THE HOLLOW', W / 2, 74, { size: 7, align: 'center', color: '#b9a6c9' });
      const opts = ['1 PLAYER', '2 PLAYERS (CO-OP)', `DIFFICULTY: < ${g.diff.label} >`, 'HOW TO PLAY'];
      opts.forEach((o, i) => {
        const sel = i === g.menuIdx;
        text(c, sel ? `▶ ${o} ◀` : o, W / 2, 104 + i * 15, { size: sel ? 10 : 8, align: 'center', color: sel ? '#ffd166' : '#cfc3e8' });
      });
      text(c, `HI ${g.hiscore}`, W / 2, 168, { size: 7, align: 'center', color: '#7dffb0' });
      text(c, 'P1: A/D move · W/SPACE jump      P2: ARROWS · UP jump      Gamepads supported', W / 2, 256, { size: 5.5, align: 'center', color: '#8a7caa', outline: false });
    },
    drawHelp(c) {
      this.dim(c, 0.75);
      const L = [
        ['HOW TO PLAY', '#ffd166'],
        ['Critters crawl out of the top burrows and work their way down.', ''],
        ["You can't stomp them. Jump into the ledge UNDER a critter to bonk it.", ''],
        ['Bonked critters flip over. Touch them to KICK them away.', ''],
        ['Wait too long and they wake up angrier and faster.', ''],
        ['Kicked critters smash others: chain kicks for x2, x4, x8 points.', ''],
        ['Bonk the QUAKE STONE (center) to flip every grounded critter. 3 uses.', ''],
        ['Collect glimmers. Spend them in the shop after bonus waves.', ''],
        ['Gems: blue SHIELD · green SWIFT · purple MEGA BONK · orange QUAKE', ''],
        ['The left and right edges wrap around.', ''],
        ['Survive 11 waves, then topple GORGEMAW, the Hollow King.', '#ff8fb0'],
        ['', ''],
        ['PRESS JUMP TO GO BACK', '#b9a6c9'],
      ];
      L.forEach(([s, col], i) => text(c, s, W / 2, 28 + i * 16, { size: i === 0 ? 12 : 7, align: 'center', color: col || '#e9ddff' }));
    },
  };
})();
