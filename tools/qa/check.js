#!/usr/bin/env node
// One verification gate: syntax check every script, lint, then a headless smoke capture
// (all scenarios + bots playing whole runs) that must finish with zero console/page errors and zero failed requests.
//   node tools/qa/check.js [outDir]
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const out = process.argv[2] || path.join(ROOT, 'qa-out');
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, Object.assign({ stdio: 'inherit', cwd: ROOT }, opts));

const step = (name, fn) => {
  process.stdout.write(`\n== ${name}\n`);
  try { fn(); } catch (e) { console.error(`\nGATE FAILED at: ${name}`); process.exit(1); }
};

step('syntax', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  for (const s of scripts) {
    if (!fs.existsSync(path.join(ROOT, s))) throw new Error('index.html references missing ' + s);
    run(process.execPath, ['--check', s]);
  }
  const listed = new Set(scripts.map((s) => path.basename(s)));
  for (const f of fs.readdirSync(path.join(ROOT, 'src'))) if (f.endsWith('.js') && !listed.has(f)) throw new Error(`src/${f} is not loaded by index.html`);
  console.log(`${scripts.length} scripts ok`);
});
// with -c, ESLint's base path is the cwd (repo root), so src/ is in scope
step('lint', () => run(path.join(__dirname, 'node_modules', '.bin', 'eslint'), ['--max-warnings', '0', '-c', 'tools/qa/eslint.config.js', 'src', 'tools/qa/capture.js', 'tools/qa/check.js', 'tools/qa/balance.js']));
step('capture + soak', () => run(process.execPath, [path.join(__dirname, 'capture.js'), out]));
console.log('\nGATE PASSED');
