#!/usr/bin/env node
// One verification gate. Everything runs side by side and any failure fails the gate:
//   syntax and script list, lint, screenshots of every scenario, bots playing whole runs in the
//   browser, staged scenes for every bug that got fixed, and the headless balance runs. Zero console errors, failed requests or stuck runs.
//   node tools/qa/check.js [outDir]
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const out = process.argv[2] || path.join(ROOT, 'qa-out');
const qa = (f) => path.join(__dirname, f);

const run = (name, args) => new Promise((done) => {
  const p = spawn(process.execPath, args, { cwd: ROOT }); let log = '';
  p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  p.on('close', (code) => { console.log(`\n== ${name}: ${code ? 'FAILED' : 'ok'}\n${log.trim()}`); done(!code); });
});

const scripts = [...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
const missing = scripts.filter((s) => !fs.existsSync(path.join(ROOT, s)));
const unlisted = fs.readdirSync(path.join(ROOT, 'src')).filter((f) => f.endsWith('.js') && !scripts.includes('src/' + f));
if (missing.length || unlisted.length) { console.error(`index.html is out of step with src/: missing ${missing}, not loaded ${unlisted}`); process.exit(1); }

Promise.all([
  run('lint', [qa('node_modules/eslint/bin/eslint.js'), '--max-warnings', '0', '-c', 'tools/qa/eslint.config.js', 'src', 'tools/promo.js', 'tools/qa/capture.js', 'tools/qa/check.js', 'tools/qa/balance.js', 'tools/qa/rules.js']),
  run('rules that once broke', [qa('rules.js')]),
  run('screenshots', [qa('capture.js'), out, '--no-soak']),
  run('whole runs in the browser', [qa('capture.js'), path.join(out, 'soak'), '--soak-only']),
  run('balance, 1 player', [qa('balance.js'), '1', '0.4', '12']),
  run('balance, 2 players', [qa('balance.js'), '2', '0.4', '10']),
]).then((ok) => { const pass = ok.every(Boolean); console.log(pass ? '\nGATE PASSED' : '\nGATE FAILED'); process.exit(pass ? 0 : 1); });
