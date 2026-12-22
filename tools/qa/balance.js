#!/usr/bin/env node
// Headless balance runs: the real rules in Node, no browser, a bot at the drums.
//   node tools/qa/balance.js [players=1] [skill 0..1 = 0.4] [runs=20]
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const SRC = path.resolve(__dirname, '..', '..', 'src');

function make(seed) {
  let s = seed >>> 0;
  const M = {};
  for (const k of Object.getOwnPropertyNames(Math)) M[k] = Math[k];
  M.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const w = { localStorage: { getItem: () => null, setItem() {} } };
  w.window = w;
  const ctx = vm.createContext({ window: w, Math: M, console });
  const load = (f) => vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f });
  load('config.js'); load('events.js');
  w.G.Input = { poll() {}, menu: () => ({}), key: () => false, endFrame() {}, player: () => ({}) };
  w.G.Audio = { music() {}, toggleMute() {} };
  ['drum.js', 'actors.js', 'king.js', 'game.js', 'bot.js'].forEach(load);
  return w.G;
}
module.exports = make;

if (require.main === module) {
  const n = +process.argv[2] || 1, skill = process.argv[3] === undefined ? 0.4 : +process.argv[3], runs = +process.argv[4] || 20;
  let win = 0, time = 0, ramp = 0, eaten = 0, stuck = 0;
  const score = [], secs = [], served = [], died = [];
  for (let r = 0; r < runs; r++) {
    const G = make(9000 + r * 131 + n * 7), g = G.Game;
    let t0 = 0;
    g.init(); g.bot = true; G.Bot.skill = skill; g.newRun(n);
    G.on('full', () => { secs[g.course] = (secs[g.course] || 0) + g.stats.time - t0; served[g.course] = (served[g.course] || 0) + 1; });
    G.on('course', () => { t0 = g.stats.time; });
    for (let i = 0; i < 120 * 1200 && g.state === 'play'; i++) g.step(1 / 120);
    if (g.state === 'won') win++; else if (g.state === 'play') stuck++; else died[g.course] = (died[g.course] || 0) + 1;
    time += g.stats.time; ramp += g.stats.rampages; eaten += g.stats.swallowed; score.push(g.score);
  }
  score.sort((a, b) => a - b);
  const C = [...Array(9).keys()];
  console.log(`${n}P, bot skill ${skill}, ${runs} runs`);
  console.log(`  won ${Math.round((100 * win) / runs)}%   average ${Math.round(time / runs)}s   rampages ${(ramp / runs).toFixed(1)}   swallowed ${(eaten / runs).toFixed(1)}   unfinished ${stuck}`);
  console.log(`  score 10/50/90%: ${score[(runs * 0.1) | 0]} / ${score[runs >> 1]} / ${score[(runs * 0.9) | 0]}`);
  console.log(`  seconds per course: ${C.map((i) => (served[i] ? Math.round(secs[i] / served[i]) : '-')).join(' ')}`);
  console.log(`  runs lost at course: ${C.map((i) => died[i] || 0).join(' ')}`);
  process.exit(stuck ? 1 : 0);
}
