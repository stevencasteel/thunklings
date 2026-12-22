#!/usr/bin/env node
// Deterministic visual + telemetry capture for Thunklings.
//
//   node tools/qa/capture.js [outDir] [--only=04_mouthful,07_hangry] [--no-soak]
//
// Serves the repo on a random local port, opens index.html?qa=1 in headless Chromium at
// 1920x1080 (4x), runs every QA scenario (src/qa.js), saves NN_name.png per
// scenario plus telemetry.json, and exits non-zero on any console/page error or failed request.
// Playwright must be resolvable (it is preinstalled in the cloud sandbox; locally: npm i -g playwright).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const outDir = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, 'qa-out'));
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const doSoak = !args.includes('--no-soak');
const soakOnly = args.includes('--soak-only');
const seed = +((args.find((a) => a.startsWith('--seed=')) || '').slice(7)) || 1337;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(req.url.split('?')[0]);
      const f = path.join(ROOT, u === '/' ? 'index.html' : u);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const srv = await serve();
  const port = srv.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });

  const consoleErrors = [], consoleWarnings = [], pageErrors = [], failedRequests = [], badResponses = [], harnessWarnings = [];
  let phase = 'game';
  const bytes = { total: 0, byType: {} };
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
    else if (m.type() === 'warning') (phase === 'perf' ? harnessWarnings : consoleWarnings).push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(String(e.stack || e)));
  page.on('requestfailed', (r) => failedRequests.push(`${r.url()} ${r.failure() && r.failure().errorText}`));
  page.on('response', async (r) => {
    if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`);
    try {
      const b = await r.body();
      const ext = path.extname(new URL(r.url()).pathname).slice(1) || 'html';
      bytes.total += b.length; bytes.byType[ext] = (bytes.byType[ext] || 0) + b.length;
    } catch (e) { /* redirects etc. */ }
  });

  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/index.html?qa=1&seed=${seed}`, { waitUntil: 'load' });
  const assets = await page.evaluate(() => window.QA.ready());
  const loadMs = Date.now() - t0;

  const all = await page.evaluate(() => window.QA.scenarios());
  const list = soakOnly ? [] : only.length ? all.filter((s) => only.includes(s.name)) : all;
  const shots = [];
  for (const sc of list) {
    let snap;
    try {
      snap = await page.evaluate((n) => window.QA.run(n), sc.name);
    } catch (e) {
      snap = { scenario: sc.name, note: sc.note, harnessError: String(e.message || e) };
      pageErrors.push(`[scenario ${sc.name}] ${e.message || e}`);
    }
    const file = `${sc.name}.png`;
    await page.screenshot({ path: path.join(outDir, file) });
    shots.push(Object.assign({ file }, snap));
    process.stdout.write(`  shot ${file}\n`);
  }

  // perf: realtime-equivalent frame cost in the busiest combat scenario
  let perf = null;
  phase = 'perf'; // the perf probe reads pixels back every frame; Chromium warns about that
  if (!soakOnly) try {
    perf = await page.evaluate(() => { window.QA.run('11_coop_rush'); return window.QA.perf(240); });
  } catch (e) { pageErrors.push(`[perf] ${e.message || e}`); }
  await page.waitForTimeout(50);
  phase = 'game';

  let soak = null;
  if (doSoak) {
    try { soak = await page.evaluate(() => window.QA.soak(4)); } catch (e) { pageErrors.push(`[soak] ${e.message || e}`); }
  }
  if (soak) for (const r of soak.runs) if (r.end === 'play') pageErrors.push(`[soak] ${r.players}P skill ${r.skill} never finished (stuck at course ${r.course})`);
  const inPage = await page.evaluate(() => window.QA.log);
  const canvas = await page.evaluate(() => ({ width: window.G.Main.canvas.width, height: window.G.Main.canvas.height, scale: window.G.Main.scale }));
  await browser.close();
  srv.close();

  const errorCount = consoleErrors.length + pageErrors.length + failedRequests.length + badResponses.length;
  const telemetry = {
    generatedAt: new Date().toISOString(),
    viewport: '1920x1080 @1x (headless Chromium, software raster)',
    seed, canvas,
    summary: {
      consoleErrors: consoleErrors.length, pageErrors: pageErrors.length, consoleWarnings: consoleWarnings.length,
      failedRequests: failedRequests.length + badResponses.length, scenarios: shots.length,
      harnessErrors: shots.filter((s) => s.harnessError).length,
    },
    consoleErrors, pageErrors, consoleWarnings, failedRequests: failedRequests.concat(badResponses),
    harnessWarnings, // emitted by the perf probe's per-frame pixel readback, not by the game
    inPageLog: inPage,
    load: { ms: loadMs, assets, transferredBytes: bytes.total, bytesByType: bytes.byType },
    perf, soak, shots,
  };
  fs.writeFileSync(path.join(outDir, 'telemetry.json'), JSON.stringify(telemetry, null, 2));
  console.log(`capture: ${shots.length} shots -> ${outDir}`);
  console.log(`errors: console=${consoleErrors.length} page=${pageErrors.length} requests=${failedRequests.length + badResponses.length}  warnings=${consoleWarnings.length}`);
  if (perf) console.log(`perf: frame avg ${perf.frameMs.avg} ms  p95 ${perf.frameMs.p95} ms (update ${perf.updateMs.avg} / render ${perf.renderMs.avg})`);
  if (soak) console.log(`soak: errors ${soak.errorsDuringSoak}\n` + soak.runs.map((r) => `  ${r.players}P skill ${r.skill}: ${r.end} at course ${r.course}, ${r.seconds}s, score ${r.score}, best x${r.bestMouthful}, swallowed ${r.swallowed}, rampages ${r.rampages}`).join('\n'));
  for (const e of [...consoleErrors, ...pageErrors, ...failedRequests, ...badResponses].slice(0, 10)) console.log('  ! ' + e.split('\n')[0]);
  process.exit(errorCount || pageErrors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
