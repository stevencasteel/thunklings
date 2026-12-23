// What the players want, whichever device they say it with. "Pressed" flags last one step.
(function () {
  const G = window.G;
  const { Keyboard, Pointer, Gamepads } = G;

  const KEYS = [
    { left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'], jump: ['KeyW', 'Space', 'KeyJ'] },
    { left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], jump: ['ArrowUp', 'Enter', 'Numpad0', 'Slash'] },
  ];
  const either = (action) => KEYS.flatMap((keys) => keys[action]);
  const MENU_KEYS = {
    up: either('up'), down: either('down'), left: either('left'), right: either('right'), jump: either('jump'),
    confirm: ['Space', 'Enter', 'KeyJ'], back: ['Escape', 'Backspace'], pause: ['Escape', 'KeyP'],
  };
  const FIRST = [0], SECOND = [1], BOTH = [0, 1];

  // prompts follow whatever was used last
  const matches = (query) => !!window.matchMedia && window.matchMedia(query).matches;
  let prefersTouch = matches('(pointer: coarse)') && !matches('(any-pointer: fine)');
  G.on('gesture', ({ device }) => { if (device === 'touch') prefersTouch = true; else if (device === 'keyboard') prefersTouch = false; });

  G.Input = {
    get prefersTouch() { return prefersTouch; },
    poll() { Gamepads.poll(); },
    endFrame() { Keyboard.endFrame(); Pointer.endFrame(); Gamepads.endFrame(); },
    key: (code) => Keyboard.anyPressed([code]),

    // one thunkling's controls. Solo: player 1 may use either keyboard layout and either pad.
    player(index, solo) {
      const sets = solo ? BOTH : index ? SECOND : FIRST;
      const held = (action) => sets.some((i) => Keyboard.anyHeld(KEYS[i][action]) || Gamepads.held(i, action));
      const pressed = (action) => sets.some((i) => Keyboard.anyPressed(KEYS[i][action]) || Gamepads.pressed(i, action));
      const touch = index === 0;
      return {
        left: held('left') || (touch && Pointer.dir < 0), right: held('right') || (touch && Pointer.dir > 0),
        down: held('down'), downPressed: pressed('down'),
        jump: held('jump') || (touch && Pointer.jump), jumpPressed: pressed('jump') || (touch && Pointer.jumpTapped),
      };
    },

    menu() {
      const keys = (action) => Keyboard.anyPressed(MENU_KEYS[action]);
      const pad = (button) => Gamepads.pressed(0, button) || Gamepads.pressed(1, button);
      const { tapped, click } = Pointer;
      return {
        up: keys('up') || pad('up'), down: keys('down') || pad('down'), left: keys('left') || pad('left'), right: keys('right') || pad('right'),
        confirm: keys('confirm') || pad('jump') || pad('start'),
        jump: keys('jump') || pad('jump') || tapped || click !== null, // any player's jump, for "press jump" prompts
        back: keys('back') || pad('back'), pause: keys('pause') || pad('start'),
        tap: tapped, click,
      };
    },
  };
})();
