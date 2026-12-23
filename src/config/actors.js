// Everyone on the drum. Distances are logical px, times are seconds.
(function () {
  const G = window.G;

  G.THUNKLING = {
    width: 13, height: 21,
    run: 124, accel: 1200, airAccel: 860, decel: 1600,
    gravity: 1050, maxFall: 420, jumpVelocity: -350, jumpCut: 0.45,
    coyote: 0.09,          // still allowed to jump this long after walking off an edge
    jumpBuffer: 0.12,      // a jump pressed this early still counts on landing
    diveSpeed: 660, diveHang: 0.09, stuck: 0.14,
    fullDrop: 104,         // diving this far (or more) is a full-power thunk
    minPower: 5.5, maxPower: 18,
    tumble: 0.34,          // knocked off your feet: no diving for this long
  };

  G.TEAM_RGB = ['255,177,61', '63,224,207']; // player 1's amber, player 2's teal

  // weight: how hard they are to toss. food: how much belly one is worth.
  // effect: what eating one does to the king. craved: false = he never asks for it by name.
  // family: which dish it counts as. crowd: how much room it takes up in the kitchen.
  G.CRITTERS = {
    grub:  { name: 'MUDGRUB',     width: 17, height: 12, speed: 21, weight: 1,   food: 1 },
    blob:  { name: 'SPLITBLOB',   width: 19, height: 15, speed: 17, weight: 1.1, food: 1.4 },
    mini:  { name: 'BLOBLET',     width: 11, height: 8,  speed: 30, weight: 0.8, food: 0.8, family: 'blob', crowd: 0.5 },
    mole:  { name: 'TUNNELER',    width: 18, height: 14, speed: 15, weight: 2.4, food: 3 },
    quill: { name: 'QUILLBACK',   width: 18, height: 14, speed: 24, weight: 1.1, food: 1.8 },
    rime:  { name: 'RIMECRAWLER', width: 16, height: 12, speed: 26, weight: 1,   food: 1.2, effect: 'cold' },
    sting: { name: 'STINGWING',   width: 15, height: 12, speed: 40, weight: 1,   food: 1.8 },
    wisp:  { name: 'CINDERWISP',  width: 11, height: 12, speed: 38, weight: 1,   food: -0.7, effect: 'spicy', craved: false },
    bat:   { name: 'DANGLER',     width: 15, height: 12, speed: 60, weight: 1,   food: 2, craved: false },
  };

  G.KING = {
    baseHeight: 48, heightPerLevel: 5.4,
    baseReach: 100, reachPerLevel: 4.4, hangryReach: 1.14,   // how far the tongue goes
    maxLevel: 9,
    chainHop: 118,                  // how far the tongue can jump from one catch to the next
    noticeTime: 0.2,                // a critter must be airborne this long before he sees it
    aimTime: 0.64, aimTimeHangry: 0.44, aimTimePerLevel: 0.012,   // a thunkling airborne in reach this long gets hunted
    aimWhileTumbling: 0.5,          // ...but he aims this much slower while you tumble, so a stomp you react to is survivable
    aimPatience: 0.5,               // extra time until the tutorial has explained all this
    tongueOut: 860, tongueIn: 820, tongueInWithThunkling: 330,
    hungry: 0.34,                   // below this he gets restless; a rampage ends above it
    windup: 0.62, windupHangry: 0.5,
  };
})();
