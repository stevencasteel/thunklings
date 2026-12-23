// The real game rules in plain Node: no browser, no canvas, no sound, and a seeded Math.random.
// Which files to load comes from index.html, so there is only one list of scripts to maintain.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ROOT, scripts } = require('./project');

const RULES = /^src\/(core|config|sim)\//, RULES_AND_CONTROLS = /^src\/(core|config|sim|input)\/|^src\/app\/session\.js$/;

function seededMath(seed) {
  let s = seed >>> 0;
  const math = {};
  for (const key of Object.getOwnPropertyNames(Math)) math[key] = Math[key];
  math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return math;
}

// withControls also loads the input and session layers. Returns { G, fire(eventName, event) }.
function loadGame(seed, { withControls = false, navigator = {} } = {}) {
  const listeners = {}, saved = {};
  const window = {
    localStorage: { getItem: (k) => (k in saved ? saved[k] : null), setItem(k, v) { saved[k] = v; } },
    addEventListener(name, handler) { (listeners[name] = listeners[name] || []).push(handler); },
  };
  window.window = window;
  const context = vm.createContext({ window, Math: seededMath(seed), console, navigator, innerWidth: 1000 });
  for (const file of scripts().filter((f) => (withControls ? RULES_AND_CONTROLS : RULES).test(f))) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context, { filename: file });
  }
  window.G.Audio = { unlock() {}, toggleMute() {} };
  return { G: window.G, fire: (name, event) => (listeners[name] || []).forEach((h) => h({ preventDefault() {}, ...event })) };
}

module.exports = { loadGame };
