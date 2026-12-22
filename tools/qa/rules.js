#!/usr/bin/env node
// Rules that once broke, each as a tiny staged scene in Node with the real input code.
//   node tools/qa/rules.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const SRC = path.resolve(__dirname, '..', '..', 'src');
const DT = 1 / 120;

function make(seed, opts = {}) {
  let s = seed >>> 0;
  const M = {}, on = {}, saved = {};
  for (const k of Object.getOwnPropertyNames(Math)) M[k] = Math[k];
  M.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const w = { localStorage: { getItem: (k) => (k in saved ? saved[k] : null), setItem(k, v) { saved[k] = v; } }, addEventListener(n, f) { (on[n] = on[n] || []).push(f); } };
  w.window = w;
  const navigator = { getGamepads() { if (opts.padsBlocked) throw new Error('blocked by permissions policy'); return []; } };
  const ctx = vm.createContext({ window: w, Math: M, console, navigator, innerWidth: 1000 });
  const load = (f) => vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f });
  load('config.js'); load('events.js');
  const G = w.G; G.Audio = { init() {}, music() {}, toggleMute() {} };
  ['input.js', 'drum.js', 'actors.js', 'king.js', 'game.js', 'bot.js'].forEach(load);
  const fire = (n, e) => (on[n] || []).forEach((f) => f(Object.assign({ preventDefault() {} }, e)));
  const g = G.Game, p = () => g.players[0];
  const run = (sec) => { for (let i = 0; i < Math.round(sec * 120); i++) g.update(DT); };
  const press = (code, hold = 0.05) => { fire('keydown', { code }); run(hold); fire('keyup', { code }); run(0.02); };
  const tap = (x) => { fire('touchstart', { changedTouches: [{ identifier: 1, clientX: x }] }); run(0.03); fire('touchend', { changedTouches: [{ identifier: 1 }] }); run(0.03); };
  const put = (type, o) => { const e = new G.Critter(type, 100, 1); Object.assign(e, { t: 0 }, o); g.critters.push(e); return e; };
  g.init();
  return { G, g, p, run, press, tap, put, fire, quiet(course = 0) { g.newRun(1); g.startCourse(course); g.hint = null; g.spawnT = 1e9; g.belly = 0.8; g.courseT = 5; run(0.2); } };
}

