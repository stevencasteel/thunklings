#!/usr/bin/env node
// Stages store art and screenshots with the game's own renderer, so promo always shows the real game.
//   node tools/promo.js            writes promo/*.jpg, promo/itch-banner.png and promo/screens/*.jpg
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'promo');

// the money shot: one lash through a whole crowd, one Thunkling having regrets
function stage() {
  const G = window.G, g = QA.begin(6, 2, { score: 0 });
  G.UI.draw = () => {}; g.king.x = 262; g.king.homeX = 262; g.king.dir = -1;
  ['grub', 'blob', 'mole', 'grub', 'quill', 'grub'].forEach((t, i) => QA.put(t, 122 + i * 13, 1, t === 'quill' ? { state: 'dazed', dazeT: 3, soft: true } : {}));
  g.players[1].x = 340; g.players[1].dir = -1;
  QA.air(g.players[0], 96, 84); g.players[0].startSlam(g);
  QA.until(() => g.king.tongue && g.king.tongue.caught.length >= 4, 3); G.FX.parts = G.FX.parts.filter((p) => p.k !== 'spark');
  G.UI.words = []; QA.render();
}

const SHOTS = { mouthful: '04_mouthful', hangry: '07_hangry', caught: '06_swallowed', burp: '09_burp', gifts: '10_gifts', coop: '11_coop_rush' };
const ART = [ // file, width, height, crop height in game pixels, crop centre x, crop bottom, logo width (share), quality
  ['itch-cover.jpg', 1260, 1000, 186, 196, 226, 0.8, 0.9],
  ['og-image.jpg', 1200, 630, 172, 196, 226, 0.52, 0.88],
  ['key-art.jpg', 1920, 1080, 184, 200, 226, 0.5, 0.9],
  ['itch-embed-bg.jpg', 960, 540, 150, 200, 226, 0, 0.88], // sits behind itch's Run button, so no wordmark
];

(async () => {
  const srv = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.end(fs.readFileSync(f));
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => srv.on('listening', ok));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 2592, height: 1458 } });
  await page.goto(`http://127.0.0.1:${srv.address().port}/index.html?qa=1`);
  await page.evaluate(() => QA.ready());
  const save = (f, url) => fs.writeFileSync(path.join(OUT, f), Buffer.from(url.split(',')[1], 'base64'));
  fs.mkdirSync(path.join(OUT, 'screens'), { recursive: true });
  for (const [name, sc] of Object.entries(SHOTS)) {
    save(`screens/${name}.jpg`, await page.evaluate((s) => {
      QA.run(s); const o = document.createElement('canvas'); o.width = 1920; o.height = 1080;
      const c = o.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(G.Main.canvas, 0, 0, 1920, 1080); return o.toDataURL('image/jpeg', 0.86);
    }, sc));
  }
  await page.evaluate(() => QA.restore());
  await page.evaluate(`(${stage})()`);
  for (const [file, w, h, ch, cx, bottom, logo, q] of ART) {
    save(file, await page.evaluate(([w, h, ch, cx, bottom, logo, q]) => {
      const o = document.createElement('canvas'); o.width = w; o.height = h;
      const c = o.getContext('2d'), src = G.Main.canvas, S = src.width / G.W, cw = (ch * w) / h;
      const x = Math.max(0, Math.min(G.W - cw, cx - cw / 2));
      c.imageSmoothingQuality = 'high'; c.drawImage(src, x * S, (bottom - ch) * S, cw * S, ch * S, 0, 0, w, h);
      const top = c.createLinearGradient(0, 0, 0, h * 0.5); top.addColorStop(0, 'rgba(12,5,26,0.72)'); top.addColorStop(1, 'rgba(12,5,26,0)'); c.fillStyle = top; c.fillRect(0, 0, w, h * 0.5);
      if (!logo) { c.fillStyle = 'rgba(12,5,26,0.3)'; c.fillRect(0, 0, w, h); return o.toDataURL('image/jpeg', q); }
      const im = G.IMG.logo, lw = w * logo, lh = (lw * im.height) / im.width; c.drawImage(im, (w - lw) / 2, h * 0.03, lw, lh);
      return o.toDataURL('image/jpeg', q);
    }, [w, h, ch, cx, bottom, logo, q]));
  }
  // the wordmark on its own, for the itch page header
  const b = await page.evaluate(() => { const o = document.createElement('canvas'); o.width = 1200; o.height = 342; o.getContext('2d').drawImage(G.IMG.logo, 0, 0); return o.toDataURL('image/png'); });
  save('itch-banner.png', b);
  await browser.close(); srv.close();
  console.log('promo art written');
})().catch((e) => { console.error(e); process.exit(1); });
