// All tunables live here.
(function () {
  const G = (window.G = window.G || {});

  // localStorage throws in some sandboxed / third-party iframes (e.g. itch embeds with
  // storage blocked), so every read and write goes through this guard.
  G.store = {
    get(k, d = null) { try { const v = window.localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { window.localStorage.setItem(k, String(v)); } catch (e) { /* storage unavailable */ } },
  };

  G.W = 480;
  G.H = 270;
  G.FLOOR_Y = 246;
  G.TOP_TIER_Y = 96;
  G.GRAV = 1050;
  G.MAXFALL = 430;

  G.PLAYER = {
    w: 12, h: 18,
    run: 118,
    accel: 1150, airAccel: 780, decel: 1500,
    iceAccel: 260, iceDecel: 110,
    jumpV: -352, jumpCut: 0.45,
    coyote: 0.09, buffer: 0.13,
    respawnInvuln: 2.5,
  };

  G.BUMP_RADIUS = 13;

  G.DIFF = {
    easy:   { label: 'EASY',   speed: 0.85, daze: 1.35, lives: 6, bossHp: 3, crack: 2 },
    normal: { label: 'NORMAL', speed: 1.0,  daze: 1.0,  lives: 4, bossHp: 3, crack: 3 },
    hard:   { label: 'HARD',   speed: 1.18, daze: 0.8,  lives: 3, bossHp: 4, crack: 3 },
  };

  // speed in px/s, score is base kick value
  G.ENEMIES = {
    grub:  { name: 'MUDGRUB',     w: 16, h: 11, speed: 32,  score: 500,  tip: 'Bonk the ledge beneath it, then touch it to kick it away.' },
    quill: { name: 'QUILLBACK',   w: 16, h: 13, speed: 30,  score: 800,  tip: 'The first bonk only makes it angry. Bonk it twice!' },
    sting: { name: 'STINGWING',   w: 14, h: 12, speed: 50,  score: 800,  tip: 'Hops through the air. Bonk it the moment it lands.' },
    mole:  { name: 'TUNNELER',    w: 16, h: 12, speed: 34,  score: 1000, tip: 'Burrows into stone. Only bonkable while surfaced.' },
    rime:  { name: 'RIMECRAWLER', w: 14, h: 10, speed: 40,  score: 500,  tip: 'Freezes the ground it walks on. One bonk shatters it.' },
    bat:   { name: 'DANGLER',     w: 14, h: 12, speed: 115, score: 1000, tip: 'Hangs under ledges and dives at you. Bonk its perch to drop it.' },
    blob:  { name: 'SPLITBLOB',   w: 18, h: 14, speed: 26,  score: 800,  tip: 'Kick it fast. If it wakes up, it splits in two!' },
    mini:  { name: 'BLOBLET',     w: 10, h: 8,  speed: 46,  score: 300,  tip: '' },
  };
  G.WISP = { name: 'CINDERWISP', score: 200, tip: 'Shows up when you dawdle. Bonk from below to snuff it.' };

  G.WAVES = [
    { title: 'THE HOLLOW WAKES',   spawn: ['grub', 'grub', 'grub', 'grub'] },
    { title: 'PRICKLY NEIGHBORS',  spawn: ['grub', 'quill', 'grub', 'quill', 'grub'] },
    { title: 'BONUS: GLIMMER HUNT', bonus: true },
    { title: 'WINGS IN THE DARK',  spawn: ['sting', 'grub', 'sting', 'quill', 'sting'] },
    { title: 'DIGGERS BELOW',      spawn: ['mole', 'grub', 'mole', 'quill', 'mole'] },
    { title: 'THE COLD CREEP',     spawn: ['rime', 'grub', 'quill', 'sting', 'grub', 'rime'] },
    { title: 'DANGLERS',           spawn: ['bat', 'grub', 'sting', 'bat', 'quill', 'mole'] },
    { title: 'BONUS: GLIMMER RUSH', bonus: true },
    { title: 'SPLIT DECISIONS',    spawn: ['blob', 'grub', 'blob', 'mole', 'blob'] },
    { title: 'THE HOLLOW HUNGERS', spawn: ['quill', 'sting', 'rime', 'mole', 'bat', 'blob', 'grub'] },
    { title: 'LAST LIGHT',         spawn: ['quill', 'quill', 'sting', 'blob', 'mole', 'rime', 'bat', 'sting', 'grub'] },
    { title: 'GORGEMAW, THE HOLLOW KING', boss: true },
  ];
  G.SHOP_AFTER = [2, 7, 10];

  G.BOSS = {
    w: 60, h: 40, speed: 34, name: 'GORGEMAW', tip: 'Bonk its ledge 3x, kick minions into it, or Quake it. Then touch its belly!',
    // every leap is preceded by a stationary wind-up (state 'windup'), a little shorter each phase
    windup: 0.45, windupStep: 0.04, windupMin: 0.3,
    // per phase (index = phase - 1): act-timer multiplier, chance a floor leap is aimed at a
    // player, chance it charges after landing on the floor
    pace: [1, 0.75, 0.55, 0.45],
    aim: [0, 0.45, 0.75, 0.85],
    charge: [0, 0.45, 0.7, 0.8],
  };

  // boss-arena stalactites (phase II+): crack loose at the ceiling, hang as a warning, then fall
  // and shatter on the first ledge top (or the floor). index = phase - 1 for the per-phase arrays.
  G.DROPS = {
    w: 10, h: 18, hangY: 20,                   // hang just below the HUD plates so corner drops stay visible
    warn: 0.9, warnLoop: 0.1, warnMin: 0.6, warnEasy: 1.2,
    grav: 1000, maxFall: 520,
    perLeap: [0, 2, 3, 3], onPhase: [3, 4],   // per leap wind-up / on a phase change
    every: [6, 8], everyPhase: 3,              // periodic drops (seconds) from this phase on
    gap: 40, cap: 6, edge: 14,                 // min spacing, max alive, screen-edge margin
  };

  // wave pacing: first critter of a wave arrives while the wave banner is still up
  G.SPAWN = { first: 1.3, gap: 1.8 };

  // hit-stop (freeze-frame) and shake, scaled by how much the impact matters
  G.FEEL = {
    kickStop: 0.05, kickStopStep: 0.02, kickStopMax: 0.13,
    kickShake: 0.08, kickShakeStep: 0.04, kickShakeMax: 0.3,
    quakeStop: 0.1, quakeShake: 0.55, quakeFlash: 0.18,
    koStop: 0.35, koShake: 0.7, koFlash: 0.18,
  };

  G.GEMS = ['shield', 'swift', 'mega', 'quake'];
})();