const RULES = {
  'game over happens once, stays up, and jump starts again'() {
    const t = make(1); let overs = 0; t.G.on('over', () => overs++);
    t.quiet(); t.g.hearts = 1; t.g.spatOut(t.p()); t.run(8);
    if (overs !== 1 || t.g.state !== 'over' || t.g.phaseT < 5) return `${overs} game overs, state ${t.g.state}, phaseT ${t.g.phaseT.toFixed(1)}`;
    t.press('Space'); return t.g.state === 'play' && t.g.hearts > 1 || 'jump did not restart';
  },
  'a tap or a click resumes a paused game, and does not also jump'() {
    const t = make(2); t.quiet(); t.g.paused = true; t.tap(200); if (t.g.paused) return 'left tap ignored';
    if (!t.p().grounded) return 'the tap jumped';
    t.g.paused = true; t.fire('pointerdown', { pointerType: 'mouse', clientX: 300 }); t.run(0.02); return !t.g.paused || 'click ignored';
  },
  'losing focus on the last heart can be undone'() {
    const t = make(3); t.quiet(); t.g.hearts = 1; t.g.spatOut(t.p()); t.run(0.2); t.g.paused = true; t.press('Escape'); return !t.g.paused || 'still paused';
  },
  'a bat holding you during the burp lets go'() {
    const t = make(4); t.quiet(6); t.g.fullBelly(); t.run(0.3);
    t.put('bat', { state: 'swoop', x: t.p().x, y: 170, vx: 0, vy: 120 }); t.run(0.1);
    if (t.p().state !== 'grabbed') return 'scene did not stage a grab';
    t.run(4); const x = t.p().x; t.fire('keydown', { code: 'KeyD' }); t.run(0.4); return t.p().x > x + 20 || `still ${t.p().state}`;
  },
  'a stingwing cannot knock you out of a bat'() {
    const t = make(5); t.quiet(6); t.g.king.x = t.g.king.homeX = 330; t.p().x = 100;
    t.put('bat', { state: 'swoop', x: 100, y: 170, vx: 0, vy: 100 }); t.run(0.03);
    t.put('sting', { state: 'dive', x: t.p().x - 10, y: t.p().y - 4, vx: 200, vy: 0 }); t.run(0.1);
    t.press('KeyS'); return t.p().state === 'slam' || t.p().state === 'stuck' || `dive left you ${t.p().state}`;
  },
  'blocked gamepads do not stop the clock'() { const t = make(6, { padsBlocked: true }); t.run(0.5); return t.g.t > 0.4 || 'the game never ran'; },
  'presses during hit-stop are kept'() {
    const t = make(7); t.quiet(); t.g.halt(0.1); t.press('Space', 0.2); if (t.p().grounded) return 'jump was eaten';
    t.run(0.05); t.g.halt(0.1); t.press('KeyS', 0.12); return t.p().state === 'slam' || t.p().state === 'stuck' || 'dive was eaten';
  },
  'with no gifts left the next course still starts'() {
    const t = make(8); t.quiet(9); t.g.hearts = t.G.HEARTS.max; for (const k in t.G.GIFTS) if (k !== 'heart') t.g.gifts[k] = t.G.GIFTS[k].max;
    const c = t.g.course; t.g.fullBelly(); t.run(5); return t.g.course === c + 1 || `stuck in ${t.g.phase}`;
  },
  'on touch, any tap starts or restarts'() {
    const t = make(9); t.tap(200); if (t.g.state !== 'play') return 'left tap ignored on the title';
    t.g.hearts = 1; t.g.spatOut(t.p()); t.run(3); t.tap(200); return t.g.state === 'play' || 'left tap ignored on game over';
  },
  'a stomp is survivable if you react, and only if you react'() {
    const swallowed = (late) => {
      let bops = 0, eaten = 0;
      for (const course of [2, 5, 7, 11]) for (let k = 0; k < 16; k++) {
        const t = make(k * 7 + course); t.quiet(course); const K = t.g.king, p = t.p(); let bop = false, ok = 0;
        t.G.on('bop', () => { if (!bop) bops++; bop = true; }); t.G.on('snagPlayer', () => eaten++);
        K.level = Math.min(9, course); K.hangry = true; t.g.belly = 0; K.actT = 99; K.x = K.homeX = 130; p.x = 140 + k; // thrown out over open ground, away from the ledges
        t.G.Input.player = () => { if (bop && p.state === 'ok' && !p.grounded) ok += DT; return { downPressed: ok > late }; };
        K.startLeap(130, t.g); K.leap.x1 = 130; for (let i = 0; i < 300 && !(bop && p.grounded); i++) t.g.update(DT);
      }
      return bops < 60 ? NaN : eaten / bops;
    };
    const quick = swallowed(0.1), frozen = swallowed(99);
    return (quick === 0 && frozen > 0.6) || `swallowed ${quick} when quick, ${frozen} when frozen`;
  },
  'and a dive pressed while tumbling comes out the moment it can'() {
    const t = make(11); t.quiet(); t.p().bop(t.g, 1, 12, 'king'); t.run(0.1); t.press('KeyS'); t.run(0.25); return t.p().state === 'slam' || t.p().state === 'stuck' || `was ${t.p().state}`;
  },
  'nothing gets thrown off the top of the screen'() {
    const t = make(12); let top = 999;
    for (const float of [0, 1]) for (const type of ['grub', 'mini', 'mole', 'rime']) {
      t.quiet(); t.g.gifts.float = float; t.g.king.x = t.g.king.homeX = 380; t.g.king.frozen = 9;
      const e = t.put(type, { state: 'walk', x: 60, y: t.G.SKIN.y }); e.toss(40, 0, t.g, null); for (let i = 0; i < 240; i++) { t.g.update(DT); top = Math.min(top, e.y); }
    }
    return top > 10 || `reached y ${top.toFixed(0)}`;
  },
};

module.exports = { make };
if (require.main === module) {
  let bad = 0;
  for (const [name, rule] of Object.entries(RULES)) {
    let r; try { r = rule(); } catch (e) { r = e.stack; }
    if (r !== true) { bad++; console.log(`  BROKEN  ${name}: ${r}`); } else console.log(`  ok      ${name}`);
  }
  process.exit(bad ? 1 : 0);
}
